// Entrada unificada: clique/toque (tap) nos objetos, arraste para girar a câmera, roda/pinça para zoom
// e, como atalho para quem gosta, WASD/setas + Shift para andar.
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
}

const isTyping = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

export class Input {
  constructor(bus, canvas) {
    this.bus = bus
    this.enabled = false // movimento liberado só depois do boot
    this.pressed = new Set()
    this.run = false
    this.interactKey = false
    this.interactTouch = false
    this.joy = { x: 0, y: 0 }
    this.move = { x: 0, y: 0 }
    this.look = { dx: 0, dy: 0, zoom: 0 }
    this.drag = null

    window.addEventListener('keydown', (e) => this.#onKey(e, true))
    window.addEventListener('keyup', (e) => this.#onKey(e, false))
    window.addEventListener('blur', () => this.reset())

    // Arrastar gira a câmera; toque/clique curto (sem arrastar) vira "tap"; dois dedos = pinça (zoom).
    this.pointers = new Map()
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() })
      canvas.setPointerCapture(e.pointerId)
      if (this.pointers.size === 2) this.pinch = this.#pinchDistance()
    })
    canvas.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId)
      if (!p) {
        if (e.pointerType === 'mouse') this.bus.emit('hover', { x: e.clientX, y: e.clientY })
        return
      }
      if (this.pointers.size === 2) {
        p.x = e.clientX
        p.y = e.clientY
        const d = this.#pinchDistance()
        this.look.zoom -= (d - this.pinch) * 0.012
        this.pinch = d
        p.moved = true
        return
      }
      this.look.dx += e.clientX - p.x
      this.look.dy += e.clientY - p.y
      p.x = e.clientX
      p.y = e.clientY
      if (Math.hypot(p.x - p.sx, p.y - p.sy) > 8) p.moved = true
      this.dragging = p.moved
    })
    const end = (e) => {
      const p = this.pointers.get(e.pointerId)
      if (!p) return
      this.pointers.delete(e.pointerId)
      this.dragging = false
      const isTap = e.type === 'pointerup' && !p.moved && performance.now() - p.t < 600 && this.pointers.size === 0
      if (isTap) this.bus.emit('tap', { x: e.clientX, y: e.clientY, pointerType: e.pointerType })
    }
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
    canvas.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.bus.emit('hover', null))
    canvas.addEventListener('wheel', (e) => (this.look.zoom += Math.sign(e.deltaY) * 0.45), { passive: true })
  }

  #pinchDistance() {
    const [a, b] = [...this.pointers.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  #onKey(e, down) {
    if (isTyping(e.target)) return
    const dir = KEYMAP[e.code]
    if (dir) {
      if (down) this.pressed.add(dir)
      else this.pressed.delete(dir)
      if (e.code.startsWith('Arrow') && this.enabled) e.preventDefault()
      return
    }
    if (e.key === 'Shift') this.run = down
    else if (e.code === 'KeyE') this.interactKey = down
    else if (down && !e.repeat) {
      if (e.key === 'Escape') this.bus.emit('escape')
      else if (e.code === 'Backquote') this.bus.emit('debug:toggle')
      else if (e.code === 'KeyL') this.bus.emit('led:cycle')
      else if (e.code === 'Space' || e.key === 'Enter') this.bus.emit('skip')
    }
  }

  get interactHeld() {
    return this.enabled && (this.interactKey || this.interactTouch)
  }

  setJoystick(x, y) {
    this.joy.x = x
    this.joy.y = y
  }

  reset() {
    this.pressed.clear()
    this.run = false
    this.interactKey = false
    this.interactTouch = false
    this.setJoystick(0, 0)
  }

  /** Chamado uma vez por quadro: consolida teclado + joystick em um vetor (x = direita, y = frente). */
  update() {
    if (!this.enabled) {
      this.move.x = this.move.y = 0
      return
    }
    let x = (this.pressed.has('right') ? 1 : 0) - (this.pressed.has('left') ? 1 : 0)
    let y = (this.pressed.has('up') ? 1 : 0) - (this.pressed.has('down') ? 1 : 0)
    const len = Math.hypot(x, y)
    if (len > 1) {
      x /= len
      y /= len
    }
    if (Math.hypot(this.joy.x, this.joy.y) > 0.08) {
      x = this.joy.x
      y = this.joy.y
    }
    this.move.x = x
    this.move.y = y
  }

  consumeLook() {
    const out = { ...this.look }
    this.look.dx = this.look.dy = this.look.zoom = 0
    return out
  }
}
