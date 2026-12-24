import * as THREE from 'three'
import { ROOM_ITEMS } from '../content/room.js'
import { PLAYER } from './Player.js'

// O que acontece ao clicar num objeto: o personagem vai até ele sozinho (desviando dos móveis),
// vira para o objeto, a câmera se aproxima e o painel conta a história daquele objeto.
// Cada novo clique cancela o anterior (token), então dá para mudar de ideia no meio do caminho.
export class RoomActions {
  constructor(exp) {
    this.exp = exp
    this.token = 0
    this.current = null
    this.raycaster = new THREE.Raycaster()
    exp.bus.on('escape', () => this.exp.card.open && this.exp.card.close())
  }

  get busy() {
    return this.current !== null
  }

  #ready() {
    return this.exp.transition.state === 'room'
  }

  async #prepare() {
    const { player, card, cameraRig } = this.exp
    card.close({ silent: true })
    this.current = null
    if (cameraRig.mode !== 'orbit') cameraRig.returnHome(0.9)
    if (player.mode === 'seated') await player.stand()
    player.mode = 'free'
  }

  /** Clique no chão: só caminhar. */
  async walk(target) {
    if (!this.#ready()) return
    const t = ++this.token
    await this.#prepare()
    if (t !== this.token) return
    this.exp.player.walkTo(target).then((ok) => {
      if (ok && t === this.token) this.exp.player.mode = 'free'
    })
  }

  async interact(id) {
    if (!this.#ready()) return
    const info = ROOM_ITEMS[id]
    const item = this.exp.room.items.get(id)
    if (!info || !item) return
    const { player, cameraRig, card, bus, room } = this.exp
    const t = ++this.token
    await this.#prepare()
    if (t !== this.token) return
    if (id === 'computer') return bus.emit('os:enter', {})

    const normal = this.#normalFor(item)
    const anchor = item.anchor ?? item.center.clone().addScaledVector(normal, 0.7).setY(0)
    const arrived = await player.walkTo(anchor)
    if (t !== this.token || !arrived) return
    player.mode = 'busy'
    if (info.sit) {
      // Senta na beirada, de costas para o objeto (ex.: cama) e de frente para o quarto.
      const seat = this.#edgeSeat(item, info.sit)
      await player.turnTo(seat.yaw)
      if (t !== this.token) return
      this.current = id
      cameraRig.flyTo({ ...this.#portrait(seat), duration: 1.3 })
      await player.sitAt(seat)
    } else {
      await player.faceTowards(item.center)
    }
    if (t !== this.token) return

    if (info.action) {
      bus.emit(info.action)
      player.mode = 'free'
      return
    }
    this.current = id
    room.highlight(id, false)
    if (!info.sit) cameraRig.flyTo({ ...this.#shot(item, normal, info.shot), duration: 1.1 })
    card.show(info.card, () => this.#leave(t))
  }

  #leave(t) {
    if (t !== this.token) return
    this.current = null
    const { player, cameraRig } = this.exp
    cameraRig.returnHome(1)
    if (player.mode === 'seated') player.stand()
    else player.mode = 'free'
  }

  /** Lugar na beirada do móvel mais próxima do personagem. `sit` = { height, inset }. */
  #edgeSeat(item, { height, inset }) {
    const { x, z } = this.exp.player.position
    const { min, max } = item.box
    const lift = height - PLAYER.seatHeight - 0.02 // colchão cede um pouco
    const sides = [
      { d: Math.abs(x - max.x), x: max.x - inset, z, yaw: Math.PI / 2 },
      { d: Math.abs(x - min.x), x: min.x + inset, z, yaw: -Math.PI / 2 },
      { d: Math.abs(z - max.z), x, z: max.z - inset, yaw: 0 },
      { d: Math.abs(z - min.z), x, z: min.z + inset, yaw: Math.PI },
    ]
    return { ...sides.sort((a, b) => a.d - b.d)[0], lift }
  }

  /** Câmera de frente para o personagem sentado (levemente de lado), sem sair do quarto. */
  #portrait(seat) {
    const { cameraRig } = this.exp
    const center = new THREE.Vector3(seat.x, 1.05, seat.z)
    const options = [0.45, -0.45].map((a) => {
      const dir = new THREE.Vector3(Math.sin(seat.yaw + a), 0, Math.cos(seat.yaw + a))
      return cameraRig.shotAt(center, dir, { width: 1.15 / (1 - cameraRig.panelFraction), height: 1.75, lift: 0.1 })
    })
    return options.sort((a, b) => Number(b.inside) - Number(a.inside) || b.reach - a.reach)[0]
  }

  /**
   * Enquadramento em diagonal, para o lado em que a cabeça do personagem não fica na frente do
   * objeto (como uma câmera "por cima do ombro") e em que a câmera cabe melhor dentro do quarto.
   */
  #shot(item, normal, opts) {
    const { cameraRig, player } = this.exp
    const head = player.headPosition(new THREE.Vector3())
    const up = new THREE.Vector3(0, 1, 0)
    const score = ({ position, reach, inside }) => this.#visible(item, position, head) * 3 + (inside ? 1 : 0) + reach * 2
    return [0.6, -0.6, 0.3, -0.3, 0.75, -0.75]
      .map((a) => cameraRig.shotFor(item.box, normal.clone().applyAxisAngle(up, a), { lift: 0.35, ...opts }))
      .sort((a, b) => score(b) - score(a))[0]
  }

  /** Quanto do objeto se vê de `from` (0–1), sem outro móvel nem a cabeça do personagem na frente. */
  #visible(item, from, head) {
    const points = [0.5, 0.15, 0.3, 0.7, 0.85].map((k) => item.box.min.clone().lerp(item.box.max, k))
    const seen = points.filter((p) => {
      const nearest = new THREE.Line3(from, p).closestPointToPoint(head, true, new THREE.Vector3())
      if (nearest.distanceTo(head) < 0.45) return false
      const dir = p.sub(from)
      this.raycaster.set(from, dir.clone().normalize())
      const [hit] = this.raycaster.intersectObjects(this.exp.room.pickables, false)
      return !hit || hit.object.userData.interact === item.id || hit.distance > dir.length()
    })
    return seen.length / points.length
  }

  /** De que lado olhar o objeto: da frente dele, na direção do centro do quarto (eixo dominante). */
  #normalFor(item) {
    const c = item.center
    const toCenter = new THREE.Vector3(-c.x, 0, -c.z)
    return Math.abs(toCenter.x) > Math.abs(toCenter.z)
      ? new THREE.Vector3(Math.sign(toCenter.x), 0, 0)
      : new THREE.Vector3(0, 0, Math.sign(toCenter.z))
  }
}
