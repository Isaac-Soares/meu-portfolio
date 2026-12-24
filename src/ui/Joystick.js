import gsap from 'gsap'

// Joystick virtual + botão de interação (somente em telas de toque).
const RADIUS = 46

export class Joystick {
  constructor(root, input) {
    this.input = input
    this.el = document.createElement('div')
    this.el.className = 'touch-controls'
    this.el.innerHTML = `
      <div class="joystick" aria-hidden="true"><div class="joystick__knob"></div></div>
      <button class="touch-btn" type="button" aria-label="Interagir (segurar)">E</button>`
    root.append(this.el)
    const base = this.el.querySelector('.joystick')
    const knob = this.el.querySelector('.joystick__knob')
    const btn = this.el.querySelector('.touch-btn')

    let id = null
    let cx = 0
    let cy = 0
    const move = (e) => {
      let dx = e.clientX - cx
      let dy = e.clientY - cy
      const len = Math.hypot(dx, dy)
      if (len > RADIUS) {
        dx = (dx / len) * RADIUS
        dy = (dy / len) * RADIUS
      }
      gsap.set(knob, { x: dx, y: dy })
      input.setJoystick(dx / RADIUS, -dy / RADIUS)
    }
    base.addEventListener('pointerdown', (e) => {
      id = e.pointerId
      base.setPointerCapture(id)
      const r = base.getBoundingClientRect()
      cx = r.left + r.width / 2
      cy = r.top + r.height / 2
      move(e)
    })
    base.addEventListener('pointermove', (e) => e.pointerId === id && move(e))
    const release = (e) => {
      if (e.pointerId !== id) return
      id = null
      input.setJoystick(0, 0)
      gsap.to(knob, { x: 0, y: 0, duration: 0.25, ease: 'power3.out' })
    }
    base.addEventListener('pointerup', release)
    base.addEventListener('pointercancel', release)

    const press = (on) => (e) => {
      e.preventDefault()
      input.interactTouch = on
      btn.classList.toggle('is-pressed', on)
    }
    btn.addEventListener('pointerdown', press(true))
    btn.addEventListener('pointerup', press(false))
    btn.addEventListener('pointercancel', press(false))
    btn.addEventListener('pointerleave', press(false))
  }

  setVisible(on) {
    gsap.to(this.el, { autoAlpha: on ? 1 : 0, duration: 0.2 })
  }
}
