import * as THREE from 'three'
import gsap from 'gsap'
import { dur, motion } from '../core/motion.js'
import { isTouch } from '../core/Quality.js'

// Prompt contextual preso a um ponto do mundo: "Segurar [E] Sentar no PC".
const RING = 2 * Math.PI * 15

export class Prompt {
  constructor(root) {
    this.anchor = document.createElement('div')
    this.anchor.className = 'prompt-anchor'
    this.anchor.innerHTML = `
      <button class="prompt" type="button">
        <span class="prompt__key" aria-hidden="true">
          <svg viewBox="0 0 36 36"><circle class="prompt__track" cx="18" cy="18" r="15"/><circle class="prompt__ring" cx="18" cy="18" r="15"/></svg>
          <kbd>${isTouch() ? '●' : 'E'}</kbd>
        </span>
        <span class="prompt__text"><span class="prompt__verb">${isTouch() ? 'Tocar' : 'Segurar'}</span><span class="prompt__label"></span></span>
      </button>`
    root.append(this.anchor)
    this.button = this.anchor.querySelector('.prompt')
    this.label = this.anchor.querySelector('.prompt__label')
    this.ring = this.anchor.querySelector('.prompt__ring')
    this.ring.style.strokeDasharray = RING
    this.ring.style.strokeDashoffset = RING
    this.button.addEventListener('click', () => this.onActivate?.())
    gsap.set(this.button, { autoAlpha: 0, y: 8 })
    this.v = new THREE.Vector3()
    this.visible = false
  }

  show(text) {
    this.label.textContent = text
    this.visible = true
    gsap.to(this.button, { autoAlpha: 1, y: 0, duration: dur(0.28), ease: motion.ease.out, overwrite: true })
  }

  hide() {
    this.visible = false
    gsap.to(this.button, { autoAlpha: 0, y: 6, duration: dur(0.18), ease: motion.ease.in, overwrite: true })
  }

  place(worldPosition, camera) {
    const v = this.v.copy(worldPosition).project(camera)
    const x = (v.x * 0.5 + 0.5) * window.innerWidth
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight
    this.anchor.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
  }

  setProgress(p) {
    this.ring.style.strokeDashoffset = RING * (1 - Math.min(1, p))
  }
}
