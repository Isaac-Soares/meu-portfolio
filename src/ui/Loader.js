import gsap from 'gsap'
import { dur } from '../core/motion.js'
import { t, onLang, langButton } from '../core/i18n.js'

// Tela de boot estilo BIOS com progresso real (LoadingManager + inicialização da física).
const BAR = 28
const STEPS = [0, 0.05, 0.25, 0.6, 0.9, 1] // progresso em que cada linha (boot.s0…s5) aparece

export class Loader {
  constructor(root) {
    this.el = document.createElement('section')
    this.el.className = 'boot'
    this.el.innerHTML = `
      <div class="boot__inner">
        <pre class="boot__log" aria-live="polite"></pre>
        <p class="boot__bar" aria-hidden="true"></p>
        <div class="boot__actions" hidden>
          <button type="button" class="boot__btn boot__btn--primary" data-go="room"></button>
          <button type="button" class="boot__btn" data-go="desktop"></button>
        </div>
        <p class="boot__hint" hidden></p>
      </div>`
    this.el.append(langButton('lang--boot'))
    root.append(this.el)
    this.log = this.el.querySelector('.boot__log')
    this.bar = this.el.querySelector('.boot__bar')
    this.actions = this.el.querySelector('.boot__actions')
    this.hint = this.el.querySelector('.boot__hint')
    this.shown = 0
    this.error = null
    this.#texts()
    this.off = onLang(() => this.#texts())
    this.setProgress(0)
  }

  #texts() {
    this.el.setAttribute('aria-label', t('boot.aria'))
    this.actions.querySelector('[data-go="room"]').textContent = t('boot.room')
    this.actions.querySelector('[data-go="desktop"]').textContent = t('boot.desktop')
    this.hint.textContent = t('boot.hint')
    this.#renderLog()
  }

  #renderLog() {
    let text = ''
    for (let i = 0; i < this.shown; i++) text += `${t(`boot.s${i}`)}\n`
    if (this.error) text += `\n${t('boot.error', { msg: this.error.message })}`
    this.log.textContent = text
  }

  setProgress(p) {
    const n = Math.round(p * BAR)
    this.bar.textContent = `[${'█'.repeat(n)}${'░'.repeat(BAR - n)}] ${String(Math.round(p * 100)).padStart(3)}%`
    const before = this.shown
    while (this.shown < STEPS.length && STEPS[this.shown] <= p) this.shown++
    if (this.shown !== before) this.#renderLog()
  }

  fail(error) {
    this.error = error
    this.#renderLog()
  }

  /** Mostra as opções e resolve com 'room' ou 'desktop'. */
  ready() {
    this.actions.hidden = false
    this.hint.hidden = false
    gsap.from([this.actions, this.hint], { autoAlpha: 0, y: 6, duration: dur(0.4), stagger: 0.08, ease: 'power3.out' })
    this.actions.querySelector('button').focus()
    return new Promise((resolve) => {
      this.actions.addEventListener('click', (e) => {
        const go = e.target.closest('[data-go]')?.dataset.go
        if (go) resolve(go)
      })
    })
  }

  hide() {
    this.off()
    return gsap
      .to(this.el, { autoAlpha: 0, duration: dur(0.6), ease: 'power2.inOut' })
      .then(() => this.el.remove())
  }
}
