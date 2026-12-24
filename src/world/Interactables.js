import * as THREE from 'three'
import gsap from 'gsap'
import { ROOM_ITEMS } from '../content/room.js'
import { isTouch } from '../core/Quality.js'
import { t, onLang } from '../core/i18n.js'

// Apontar e clicar: passar o mouse destaca o objeto e mostra o nome; clicar/tocar faz o personagem
// ir até ele sozinho. Clicar no chão leva o personagem até o ponto. Pontos discretos marcam os
// objetos (sempre no celular, que não tem "hover"; no desktop, só por alguns segundos no início).
export class Interactables {
  constructor({ exp }) {
    this.exp = exp
    this.room = exp.room
    this.camera = exp.cameraRig.camera
    this.raycaster = new THREE.Raycaster()
    this.ndc = new THREE.Vector2()
    this.enabled = false
    this.hovered = null
    this.touch = isTouch()

    this.tip = document.createElement('div')
    this.tip.className = 'tip'
    this.tip.setAttribute('aria-hidden', 'true')
    this.dots = document.createElement('div')
    this.dots.className = 'hotspots'
    this.list = document.createElement('nav')
    this.list.className = 'objects'
    exp.uiRoot.append(this.dots, this.tip, this.list)

    this.entries = [...this.room.items.values()]
      .filter((item) => ROOM_ITEMS[item.id])
      .map((item) => {
        const info = ROOM_ITEMS[item.id]
        const dot = document.createElement('button')
        dot.type = 'button'
        dot.className = 'hotspot'
        dot.addEventListener('click', () => this.#trigger(item.id))
        dot.addEventListener('pointerenter', () => this.#setHover(item.id))
        dot.addEventListener('pointerleave', () => this.#setHover(null))
        this.dots.append(dot)
        return { item, info, dot, pos: item.center.clone().add(new THREE.Vector3(0, 0.05, 0)) }
      })
    // Lista acessível (teclado/leitor de tela) — também serve de "menu" no celular.
    this.list.innerHTML = this.entries
      .map((e) => `<button type="button" data-id="${e.item.id}"></button>`)
      .join('')
    this.#texts()
    onLang(() => this.#texts())
    this.list.addEventListener('click', (ev) => {
      const id = ev.target.closest('[data-id]')?.dataset.id
      if (id) this.#trigger(id)
    })

    this.ring = this.#makeRing()
    exp.scene.add(this.ring)

    exp.bus.on('hover', (p) => this.#onHover(p))
    exp.bus.on('tap', (p) => this.#onTap(p))
    this.showDots = this.touch
    gsap.set([this.dots, this.list], { autoAlpha: 0 })
  }

  /** Nomes dos objetos no idioma atual (lista, pontos e leitor de tela). */
  #texts() {
    this.list.setAttribute('aria-label', t('objects.aria'))
    for (const e of this.entries) {
      e.dot.setAttribute('aria-label', `${e.info.label}: ${e.info.hint}`)
      this.list.querySelector(`[data-id="${e.item.id}"]`).textContent = e.info.label
    }
  }

  setEnabled(on) {
    this.enabled = on
    if (!on) this.#setHover(null)
    this.dots.inert = this.list.inert = !on
    gsap.to([this.dots, this.list], { autoAlpha: on ? 1 : 0, duration: 0.3, overwrite: true })
    if (on && !this.touch && !this.introDone) {
      // No desktop os pontos aparecem só no começo, para ensinar que dá para clicar nas coisas.
      this.introDone = true
      this.showDots = true
      gsap.delayedCall(6, () => (this.showDots = false))
    }
  }

  #pick(x, y) {
    this.ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1)
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hits = this.raycaster.intersectObjects(this.room.pickables, false)
    return hits.find((h) => h.object.visible && (h.object.material.opacity ?? 1) > 0.5) ?? null
  }

  #onHover(p) {
    if (!this.enabled || !p) return this.#setHover(null)
    const hit = this.#pick(p.x, p.y)
    const id = hit?.object.userData.interact ?? null
    this.#setHover(ROOM_ITEMS[id] ? id : null, p)
  }

  #setHover(id, p) {
    if (this.hovered !== id) {
      if (this.hovered) this.room.highlight(this.hovered, false)
      if (id) this.room.highlight(id, true)
      this.hovered = id
      this.exp.canvas.style.cursor = id ? 'pointer' : ''
      if (id) {
        const info = ROOM_ITEMS[id]
        this.tip.innerHTML = `<strong>${info.label}</strong><span>${info.hint}</span>`
      }
      gsap.to(this.tip, { autoAlpha: id ? 1 : 0, duration: 0.15 })
    }
    if (id && p) gsap.set(this.tip, { x: p.x + 16, y: p.y + 18 })
  }

  #onTap({ x, y }) {
    if (!this.enabled && !this.exp.actions?.busy) return
    const hit = this.#pick(x, y)
    if (!hit) return
    const id = hit.object.userData.interact
    if (id && ROOM_ITEMS[id]) return this.#trigger(id)
    // Qualquer outra superfície: anda até o ponto alcançável mais próximo do clique.
    const target = this.exp.player.nav.clamp(hit.point.x, hit.point.z)
    this.#showRing(target)
    this.exp.actions.walk(target)
  }

  #trigger(id) {
    this.#setHover(null)
    this.exp.actions.interact(id)
  }

  #makeRing() {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.12, 0.16, 40),
      new THREE.MeshBasicMaterial({ color: '#4af626', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.renderOrder = 2
    return ring
  }

  #showRing(p) {
    this.ring.position.set(p.x, 0.015, p.z)
    gsap.fromTo(this.ring.scale, { x: 0.4, y: 0.4, z: 0.4 }, { x: 1.2, y: 1.2, z: 1.2, duration: 0.6, ease: 'power2.out' })
    gsap.fromTo(this.ring.material, { opacity: 0.9 }, { opacity: 0, duration: 0.7, ease: 'power1.in' })
  }

  update() {
    const show = this.enabled && this.showDots
    const v = new THREE.Vector3()
    for (const e of this.entries) {
      v.copy(e.pos).project(this.camera)
      const visible = show && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05
      e.dot.style.opacity = visible ? '' : '0'
      e.dot.style.pointerEvents = visible ? '' : 'none'
      if (visible) {
        e.dot.style.transform = `translate(${((v.x + 1) / 2) * window.innerWidth}px, ${((1 - v.y) / 2) * window.innerHeight}px)`
      }
    }
  }
}
