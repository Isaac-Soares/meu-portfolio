import gsap from 'gsap'
import { dur } from '../core/motion.js'
import { t, onLang } from '../core/i18n.js'

// Painel que aparece quando o personagem chega a um objeto (lateral no desktop, "gaveta" no celular).
export class InfoCard {
  constructor(root, bus) {
    this.bus = bus
    this.el = document.createElement('section')
    this.el.className = 'card'
    this.el.setAttribute('role', 'dialog')
    this.el.setAttribute('aria-modal', 'false')
    this.el.setAttribute('aria-labelledby', 'card-title')
    this.el.innerHTML = `
      <button type="button" class="card__close">×</button>
      <p class="card__kicker"></p>
      <h2 class="card__title" id="card-title"></h2>
      <div class="card__body"></div>
      <div class="card__actions"></div>`
    root.append(this.el)
    this.open = false
    this.onClose = null
    this.source = null
    this.el.querySelector('.card__close').addEventListener('click', () => this.close())
    this.el.querySelector('.card__actions').addEventListener('click', (e) => {
      const ev = e.target.closest('[data-event]')?.dataset.event
      if (!ev) return
      this.close()
      bus.emit(ev, {})
    })
    // Trocar o idioma com o painel aberto reescreve o conteúdo na hora.
    onLang(() => {
      this.el.querySelector('.card__close').setAttribute('aria-label', t('card.close'))
      if (this.open) this.#fill()
    })
    this.el.querySelector('.card__close').setAttribute('aria-label', t('card.close'))
    gsap.set(this.el, { autoAlpha: 0 })
  }

  #fill() {
    const { kicker = '', title = '', body = '', actions = [] } = this.source() ?? {}
    this.el.querySelector('.card__kicker').textContent = kicker
    this.el.querySelector('.card__title').textContent = title
    this.el.querySelector('.card__body').innerHTML = body
    this.el.querySelector('.card__actions').innerHTML = actions
      .map((a) => `<button type="button" class="card__btn" data-event="${a.event}">${a.label}</button>`)
      .join('')
  }

  /** `content` é uma função que devolve { kicker, title, body, actions } no idioma atual. */
  show(content, onClose) {
    this.onClose = onClose
    this.source = typeof content === 'function' ? content : () => content
    this.#fill()
    this.open = true
    this.el.inert = false
    document.body.classList.add('has-card')
    gsap.fromTo(this.el, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: dur(0.45), ease: 'power3.out' })
    this.el.querySelector('.card__close').focus({ preventScroll: true })
  }

  /** Fecha e avisa quem abriu (que devolve a câmera ao quarto). `silent` = sem callback. */
  close({ silent = false } = {}) {
    if (!this.open) return
    this.open = false
    this.el.inert = true
    document.body.classList.remove('has-card')
    gsap.to(this.el, { autoAlpha: 0, y: 16, duration: dur(0.25), ease: 'power2.in' })
    const cb = this.onClose
    this.onClose = null
    if (!silent) cb?.()
  }
}
