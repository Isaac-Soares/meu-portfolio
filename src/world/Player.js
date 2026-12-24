import * as THREE from 'three'
import gsap from 'gsap'
import { damp, dur, Script } from '../core/motion.js'
import { Limbs } from './Limbs.js'

// Avatar do Isaac: isaac.glb, gerado por tools/blender/build_avatar.py (malha, esqueleto e animações).
const HALF = 0.55
const RADIUS = 0.25
const FLOOR_GAP = 0.02
const CENTER_Y = HALF + RADIUS // centro da cápsula quando os pés tocam o chão (y = 0)

export const PLAYER = {
  walkSpeed: 1.3,
  runSpeed: 2.8,
  accel: 10,
  decel: 14,
  turn: 13,
  gravity: -20,
  // Velocidade (m/s) em que cada animação, em timeScale 1, não escorrega o pé (WALK e RUN no build_avatar.py).
  walkAnimSpeed: 1.3,
  runAnimSpeed: 2.9,
  // Altura do assento (m) para a qual a animação "Sitting" foi feita.
  seatHeight: 0.53,
}

const shortestAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export class Player {
  constructor({ gltf, scene, physics, spawn }) {
    this.physics = physics
    this.root = new THREE.Group()
    this.root.name = 'player'
    scene.add(this.root)

    // Já vem em escala real (metros), com os pés na origem e olhando para +Z.
    this.model = gltf.scene
    this.headBone = this.model.getObjectByName('Head')
    this.model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        o.frustumCulled = false
      }
    })
    this.root.add(this.model)
    this.limbs = new Limbs(this.root, this.model)
    this.script = new Script()
    this.root.add(this.#blobShadow())

    this.mixer = new THREE.AnimationMixer(this.model)
    this.actions = {}
    for (const clip of gltf.animations) {
      const action = this.mixer.clipAction(clip)
      if (clip.name === 'Sitting' || clip.name === 'Standing') {
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
      }
      this.actions[clip.name] = action
    }
    this.current = this.actions.Idle
    this.current.play()

    this.char = physics.createCharacter({
      position: { x: spawn.x, y: CENTER_Y + 0.02, z: spawn.z },
      halfHeight: HALF,
      radius: RADIUS,
    })

    this.position = this.root.position
    this.position.set(spawn.x, 0, spawn.z)
    this.focus = new THREE.Vector3()
    this.velocity = new THREE.Vector3()
    this.targetVelocity = new THREE.Vector3()
    this.verticalVelocity = 0
    this.grounded = true
    this.speed = 0
    this.yaw = Math.PI
    this.root.rotation.y = this.yaw
    this.mode = 'free' // free | auto | busy (parado ou em roteiro) | seated
    this.auto = null
    this.#updateFocus()
  }

  /** Sombra de contato (o quarto é baked, então o personagem precisa da própria sombra). */
  #blobShadow() {
    const size = 128
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
    const ctx = canvas.getContext('2d')
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(0,0,0,0.55)')
    g.addColorStop(0.55, 'rgba(0,0,0,0.25)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, 0.75),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = 0.012
    mesh.renderOrder = 1
    return mesh
  }

  // ---------- animação ----------
  play(name, fade = 0.25) {
    const next = this.actions[name]
    if (!next || next === this.current) return next
    next.reset()
    next.setEffectiveTimeScale(1)
    next.setEffectiveWeight(1)
    next.play()
    this.current.crossFadeTo(next, fade, false)
    this.current = next
    return next
  }

  // ---------- movimento ----------
  update(dt, input, cameraYaw) {
    if (this.mode === 'free' || this.mode === 'auto') {
      this.#computeTargetVelocity(input, cameraYaw)
      const accelerating = this.targetVelocity.lengthSq() > this.velocity.lengthSq()
      const k = 1 - Math.exp(-(accelerating ? PLAYER.accel : PLAYER.decel) * dt)
      this.velocity.lerp(this.targetVelocity, k)
      this.#move(dt)
      this.#animateLocomotion(dt, input)
    }
    this.mixer.update(dt)
    this.limbs.update()
    this.#updateFocus()
  }

  #computeTargetVelocity(input, cameraYaw) {
    const tv = this.targetVelocity.set(0, 0, 0)
    if (this.mode === 'auto' && Math.hypot(input.move.x, input.move.y) > 0.1) this.cancelWalk() // WASD assume o controle
    if (this.mode === 'auto') {
      const a = this.auto
      const last = a.index === a.path.length - 1
      const wp = a.path[a.index]
      const to = new THREE.Vector3(wp.x - this.position.x, 0, wp.z - this.position.z)
      const dist = to.length()
      if (performance.now() > a.deadline || (last && dist < 0.06)) {
        this.#arrive()
        return
      }
      if (!last && dist < 0.07) {
        a.index++
        return this.#computeTargetVelocity(input, cameraYaw)
      }
      // Longe do destino o passo fica um pouco mais rápido; perto, desacelera até parar no ponto.
      const remaining = dist + a.path.slice(a.index + 1).reduce((s, p, i, arr) => s + p.distanceTo(i ? arr[i - 1] : wp), 0)
      const cruise = remaining > 2 ? PLAYER.walkSpeed * 1.25 : PLAYER.walkSpeed
      tv.copy(to.normalize()).multiplyScalar(Math.min(cruise, remaining * 2.5 + 0.35))
      return
    }
    const { x, y } = input.move
    const mag = Math.min(1, Math.hypot(x, y))
    if (mag < 0.01) return
    // Frente = da câmera para o alvo; direita perpendicular (plano XZ).
    const sin = Math.sin(cameraYaw)
    const cos = Math.cos(cameraYaw)
    tv.set(-sin * y + cos * x, 0, -cos * y - sin * x).normalize()
    tv.multiplyScalar((input.run ? PLAYER.runSpeed : PLAYER.walkSpeed) * mag)
  }

  #move(dt) {
    const { body, collider, controller } = this.char
    this.verticalVelocity = this.grounded ? -1 : this.verticalVelocity + PLAYER.gravity * dt
    controller.computeColliderMovement(collider, {
      x: this.velocity.x * dt,
      y: this.verticalVelocity * dt,
      z: this.velocity.z * dt,
    })
    const m = controller.computedMovement()
    this.grounded = controller.computedGrounded()
    const p = body.translation()
    body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z })
    this.physics.step(dt)
    const t = body.translation()
    // O controlador mantém ~2 cm de folga do piso: desconta para o sapato encostar no chão.
    this.position.set(t.x, Math.max(0, t.y - CENTER_Y - FLOOR_GAP), t.z)

    // Velocidade REAL (após colisões) — é ela que dirige a animação, então o pé não escorrega
    // quando o personagem empurra uma parede.
    const real = Math.hypot(m.x, m.z) / Math.max(dt, 1e-4)
    this.speed = damp(this.speed, real, 18, dt)
    if (real > 0.08) {
      this.yaw += shortestAngle(Math.atan2(m.x, m.z) - this.yaw) * (1 - Math.exp(-PLAYER.turn * dt))
      this.root.rotation.y = this.yaw
    }
  }

  #animateLocomotion(dt, input) {
    const s = this.speed
    if (s < 0.12) {
      this.play('Idle', 0.3)
    } else if (s > (PLAYER.walkSpeed + PLAYER.runSpeed) / 2 && input.run) {
      this.play('Running', 0.25).setEffectiveTimeScale(THREE.MathUtils.clamp(s / PLAYER.runAnimSpeed, 0.7, 1.35))
    } else {
      this.play('Walking', 0.25).setEffectiveTimeScale(THREE.MathUtils.clamp(s / PLAYER.walkAnimSpeed, 0.5, 1.5))
    }
  }

  /** Centro da cabeça, no mundo. */
  headPosition(out) {
    return this.headBone.localToWorld(out.set(0, 0.28, 0))
  }

  #updateFocus() {
    const lift = this.mode === 'seated' ? 0.85 : 1.15
    this.focus.set(this.position.x, this.position.y + lift, this.position.z)
  }

  // ---------- caminhar até um ponto (interações) ----------
  /** Caminha até `target` desviando dos móveis (NavGrid). Resolve true ao chegar, false se cancelado. */
  walkTo(target) {
    this.cancelWalk()
    const path = this.nav ? this.nav.path(this.position, target) : [new THREE.Vector3(target.x, 0, target.z)]
    let length = 0
    path.reduce((prev, p) => ((length += prev.distanceTo(p)), p), this.position.clone().setY(0))
    this.mode = 'auto'
    return new Promise((resolve) => {
      const end = path[path.length - 1]
      this.auto = { path, index: 0, target: end, resolve, deadline: performance.now() + (length / PLAYER.walkSpeed) * 1000 + 2500 }
    })
  }

  #arrive() {
    const { target, resolve } = this.auto
    this.auto = null
    this.mode = 'busy'
    this.velocity.set(0, 0, 0)
    this.speed = 0
    // Prende exatamente no ponto (o deadline também cai aqui se algo bloquear o caminho).
    this.teleport(target.x, target.z)
    this.play('Idle', 0.2)
    resolve(true)
  }

  cancelWalk() {
    if (!this.auto) return
    const { resolve } = this.auto
    this.auto = null
    this.mode = 'free'
    resolve(false)
  }

  /** Atalho para pular a cena: vai direto ao ponto. */
  finishWalk() {
    if (this.auto) this.#arrive()
  }

  faceTowards(point, instant = false) {
    const target = Math.atan2(point.x - this.position.x, point.z - this.position.z)
    const end = this.yaw + shortestAngle(target - this.yaw)
    if (instant) {
      this.yaw = end
      this.root.rotation.y = end
      return Promise.resolve()
    }
    return gsap.to(this, {
      yaw: end,
      duration: dur(0.35),
      ease: 'power2.out',
      onUpdate: () => (this.root.rotation.y = this.yaw),
    }).then(() => {})
  }

  teleport(x, z) {
    const { body } = this.char
    const p = { x, y: CENTER_Y + 0.01, z }
    body.setTranslation(p, true)
    body.setNextKinematicTranslation(p)
    this.physics.step(1 / 60)
    this.position.set(x, 0, z)
    this.velocity.set(0, 0, 0)
  }

  // ---------- roteiros (cadeira, cama) ----------
  /** Posiciona direto, sem física (durante um roteiro). Terminar sempre com `teleport`. */
  place(x, z, yaw = this.yaw) {
    this.position.set(x, 0, z)
    this.yaw = yaw
    this.root.rotation.y = yaw
  }

  turnTo(yaw, duration = 0.35) {
    return this.script.to(this, {
      yaw: this.yaw + shortestAngle(yaw - this.yaw),
      duration,
      ease: 'power2.inOut',
      onUpdate: () => (this.root.rotation.y = this.yaw),
    })
  }

  /** Leva as mãos até `target(lado, out)` (ponto no mundo). `null` = solta e volta à animação. */
  reach(target, duration = 0.3) {
    const { arms } = this.limbs
    if (target) arms.target = target
    return this.script.to(arms, { weight: target ? 1 : 0, duration, ease: 'power2.inOut' })
  }

  /** Transparência do personagem (a câmera passa por onde ele está ao chegar no monitor). */
  setOpacity(a) {
    if (a === this.opacity) return
    this.opacity = a
    this.root.visible = a > 0.01
    this.root.traverse((o) => {
      if (!o.isMesh) return
      const m = o.material
      m.userData.base ??= { opacity: m.opacity, transparent: m.transparent } // lentes e sombra já são translúcidas
      m.opacity = m.userData.base.opacity * a
      m.transparent = m.userData.base.transparent || a < 1
    })
  }

  // ---------- sentar / levantar ----------
  /**
   * Senta em `seat` = { x, z, yaw, lift }: ponto onde os pés ficam, 0,28 m à frente do quadril (o recuo
   * até o assento está na animação). `lift` = diferença de altura para um assento de 0,53 m. Guarda de onde veio para levantar no mesmo lugar, fora do móvel.
   */
  async sitAt(seat) {
    this.exit = { x: this.position.x, z: this.position.z }
    this.mode = 'seated'
    this.play('Sitting', this.script.fast ? 0 : 0.2).setEffectiveTimeScale(0.9)
    if (this.script.fast) this.current.time = this.current.getClip().duration

    await Promise.all([
      this.script.to(this.position, { x: seat.x, z: seat.z, duration: 0.8, ease: 'power2.inOut' }),
      this.script.to(this.model.position, { y: seat.lift, duration: 0.8, ease: 'power2.inOut' }),
      this.turnTo(seat.yaw, 0.5),
    ])
  }

  /** Levanta e dá um passo até `exit` (padrão: onde estava antes de sentar). */
  async standUp(exit = this.exit) {
    this.play('Standing', this.script.fast ? 0 : 0.15).setEffectiveTimeScale(0.95)
    this.mode = 'seated'
    await Promise.all([
      this.script.to(this.position, { x: exit.x, z: exit.z, duration: 0.8, ease: 'power2.inOut' }),
      this.script.to(this.model.position, { y: 0, duration: 0.6, ease: 'power2.inOut' }),
      this.reach(null, 0.3),
    ])
    this.play('Idle', 0.3)
  }

  /** Levantar completo, devolvendo o controle. Chamadas repetidas esperam a mesma ação. */
  stand({ instant = false } = {}) {
    if (instant) this.script.finish()
    this.standing ??= (async () => {
      this.script.reset({ fast: instant })
      await this.standUp()
      this.release()
      this.standing = null
    })()
    return this.standing
  }

  /** Fim de roteiro: corpo da física no lugar do personagem, pose neutra e controle livre. */
  release() {
    this.script.reset()
    const { x, z } = this.nav ? this.nav.clamp(this.position.x, this.position.z) : this.position
    this.limbs.arms.weight = 0
    this.model.position.y = 0
    this.setOpacity(1)
    this.teleport(x, z)
    this.play('Idle', 0.2)
    this.mode = 'free'
  }
}
