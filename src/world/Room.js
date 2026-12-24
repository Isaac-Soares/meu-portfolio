import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { damp } from '../core/motion.js'

// Lê o room.glb gerado por tools/blender/build_room.py.
// · Materiais BAKED_<grupo> recebem a textura com a luz já calculada no Blender (MeshBasicMaterial:
//   nenhuma luz em tempo real é necessária para o quarto → leve até em celular).
// · userData.interact = id do objeto clicável · userData.wall = parede a que o objeto está preso.
// · Empties: SPAWN, SEAT_*, POI_*, CAM_*, ANCHOR_<id> (onde o personagem para diante de um objeto).
const MARKER = /^(SPAWN|SEAT_|POI_|CAM_|ANCHOR_)/
const WALL_NORMALS = {
  back: new THREE.Vector3(0, 0, -1),
  front: new THREE.Vector3(0, 0, 1),
  left: new THREE.Vector3(-1, 0, 0),
  right: new THREE.Vector3(1, 0, 0),
  top: new THREE.Vector3(0, 1, 0),
}
const HIGHLIGHT = new THREE.Color(1.35, 1.35, 1.45)
const WHITE = new THREE.Color(1, 1, 1)

export class Room {
  constructor(gltf, scene) {
    this.root = gltf.scene
    scene.add(this.root)
    this.root.updateMatrixWorld(true)

    this.markers = {}
    this.anchors = {}
    this.colliders = []
    this.walls = []
    this.screens = {}
    this.screenMeshes = {}
    this.items = new Map()
    this.byName = new Map()
    this.bakedMats = {} // grupo -> [materiais que usam a textura desse grupo]

    const meshes = []
    this.root.traverse((o) => {
      if (o.name) this.byName.set(o.name, o)
      if (MARKER.test(o.name) && !o.isMesh) {
        const p = o.getWorldPosition(new THREE.Vector3())
        if (o.name.startsWith('ANCHOR_')) this.anchors[o.name.slice(7)] = p
        else this.markers[o.name] = p
      }
      if (o.isMesh) meshes.push(o)
    })

    for (const mesh of meshes) {
      const name = mesh.name
      const matName = mesh.material?.name ?? ''
      if (matName.startsWith('BAKED_')) {
        mesh.userData.bakeGroup = matName.slice(6)
        mesh.material = this.#bakedMaterial(mesh.userData.bakeGroup)
      }
      // Física só com as caixas COLX_ (o piso e as paredes visíveis são planos finos).
      if (name.startsWith('COLX_')) this.colliders.push({ name, box: new THREE.Box3().setFromObject(mesh) })
      if (name === 'FLOOR') this.floorBox = new THREE.Box3().setFromObject(mesh)
      if (name.startsWith('COLX_')) mesh.visible = false
      if (name.startsWith('SCREEN_')) {
        this.screens[name.slice(7).toLowerCase()] = new THREE.Box3().setFromObject(mesh)
        this.screenMeshes[name.slice(7).toLowerCase()] = mesh
      }
      if (name === 'FLOOR') this.floor = mesh
    }

    for (const [side, normal] of Object.entries(WALL_NORMALS)) this.#setupWall(side, normal, meshes)
    this.#setupItems(meshes)
    this.#groupChair()
    this.#mergeStatic(meshes)
    this.pickables = []
    this.root.traverse((o) => o.isMesh && o.visible && this.pickables.push(o))
  }

  find(name) {
    return this.byName.get(name)
  }

  #bakedMaterial(group, base) {
    const m = base ? base.clone() : new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
    m.name = `BAKED_${group}`
    ;(this.bakedMats[group] ??= []).push(m)
    return m
  }

  #ownMaterial(mesh) {
    if (mesh.userData.ownMaterial) return
    const group = mesh.userData.bakeGroup
    mesh.material = group ? this.#bakedMaterial(group, mesh.material) : mesh.material.clone()
    mesh.userData.ownMaterial = true
  }

  /** Aplica as texturas de luz (uma por grupo) — troca de cor do LED = troca de textura. */
  setBakedTextures(textures) {
    for (const [group, tex] of Object.entries(textures)) {
      for (const m of this.bakedMats[group] ?? []) {
        const first = !m.map
        m.map = tex
        if (first) m.needsUpdate = true
      }
    }
  }

  #setupWall(side, normal, meshes) {
    const wall = this.byName.get(side === 'top' ? 'WALL_top' : `WALL_${side}`)
    if (!wall) return
    const attached = meshes.filter((m) => m.userData.wall === side || (side === 'top' && m.name === 'ceiling_lamp'))
    const parts = [wall, ...attached]
    parts.forEach((m) => this.#ownMaterial(m))
    const box = new THREE.Box3().setFromObject(wall)
    const inner = Math.min(box.min.dot(normal), box.max.dot(normal))
    for (const m of parts) m.userData.keep = true
    this.walls.push({ side, normal, inner, meshes: parts, opacity: 1, cut: false })
  }

  #setupItems(meshes) {
    for (const mesh of meshes) {
      const id = mesh.userData.interact
      if (!id) continue
      this.#ownMaterial(mesh)
      mesh.userData.keep = true
      if (!this.items.has(id)) this.items.set(id, { id, meshes: [], box: new THREE.Box3() })
      const item = this.items.get(id)
      item.meshes.push(mesh)
      item.box.expandByObject(mesh)
    }
    for (const item of this.items.values()) {
      item.center = item.box.getCenter(new THREE.Vector3())
      item.anchor = this.anchors[item.id] ?? null
    }
  }

  highlight(id, on) {
    const item = this.items.get(id)
    if (!item) return
    for (const m of item.meshes) m.material.color?.copy(on ? HIGHLIGHT : WHITE)
  }

  /** A cadeira é um grupo próprio para poder deslizar ao sentar. */
  #groupChair() {
    const parts = [...this.byName.values()].filter((o) => o.isMesh && o.name.startsWith('chair_'))
    if (!parts.length) return
    const seat = this.markers.SEAT_chair ?? new THREE.Vector3()
    this.chair = new THREE.Group()
    this.chair.name = 'chair'
    this.chair.position.set(seat.x, 0, seat.z)
    this.root.add(this.chair)
    this.chair.updateMatrixWorld(true)
    parts.forEach((p) => {
      p.userData.keep = true
      this.chair.attach(p)
    })
    this.chairHome = this.chair.position.clone()
    // A cadeira também bloqueia o caminho (física e navegação) enquanto está no lugar dela.
    this.colliders.push({ name: 'COLX_chair', box: new THREE.Box3().setFromObject(this.chair) })
  }

  /** Junta as peças estáticas de cada grupo num único mesh (menos draw calls). */
  #mergeStatic(meshes) {
    const byGroup = {}
    for (const m of meshes) {
      const g = m.userData.bakeGroup
      if (!g || m.userData.keep || m.name === 'FLOOR' || !m.parent) continue
      ;(byGroup[g] ??= []).push(m)
    }
    for (const [group, list] of Object.entries(byGroup)) {
      if (list.length < 2) continue
      const geoms = list.map((m) => {
        const g = m.geometry.clone().applyMatrix4(m.matrixWorld)
        for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(key)) g.deleteAttribute(key)
        return g
      })
      const merged = mergeGeometries(geoms, false)
      if (!merged) continue
      const mesh = new THREE.Mesh(merged, list[0].material)
      mesh.name = `merged_${group}`
      list.forEach((m) => m.parent.remove(m))
      this.root.add(mesh)
    }
  }

  /** Recorte: paredes entre a câmera e o quarto ficam transparentes (a câmera nunca "atravessa"). */
  update(dt, cameraPosition) {
    for (const wall of this.walls) {
      // Histerese: corta perto do plano da parede e só volta quando a câmera entra bem no quarto.
      const d = cameraPosition.dot(wall.normal)
      if (d > wall.inner - 0.15) wall.cut = true
      else if (d < wall.inner - 0.6) wall.cut = false
      const target = wall.cut ? 0 : 1
      if (Math.abs(wall.opacity - target) < 0.001) continue
      wall.opacity = damp(wall.opacity, target, 12, dt)
      if (Math.abs(wall.opacity - target) < 0.01) wall.opacity = target
      for (const m of wall.meshes) {
        m.material.opacity = wall.opacity
        m.material.transparent = wall.opacity < 1
        m.material.depthWrite = wall.opacity > 0.6
        m.visible = wall.opacity > 0.02
      }
    }
  }
}
