import gsap from 'gsap'
import { dur, motion } from '../core/motion.js'
import { portfolioData as data } from '../content/data.js'
import { t, lang, onLang, langButton } from '../core/i18n.js'
import { renderAbout, mountAbout } from './about.js'

// Desktop IsaacOS (DOM). Independente do mundo 3D: conversa só pelo EventBus ('os:exit').
// Apps: About_ME.txt, Projetos e Minecraft (Eaglercraft). Tudo em PT/EN — trocar o idioma reescreve
// as janelas abertas na hora (menos o jogo, que não tem texto nosso).
const base = import.meta.env.BASE_URL
const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`
const github = data.contact.find((c) => c.label === 'GitHub')?.href

const APPS = {
  about: {
    icon: 'os/icons/about.png',
    size: [860, 640],
    render: renderAbout,
    mount: mountAbout,
  },
  projects: {
    icon: 'os/icons/projects.png',
    size: [720, 540],
    render: () => `
      <ul class="projects">${data.projects
        .map(
          (p) => `
        <li class="project" style="--tag:${esc(p.tagColor)}">
          <header>
            <span class="project__emoji" aria-hidden="true">${esc(p.emoji)}</span>
            <div><h3>${esc(p.name)}</h3><p class="project__sub">${esc(p.subtitle)}</p></div>
            <span class="project__type">${esc(p.type)}</span>
          </header>
          <p>${esc(p.about)}</p>
          <ul class="project__stack">${p.stack.map((s) => `<li style="--c:${esc(s.color)}">${esc(s.label)}</li>`).join('')}</ul>
          <details><summary>${t('os.featuresChallenge')}</summary>
            <ul>${p.features.map((f) => `<li>${f}</li>`).join('')}</ul>
            <p><strong>${t('os.challenge')}:</strong> ${esc(p.challenge)}</p>
          </details>
          <p class="project__links">${link(p.github, 'GitHub')}${p.demo ? ` · ${link(p.demo, t('os.demo'))}` : ''}</p>
        </li>`,
        )
        .join('')}</ul>`,
  },
  minecraft: {
    icon: 'os/icons/minecraft.png',
    size: [980, 620],
    game: true,
    // Eaglercraft 1.8.8 (o mesmo do IsaacOS 2D). Só carrega quando a janela abre e para ao fechar.
    render: () => `
      <iframe class="game" src="${base}os/apps/minecraft.html" title="Minecraft 1.8.8 (Eaglercraft)"
        allow="fullscreen; keyboard; gamepad" sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock"></iframe>`,
  },
}
// Bordas e cantos por onde a janela pode ser redimensionada (n/s/e/w = lados).
const EDGES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const MIN_SIZE = [320, 220]
const title = (id) => t(`os.app.${id}`)

export class OS {
  constructor(root, bus) {
    this.root = root
    this.bus = bus
    this.windows = new Map()
    this.maximized = new Set() // lembra quais apps ficaram em tela cheia ao fechar e reabrir
    this.z = 10
    this.booted = false

    root.className = 'os'
    root.hidden = true
    root.inert = true
    root.setAttribute('role', 'application')
    // Endereço completo: um caminho relativo dentro de uma variável CSS é resolvido a partir do arquivo
    // .css (assets/ na versão publicada), e a imagem não seria encontrada.
    root.style.setProperty('--wallpaper', `url("${new URL(`${base}os/wallpaper.jpg`, document.baseURI).href}")`)
    root.innerHTML = `
      <div class="os__screen">
        <ul class="os__icons">
          ${Object.entries(APPS)
            .map(([id, a]) => `<li><button type="button" class="os__icon" data-open="${id}"><img src="${base}${a.icon}" alt="" width="48" height="48"><span data-app="${id}"></span></button></li>`)
            .join('')}
          ${github ? `<li><a class="os__icon" href="${esc(github)}" target="_blank" rel="noopener noreferrer"><img src="${base}os/icons/github.png" alt="" width="48" height="48"><span data-app="github"></span></a></li>` : ''}
        </ul>
        <div class="os__windows"></div>
      </div>
      <footer class="os__taskbar">
        <button type="button" class="os__start" aria-expanded="false" aria-controls="os-start-menu">IsaacOS</button>
        <div class="os__menu" id="os-start-menu" hidden>
          <button type="button" data-exit><span data-t="os.standUpMenu"></span> <kbd>Esc</kbd></button>
        </div>
        <div class="os__tasks" role="toolbar"></div>
        <button type="button" class="os__standup" data-exit></button>
        <time class="os__clock"></time>
      </footer>`

    this.layer = root.querySelector('.os__windows')
    this.tasks = root.querySelector('.os__tasks')
    this.clock = root.querySelector('.os__clock')
    this.menu = root.querySelector('.os__menu')
    this.startBtn = root.querySelector('.os__start')
    this.clock.before(langButton('os__lang'))

    root.addEventListener('click', (e) => {
      const open = e.target.closest('[data-open]')?.dataset.open
      if (open) this.open(open)
      if (e.target.closest('[data-exit]')) {
        this.#toggleMenu(false)
        bus.emit('os:exit')
      }
      if (e.target.closest('.os__start')) this.#toggleMenu()
      else if (!e.target.closest('.os__menu')) this.#toggleMenu(false)
    })

    window.addEventListener('resize', () => this.#refit())

    this.#texts()
    onLang(() => {
      this.#texts()
      this.windows.forEach((_, id) => this.#refresh(id))
    })
  }

  #texts() {
    this.root.setAttribute('aria-label', t('os.aria'))
    this.root.querySelectorAll('[data-app]').forEach((s) => (s.textContent = title(s.dataset.app)))
    this.root.querySelectorAll('[data-t]').forEach((s) => (s.textContent = t(s.dataset.t)))
    const standup = this.root.querySelector('.os__standup')
    standup.textContent = t('os.standUp')
    standup.title = t('os.standUpTitle')
    this.tasks.setAttribute('aria-label', t('os.tasks'))
    if (!this.root.hidden) this.#tick()
  }

  #toggleMenu(force) {
    const open = force ?? this.menu.hidden
    this.menu.hidden = !open
    this.startBtn.setAttribute('aria-expanded', String(open))
  }

  show() {
    this.root.hidden = false
    this.root.inert = false
    this.#refit() // a tela pode ter girado enquanto ele estava no quarto
    this.#tick()
    this.clockTimer = setInterval(() => this.#tick(), 15000)
  }

  /** Primeira vez no desktop: abre o About_ME.txt sozinho. */
  boot() {
    if (this.booted) return
    this.booted = true
    this.open('about')
  }

  hide() {
    this.root.hidden = true
    this.root.inert = true
    clearInterval(this.clockTimer)
  }

  #tick() {
    this.clock.textContent = new Date().toLocaleTimeString(lang() === 'pt' ? 'pt-BR' : 'en-US', { hour: '2-digit', minute: '2-digit' })
  }

  open(id) {
    const app = APPS[id]
    if (!app) return
    if (this.windows.has(id)) return this.focus(id)

    const win = document.createElement('section')
    win.className = app.game ? 'win win--game' : `win win--${id}`
    win.setAttribute('role', 'dialog')
    this.#place(win, id, this.windows.size)
    win.innerHTML = `
      <header class="win__bar">
        <img src="${base}${app.icon}" alt="" width="16" height="16">
        <h2 class="win__title"></h2>
        <button type="button" class="win__btn win__max"><i aria-hidden="true"></i></button>
        <button type="button" class="win__btn win__close">✕</button>
      </header>
      <div class="win__body" tabindex="0"></div>
      ${EDGES.map((e) => `<span class="win__edge win__edge--${e}" data-edge="${e}"></span>`).join('')}`
    win.classList.toggle('is-max', this.maximized.has(id))
    this.layer.append(win)

    const task = document.createElement('button')
    task.type = 'button'
    task.className = 'os__task'
    task.addEventListener('click', () => this.focus(id))
    this.tasks.append(task)

    const entry = { win, task, body: win.querySelector('.win__body'), cleanup: null, n: this.windows.size }
    this.windows.set(id, entry)
    entry.body.innerHTML = app.render()
    entry.cleanup = app.mount?.(entry.body, { intro: true }) ?? null
    this.#label(id)
    win.addEventListener('pointerdown', () => this.focus(id))
    win.querySelector('.win__close').addEventListener('click', () => this.close(id))
    win.querySelector('.win__max').addEventListener('click', () => this.toggleMax(id))
    win.querySelector('.win__bar').addEventListener('dblclick', (e) => !e.target.closest('button') && this.toggleMax(id))
    this.#draggable(win)
    this.#resizable(win)
    this.focus(id)

    gsap.fromTo(
      win,
      { autoAlpha: 0, scale: 0.96, y: 10 },
      { autoAlpha: 1, scale: 1, y: 0, duration: dur(0.34), ease: motion.ease.out, clearProps: 'transform' },
    )
    entry.body.focus({ preventScroll: true })
  }

  /** Tamanho e posição iniciais: o tamanho do app, limitado à tela, em cascata. */
  #place(win, id, n) {
    const [w, h] = APPS[id].size
    const vw = this.root.clientWidth
    const vh = this.root.clientHeight - 44
    const width = Math.min(w, vw - 24)
    const height = Math.min(h, vh - 24)
    const left = Math.max(12, Math.min(vw - width - 12, (vw - width) / 2 + n * 28))
    const top = Math.max(12, Math.min(vh - height - 12, (vh - height) / 2 + n * 24))
    Object.assign(win.style, { width: `${width}px`, height: `${height}px`, left: `${left}px`, top: `${top}px` })
  }

  /**
   * A tela mudou de tamanho (ex.: celular girado): as janelas voltam a caber nela. As que a pessoa moveu
   * ou redimensionou guardam o tamanho escolhido, só limitado à tela.
   */
  #refit() {
    if (this.root.hidden) return
    const { clientWidth: vw, clientHeight: vh } = this.layer
    this.windows.forEach(({ win, n }, id) => {
      if (!win.dataset.custom) return this.#place(win, id, n)
      const width = Math.min(vw, parseFloat(win.style.width))
      const height = Math.min(vh, parseFloat(win.style.height))
      const left = Math.max(0, Math.min(vw - width, parseFloat(win.style.left)))
      const top = Math.max(0, Math.min(vh - height, parseFloat(win.style.top)))
      Object.assign(win.style, { width: `${width}px`, height: `${height}px`, left: `${left}px`, top: `${top}px` })
    })
  }

  #label(id) {
    const { win, task } = this.windows.get(id)
    win.setAttribute('aria-label', title(id))
    win.querySelector('.win__title').textContent = title(id)
    win.querySelector('.win__close').setAttribute('aria-label', t('os.close', { app: title(id) }))
    const max = win.querySelector('.win__max')
    max.title = t(this.maximized.has(id) ? 'os.restore' : 'os.max', { app: title(id) })
    max.setAttribute('aria-label', max.title)
    task.textContent = title(id)
  }

  /** Tela cheia ⇄ tamanho normal. Em tela cheia o texto também cresce (ver .is-max no CSS). */
  toggleMax(id) {
    const { win } = this.windows.get(id)
    const max = !this.maximized.has(id)
    this.maximized[max ? 'add' : 'delete'](id)
    if (!APPS[id].game && !motion.reduced) {
      win.classList.add('is-sizing')
      setTimeout(() => win.classList.remove('is-sizing'), 260)
    }
    win.classList.toggle('is-max', max)
    this.#label(id)
    this.focus(id)
  }

  /** Reescreve uma janela aberta no idioma atual, mantendo a posição da rolagem. */
  #refresh(id) {
    const app = APPS[id]
    const entry = this.windows.get(id)
    this.#label(id)
    if (app.game) return
    const scroll = entry.body.scrollTop
    entry.cleanup?.()
    entry.body.innerHTML = app.render()
    entry.cleanup = app.mount?.(entry.body, { intro: false }) ?? null
    entry.body.scrollTop = scroll
  }

  focus(id) {
    const entry = this.windows.get(id)
    if (!entry) return
    entry.win.style.zIndex = ++this.z
    this.windows.forEach((e, key) => {
      e.win.classList.toggle('is-active', key === id)
      e.task.classList.toggle('is-active', key === id)
    })
  }

  close(id) {
    const entry = this.windows.get(id)
    if (!entry) return
    this.windows.delete(id)
    entry.cleanup?.()
    entry.task.remove()
    gsap.to(entry.win, {
      autoAlpha: 0,
      scale: 0.97,
      y: 6,
      duration: dur(0.18),
      ease: motion.ease.in,
      onComplete: () => entry.win.remove(),
    })
  }

  #draggable(win) {
    const bar = win.querySelector('.win__bar')
    let start = null
    bar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || win.classList.contains('is-max')) return
      start = { x: e.clientX, y: e.clientY, left: win.offsetLeft, top: win.offsetTop }
      bar.setPointerCapture(e.pointerId)
    })
    bar.addEventListener('pointermove', (e) => {
      if (!start) return
      win.dataset.custom = '1'
      const maxX = this.layer.clientWidth - 80
      const maxY = this.layer.clientHeight - 32
      win.style.left = `${Math.min(maxX, Math.max(-win.offsetWidth + 80, start.left + e.clientX - start.x))}px`
      win.style.top = `${Math.min(maxY, Math.max(0, start.top + e.clientY - start.y))}px`
    })
    const end = () => (start = null)
    bar.addEventListener('pointerup', end)
    bar.addEventListener('pointercancel', end)
  }
  /** Redimensiona arrastando qualquer borda ou canto, sem sair da área do desktop. */
  #resizable(win) {
    win.querySelectorAll('.win__edge').forEach((handle) => {
      const edge = handle.dataset.edge
      let from = null
      handle.addEventListener('pointerdown', (e) => {
        from = { x: e.clientX, y: e.clientY, l: win.offsetLeft, t: win.offsetTop, r: win.offsetLeft + win.offsetWidth, b: win.offsetTop + win.offsetHeight }
        handle.setPointerCapture(e.pointerId)
      })
      handle.addEventListener('pointermove', (e) => {
        if (!from) return
        win.dataset.custom = '1'
        const dx = e.clientX - from.x
        const dy = e.clientY - from.y
        const [minW, minH] = MIN_SIZE
        let { l, t: top, r, b } = from
        if (edge.includes('w')) l = Math.min(r - minW, Math.max(0, l + dx))
        if (edge.includes('e')) r = Math.max(l + minW, Math.min(this.layer.clientWidth, r + dx))
        if (edge.includes('n')) top = Math.min(b - minH, Math.max(0, top + dy))
        if (edge.includes('s')) b = Math.max(top + minH, Math.min(this.layer.clientHeight, b + dy))
        Object.assign(win.style, { left: `${l}px`, top: `${top}px`, width: `${r - l}px`, height: `${b - top}px` })
      })
      const end = () => (from = null)
      handle.addEventListener('pointerup', end)
      handle.addEventListener('pointercancel', end)
    })
  }
}
