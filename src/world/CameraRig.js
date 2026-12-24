import * as THREE from 'three'
import gsap from 'gsap'
import { damp, dur, motion } from '../core/motion.js'

// Câmera de "diorama": enquadra o quarto inteiro a partir do canto (como a ilustração original),
// com órbita limitada (arrastar), zoom (roda/pinça) e voos cinemáticos para os objetos.
// Paredes que ficam entre a câmera e o quarto são recortadas pelo Room.
const YAW_LEFT = 0.75 // quanto pode girar para cada lado a partir da vista inicial (rad)
const YAW_RIGHT = 0.55
const PITCH_MIN = 0.1
const PITCH_MAX = 0.85
// Limites para a câmera dos objetos ficar dentro do quarto (paredes em ±2,1 e ±1,9; teto em 2,7) e
// na frente da estante e da mesa, que ocupam a parede do fundo.
const ROOM = { x: 1.9, back: -1.3, front: 1.7, y: 2.5 }

export class CameraRig {
  constructor(sizes) {
    this.sizes = sizes
    this.camera = new THREE.PerspectiveCamera(this.#fov(), sizes.aspect, 0.05, 60)
    this.mode = 'orbit' // orbit | cinematic
    this.home = { target: new THREE.Vector3(0, 1, 0), yaw: 0.45, pitch: 0.26, radius: 4.5 }
    this.yaw = this.home.yaw
    this.pitch = this.home.pitch
    this.radius = this.home.radius
    this.goal = { yaw: this.yaw, pitch: this.pitch, radius: this.radius }
    this.target = this.home.target.clone()
    this.look = new THREE.Vector3()
  }

  #fov() {
    return this.sizes.portrait ? 58 : 42
  }

  resize() {
    this.camera.aspect = this.sizes.aspect
    this.camera.fov = this.#fov()
    this.camera.updateProjectionMatrix()
  }

  /** No celular em pé a câmera recua até o quarto caber na largura da tela. */
  get radiusScale() {
    const designWidth = 1.6 * Math.tan(THREE.MathUtils.degToRad(42 / 2))
    const width = this.sizes.aspect * Math.tan(THREE.MathUtils.degToRad(this.#fov() / 2))
    return THREE.MathUtils.clamp(designWidth / width, 1, 1.75)
  }

  /** Vista inicial vinda dos marcadores CAM_home / CAM_home_target do Blender. */
  setHome(position, target) {
    const off = position.clone().sub(target)
    const radius = off.length()
    Object.assign(this.home, { target: target.clone(), radius, yaw: Math.atan2(off.x, off.z), pitch: Math.asin(off.y / radius) })
    this.resetGoal()
    this.yaw = this.goal.yaw
    this.pitch = this.goal.pitch
    this.radius = this.goal.radius
    this.target.copy(target)
  }

  resetGoal() {
    Object.assign(this.goal, { yaw: this.home.yaw, pitch: this.home.pitch, radius: this.home.radius })
  }

  positionFor(target, out = new THREE.Vector3(), { yaw = this.yaw, pitch = this.pitch, radius = this.radius } = {}) {
    const r = radius * this.radiusScale
    const cp = Math.cos(pitch)
    return out.set(target.x + Math.sin(yaw) * cp * r, target.y + Math.sin(pitch) * r, target.z + Math.cos(yaw) * cp * r)
  }

  snapHome() {
    this.positionFor(this.target, this.camera.position)
    this.camera.lookAt(this.target)
  }

  update(dt, input, focus) {
    const look = input.consumeLook()
    if (this.mode !== 'orbit') return
    const g = this.goal
    const h = this.home
    g.yaw = THREE.MathUtils.clamp(g.yaw - look.dx * 0.004, h.yaw - YAW_LEFT, h.yaw + YAW_RIGHT)
    g.pitch = THREE.MathUtils.clamp(g.pitch + look.dy * 0.003, PITCH_MIN, PITCH_MAX)
    g.radius = THREE.MathUtils.clamp(g.radius + look.zoom * 0.6, h.radius * 0.5, h.radius * 1.15)

    const rate = motion.reduced ? 30 : 8
    this.yaw = damp(this.yaw, g.yaw, rate, dt)
    this.pitch = damp(this.pitch, g.pitch, rate, dt)
    this.radius = damp(this.radius, g.radius, 7, dt)
    // O centro da vista "puxa" de leve na direção do personagem — o quadro parece vivo sem perseguir.
    const pull = THREE.MathUtils.clamp(1 - g.radius / h.radius, 0, 0.5) * 0.9 + 0.12
    const tx = THREE.MathUtils.lerp(h.target.x, focus.x, pull)
    const tz = THREE.MathUtils.lerp(h.target.z, focus.z, pull)
    this.target.x = damp(this.target.x, tx, 3, dt)
    this.target.y = damp(this.target.y, h.target.y, 3, dt)
    this.target.z = damp(this.target.z, tz, 3, dt)

    this.positionFor(this.target, this.camera.position)
    this.camera.lookAt(this.target)
  }

  // ---------- modo cinemático ----------
  /** Voo da posição atual até (position, lookAt) passando por um ponto intermediário opcional. */
  flyTo({ position, lookAt, via, duration = 1.7, ease = 'power3.inOut' }) {
    this.mode = 'cinematic'
    const cam = this.camera
    const startLook = this.#currentLook()
    const points = [cam.position.clone(), ...(via ? [via] : []), position.clone()]
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal')
    const p = { t: 0 }
    this.tween?.kill()
    // Resolve ao terminar (true) OU ao ser interrompido (false) — a transição nunca fica presa.
    return new Promise((resolve) => {
      this.tween = gsap.to(p, {
        t: 1,
        duration: dur(duration),
        ease,
        onUpdate: () => {
          curve.getPoint(p.t, cam.position)
          this.look.lerpVectors(startLook, lookAt, p.t)
          cam.lookAt(this.look)
        },
        onComplete: () => resolve(true),
        onInterrupt: () => resolve(false),
      })
    })
  }

  place(position, lookAt) {
    this.tween?.kill()
    this.mode = 'cinematic'
    this.camera.position.copy(position)
    this.look.copy(lookAt)
    this.camera.lookAt(lookAt)
  }

  /** Volta para a vista do quarto (mantém o giro/zoom que a pessoa tinha escolhido). */
  returnHome(duration = 1.2, opts = {}) {
    const end = this.positionFor(this.target)
    return this.flyTo({ position: end, lookAt: this.target.clone(), duration, ...opts }).then((done) => {
      if (done) this.mode = 'orbit' // interrompido = outro voo já assumiu a câmera
    })
  }

  /** Fração da largura da tela coberta pelo painel lateral (0 quando ele é uma gaveta embaixo). */
  get panelFraction() {
    return this.sizes.width <= 700 ? 0 : Math.min(0.6, 404 / this.sizes.width)
  }

  /** Enquadramento de um objeto: de frente para ele (normal = lado de onde se olha), um pouco acima. */
  shotFor(box, normal, { padding = 2, ...opts } = {}) {
    const size = box.getSize(new THREE.Vector3())
    return this.shotAt(box.getCenter(new THREE.Vector3()), normal, {
      width: Math.max(size.x, size.z) * padding,
      height: size.y * padding,
      ...opts,
    })
  }

  /**
   * Câmera olhando para `center` a partir de `normal`, com width x height (m) na parte livre da tela.
   * Ela nunca sai do quarto: se a distância ideal atravessa uma parede, chega mais perto.
   * `reach` (0–1) diz quanto da distância ideal coube.
   */
  shotAt(center, normal, { width, height, lift = 0.25, min = 1.25 }) {
    const ideal = Math.max(this.distanceToFit(width, height), min)
    const forward = new THREE.Vector3(-normal.x, -lift, -normal.z).normalize()
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect
    const position = new THREE.Vector3()
    const lookAt = new THREE.Vector3()
    for (let dist = ideal; ; dist *= 0.96) {
      // O painel cobre a direita (ou a parte de baixo, no celular): desloca o quadro para o assunto
      // ficar no meio da parte livre.
      const shift = this.panelFraction ? right.clone().multiplyScalar(dist * halfWidth * this.panelFraction) : new THREE.Vector3(0, -dist * 0.09, 0)
      lookAt.copy(center).add(shift)
      position.copy(center).addScaledVector(normal, dist).add(shift)
      position.y = Math.min(position.y + dist * lift, ROOM.y)
      const inside = Math.abs(position.x) <= ROOM.x && position.z >= ROOM.back && position.z <= ROOM.front
      if (inside || dist < 0.8) return { position, lookAt, reach: dist / ideal, inside }
    }
  }

  #currentLook() {
    const dir = new THREE.Vector3()
    this.camera.getWorldDirection(dir)
    const dist = this.mode === 'orbit' ? this.camera.position.distanceTo(this.target) : this.camera.position.distanceTo(this.look) || 1
    return this.camera.position.clone().addScaledVector(dir, dist)
  }

  /** Distância para uma largura x altura (m) caber inteira na tela. */
  distanceToFit(width, height) {
    const vFov = THREE.MathUtils.degToRad(this.camera.fov)
    const byHeight = height / (2 * Math.tan(vFov / 2))
    const byWidth = width / (2 * Math.tan(vFov / 2) * this.camera.aspect)
    return Math.max(byHeight, byWidth)
  }
}
