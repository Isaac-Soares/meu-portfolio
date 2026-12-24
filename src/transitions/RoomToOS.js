import * as THREE from 'three'
import gsap from 'gsap'
import { motion } from '../core/motion.js'
import { t } from '../core/i18n.js'
import { ChairSequence } from '../world/ChairSequence.js'

// Cena da cadeira vista de lado, de dentro do quarto.
const SIDE_VIEW = { position: new THREE.Vector3(-1.6, 1.85, 1.55), lookAt: new THREE.Vector3(0.5, 0.75, -0.45) }

// Ponto por onde a câmera passa, ao lado da cabeça dele, entre o quarto e o monitor.
const OVER_SHOULDER = new THREE.Vector3(-0.15, 1.5, -0.55)

// Coreografia quarto → desktop e volta.
// No quarto o monitor fica ligado, com o wallpaper.
// Entrar: ir até atrás da cadeira → puxar, dar a volta e sentar (ChairSequence) → a tela apaga → deslizar
//         até a mesa com a câmera indo ao monitor → o PC inicia (clarão verde, log, logo e barra) → o
//         desktop expande (FLIP) → 3D pausa.
// Sair (Esc / Levantar): o desktop encolhe até o monitor, que segue ligado → ele desliza para trás,
//         levanta ao lado e guarda a cadeira.
// Espaço, Enter ou clique pulam a cena; Esc durante a entrada cancela.
export class RoomToOS {
  constructor(exp) {
    this.exp = exp
    this.state = 'room' // room | entering | os | exiting
    this.chair = new ChairSequence(exp)
    this.crt = document.createElement('div')
    this.crt.className = 'crt'
    this.crt.setAttribute('aria-hidden', 'true')
    this.crt.innerHTML = `
      <div class="crt__log"></div>
      <div class="crt__splash"><strong>IsaacOS</strong><span class="crt__bar"><i></i></span><em></em></div>
      <div class="crt__flash"></div>`
    exp.uiRoot.append(this.crt)
    gsap.set(this.crt, { autoAlpha: 0 })

    const { bus, canvas } = exp
    bus.on('os:enter', (opts) => this.enter(opts))
    bus.on('os:exit', () => this.exit())
    bus.on('escape', () => (this.state === 'os' ? this.exit() : this.state === 'entering' && this.abort()))
    bus.on('skip', () => this.skip())
    canvas.addEventListener('pointerdown', () => this.state === 'entering' && this.skip())
  }

  // ---------- controle ----------
  skip() {
    if (this.state !== 'entering' && this.state !== 'exiting') return
    this.skipping = true
    this.exp.player.finishWalk()
    this.exp.player.script.finish()
    this.exp.cameraRig.tween?.progress(1)
    this.timeline?.progress(1)
  }

  abort() {
    this.aborted = true
    this.exp.player.cancelWalk()
    if (!this.chair.sitting) this.exp.player.script.stop() // no meio do gesto de sentar, termina e então levanta
    this.exp.cameraRig.tween?.kill()
    if (this.starting) this.timeline.kill() // PC ainda iniciando: desiste na hora
  }

  // ---------- entrar ----------
  async enter({ direct = false, instant = false } = {}) {
    if (this.state !== 'room') return
    const { player, cameraRig, room } = this.exp
    this.state = 'entering'
    this.skipping = instant
    this.aborted = false
    this.exp.setRoomControls(false)
    this.exp.card?.close({ silent: true })
    this.exp.actions.token++ // cancela qualquer ação de objeto em andamento
    this.exp.actions.current = null
    const { chair } = this
    const cut = instant || direct || motion.reduced // sem a cena da cadeira
    if (player.mode === 'seated') await player.stand({ instant: cut })
    if (this.aborted) return this.#backToRoom()

    const { screens } = this.exp
    if (cut) {
      chair.seatNow()
      if (!instant && !motion.reduced) screens.power(false)
      if (direct && !motion.reduced) await this.#flyToMonitor(1.4)
    } else {
      // 1. Até atrás da cadeira, com a câmera indo para um ângulo em que a cena aparece de lado.
      player.script.reset({ fast: this.skipping })
      if (!this.skipping) cameraRig.flyTo({ ...SIDE_VIEW, duration: 1.6 })
      await player.walkTo(chair.behind)
      if (this.aborted) return this.#backToRoom()
      // 2. Puxar, dar a volta, sentar.
      for (const step of ['pull', 'around', 'sit']) {
        await chair[step]()
        if (this.aborted) return this.#backToRoom()
      }
      // 3. A tela apaga e ele desliza até a mesa enquanto a câmera chega ao monitor.
      screens.power(false)
      const roll = chair.rollIn()
      if (!this.skipping) await new Promise((r) => gsap.delayedCall(0.6, r)) // dá tempo de ver ele deslizar
      await Promise.all([roll, this.skipping || this.aborted ? null : this.#flyToMonitor(1.8)])
    }
    if (this.aborted) return this.#backToRoom()
    const shot = this.#monitorShot()
    cameraRig.place(shot.position, shot.lookAt)

    // 4. O PC inicia e a tela vira o desktop.
    const started = await this.#revealOS(instant || this.skipping)
    if (!started) return this.#backToRoom()
    screens.power(true, { instant: true }) // por baixo do desktop, pronto para quando ele levantar
    this.state = 'os'
    if (this.aborted) return this.exit() // Esc com o desktop já abrindo
    this.exp.setWorldPaused(true)
    this.exp.os.boot()
  }

  // ---------- sair ----------
  async exit() {
    if (this.state !== 'os') return
    this.state = 'exiting'
    this.skipping = false
    this.exp.setWorldPaused(false)
    await this.#hideOS()
    await this.#backToRoom()
  }

  async #backToRoom() {
    const { player, cameraRig } = this.exp
    const { chair } = this
    this.state = 'exiting'
    this.exp.screens.power(true)
    const via = chair.occupied ? OVER_SHOULDER : undefined
    const camera = cameraRig.returnHome(motion.reduced ? 0.2 : 1.8, { via })
    if (chair.occupied) await chair.leave()
    else if (player.mode === 'seated') await player.stand()
    else await chair.cancel()
    await camera
    this.state = 'room'
    this.exp.setRoomControls(true)
  }

  // ---------- peças ----------
  #flyToMonitor(duration) {
    return this.exp.cameraRig.flyTo({ ...this.#monitorShot(), via: OVER_SHOULDER, duration })
  }

  /** A cada quadro: o personagem (e a cadeira, se ele está nela) some quando a câmera passa colada nele. */
  update() {
    const { player, cameraRig } = this.exp
    const head = this.head ??= new THREE.Vector3()
    const d = cameraRig.camera.position.distanceTo(player.headPosition(head))
    if (this.chair.occupied) this.chair.setOpacity(THREE.MathUtils.smoothstep(d, 0.75, 1.15))
    else player.setOpacity(THREE.MathUtils.smoothstep(d, 0.5, 0.75))
  }

  /** Enquadramento final: centro da tela principal; no celular em retrato, recua até a tela caber. */
  #monitorShot() {
    const { room, cameraRig } = this.exp
    const lookAt = room.markers.CAM_monitor_target.clone()
    const from = room.markers.CAM_monitor.clone()
    const size = room.screens.main.getSize(new THREE.Vector3())
    const dist = Math.max(from.distanceTo(lookAt), cameraRig.distanceToFit(size.x + 0.06, size.y + 0.06))
    const dir = from.sub(lookAt).normalize()
    return { position: lookAt.clone().addScaledVector(dir, dist), lookAt }
  }

  /** Retângulo da tela principal em pixels (projeção dos 8 cantos da caixa). */
  #screenRect() {
    const box = this.exp.room.screens.main
    const cam = this.exp.cameraRig.camera
    cam.updateMatrixWorld()
    const v = new THREE.Vector3()
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam)
      const x = ((v.x + 1) / 2) * window.innerWidth
      const y = ((1 - v.y) / 2) * window.innerHeight
      minX = Math.min(minX, x); maxX = Math.max(maxX, x)
      minY = Math.min(minY, y); maxY = Math.max(maxY, y)
    }
    return { left: minX, top: minY, width: maxX - minX, height: maxY - minY }
  }

  /** Inicia o PC e abre o desktop. Devolve false se a pessoa desistiu (Esc) antes de o desktop aparecer. */
  #revealOS(instant) {
    const { os, screens } = this.exp
    const el = os.root
    if (instant || motion.reduced) {
      os.show()
      return gsap.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: instant ? 0.35 : 0.2 }).then(() => true)
    }
    const { crt } = this
    const [log, splash, flash] = crt.children
    const [logo, bar, status] = splash.children
    log.innerHTML = ['pc.l0', 'pc.l1', 'pc.l2', 'pc.l3', 'pc.l4'].map((k) => `<p>${t(k)}</p>`).join('')
    status.textContent = t('pc.start')
    const lines = [...log.children]
    const r = this.#screenRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    gsap.set(crt, { left: r.left, top: r.top, width: r.width, height: r.height, fontSize: r.width / 50, autoAlpha: 1, scaleX: 0.02, scaleY: 0.008 })
    gsap.set([splash, ...lines], { autoAlpha: 0 })
    gsap.set(log, { autoAlpha: 1 })
    gsap.set(flash, { opacity: 1 })
    gsap.set(bar.firstElementChild, { scaleX: 0 })
    this.starting = true
    return new Promise((resolve) => {
      this.timeline = gsap
        .timeline({
          onComplete: () => resolve(true),
          onInterrupt: () => {
            this.starting = false
            gsap.to(crt, { autoAlpha: 0, duration: 0.2 })
            resolve(false)
          },
        })
        // clarão verde: um ponto vira linha, a linha vira tela
        .to(crt, { scaleX: 1, duration: 0.16, ease: 'power2.out' })
        .to(crt, { scaleY: 1, duration: 0.22, ease: 'power3.out' })
        .add(() => screens.power(true, { only: 'left' }))
        .to(flash, { opacity: 0, duration: 0.45, ease: 'power2.out' })
        // verificação de hardware, linha a linha
        .to(lines, { autoAlpha: 1, duration: 0.01, stagger: 0.15 }, '-=0.2')
        .to(log, { autoAlpha: 0, duration: 0.12 }, '+=0.25')
        // logo e barra de progresso
        .to(splash, { autoAlpha: 1, duration: 0.25 })
        .fromTo(logo, { scale: 0.94 }, { scale: 1, duration: 1.2, ease: 'power2.out' }, '<')
        .to(bar.firstElementChild, { scaleX: 1, duration: 1.1, ease: 'steps(14)' }, '<')
        // o desktop aparece na tela e cresce até ocupar tudo
        .to(flash, { opacity: 0.75, duration: 0.1 }, '+=0.1')
        .add(() => {
          this.starting = false
          os.show()
          gsap.set(el, { transformOrigin: '0 0', x: r.left, y: r.top, scaleX: r.width / vw, scaleY: r.height / vh })
        })
        .fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, immediateRender: false })
        .fromTo(
          el,
          { x: r.left, y: r.top, scaleX: r.width / vw, scaleY: r.height / vh },
          { x: 0, y: 0, scaleX: 1, scaleY: 1, duration: 0.8, ease: 'expo.inOut', immediateRender: false },
          '+=0.05',
        )
        .set(crt, { autoAlpha: 0 })
        .set(el, { clearProps: 'transform,transformOrigin' })
    })
  }

  /** O desktop encolhe até o monitor, que continua ligado com o mesmo wallpaper. */
  #hideOS() {
    const os = this.exp.os
    const el = os.root
    if (motion.reduced) {
      return gsap.to(el, { autoAlpha: 0, duration: 0.2 }).then(() => {
        os.hide()
        gsap.set(el, { clearProps: 'opacity,visibility' })
      })
    }
    const r = this.#screenRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    this.timeline = gsap
      .timeline()
      .set(el, { transformOrigin: '0 0' })
      .to(el, { x: r.left, y: r.top, scaleX: r.width / vw, scaleY: r.height / vh, duration: 0.6, ease: 'expo.inOut' })
      .to(el, { autoAlpha: 0, duration: 0.2 })
      .add(() => os.hide())
      .set(el, { clearProps: 'transform,transformOrigin,opacity,visibility' })
    return this.timeline.then(() => {})
  }
}
