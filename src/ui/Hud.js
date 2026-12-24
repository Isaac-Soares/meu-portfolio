import gsap from 'gsap'
import { dur } from '../core/motion.js'
import { isTouch } from '../core/Quality.js'
import { t, onLang, langButton } from '../core/i18n.js'

// Interface fixa do quarto: dica de uso + atalhos (idioma, desktop, LED, qualidade).
export class Hud {
  constructor(root, bus) {
    this.el = document.createElement('div')
    this.el.className = 'hud'
    this.el.innerHTML = `
      <p class="hud__hint"></p>
      <div class="hud__actions">
        <button type="button" class="hud__btn" data-act="desktop"></button>
        <button type="button" class="hud__btn" data-act="led"><span data-t="hud.led"></span>: <span data-led></span></button>
        <button type="button" class="hud__btn" data-act="quality"><span data-t="hud.quality"></span>: <span data-quality></span></button>
      </div>`
    this.el.querySelector('.hud__actions').prepend(langButton('hud__btn'))
    root.append(this.el)
    this.qualityId = null
    this.ledId = null
    this.el.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act
      if (act === 'desktop') bus.emit('os:enter', { instant: false, direct: true })
      if (act === 'led') bus.emit('led:cycle')
      if (act === 'quality') bus.emit('quality:cycle')
    })
    this.#texts()
    onLang(() => this.#texts())
    gsap.set(this.el, { autoAlpha: 0 })
  }

  #texts() {
    this.el.querySelector('.hud__hint').innerHTML = t(isTouch() ? 'hud.hintTouch' : 'hud.hintMouse')
    this.el.querySelector('[data-act="desktop"]').textContent = t('hud.desktop')
    this.el.querySelector('[data-act="led"]').setAttribute('aria-label', t('hud.ledAria'))
    this.el.querySelector('[data-act="quality"]').setAttribute('aria-label', t('hud.qualityAria'))
    this.el.querySelectorAll('[data-t]').forEach((s) => (s.textContent = t(s.dataset.t)))
    if (this.qualityId) this.setQuality(this.qualityId)
    if (this.ledId) this.setLed(this.ledId)
  }

  setQuality(id) {
    this.qualityId = id
    this.el.querySelector('[data-quality]').textContent = t(`quality.${id}`)
  }

  setLed(id) {
    this.ledId = id
    this.el.querySelector('[data-led]').textContent = t(`led.${id}`)
  }

  show() {
    this.el.inert = false
    gsap.to(this.el, { autoAlpha: 1, duration: dur(0.4), ease: 'power2.out', overwrite: true })
  }

  hide() {
    this.el.inert = true
    gsap.to(this.el, { autoAlpha: 0, duration: dur(0.25), ease: 'power2.in', overwrite: true })
  }
}
