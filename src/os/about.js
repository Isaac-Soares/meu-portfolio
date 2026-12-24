import gsap from 'gsap'
import { motion } from '../core/motion.js'
import { portfolioData as data } from '../content/data.js'
import { t, lang } from '../core/i18n.js'

// About_ME.txt — "perfil de sistema" do Isaac.
// Topo: foto que alterna entre a versão pixel e a real com uma linha de varredura (como no IsaacOS 2D,
// agora com transição), nome digitado em fonte pixel e ficha rápida. Depois: QUEM_SOU, STACK,
// CERTIFICADOS (linha do tempo) e CONTATO. Menu de seções fixo no topo e botão "Voltar ao início".
const base = import.meta.env.BASE_URL
const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const BRAND = {
  HTML5: '#e34c26',
  CSS3: '#2965f1',
  JavaScript: '#f0db4f',
  Python: '#3776ab',
  Java: '#f89820',
  Git: '#f1502f',
  GitHub: '#e6edf3',
  'VS Code': '#23a8f2',
  Netlify: '#32e6e2',
}
const SECTIONS = ['who', 'stack', 'certs', 'contact']
const hours = () => data.certifications.reduce((sum, c) => sum + (parseFloat(c.duration) || 0), 0)
const parseDate = (s) => {
  const [d, m, y] = s.split('/').map(Number)
  return new Date(y, m - 1, d)
}
const fmtDate = (s) =>
  lang() === 'pt' ? s : parseDate(s).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' })

const badges = (list) =>
  `<ul class="about__badges">${list.map((s) => `<li style="--c:${BRAND[s] ?? 'var(--green)'}">${esc(s)}</li>`).join('')}</ul>`

export function renderAbout() {
  const certs = [...data.certifications].sort((a, b) => parseDate(b.date) - parseDate(a.date))
  const email = data.contact.find((c) => c.href.startsWith('mailto:'))
  return `
  <div class="about">
    <nav class="about__nav" aria-label="${t('about.nav')}">
      ${SECTIONS.map((id, i) => `<button type="button" data-jump="${id}"><span>0${i + 1}</span>${t(`about.sec.${id}`)}</button>`).join('')}
    </nav>

    <header class="about__hero" data-sec="top">
      <figure class="about__photo is-2d">
        <img class="about__img about__img--real" src="${base}os/about/isaac-real.jpg" alt="${t('about.photoAltReal')}" width="450" height="600" decoding="async">
        <img class="about__img about__img--2d" src="${base}os/about/isaac-2d.jpg" alt="${t('about.photoAlt2d')}" width="450" height="600" decoding="async">
        <span class="about__scan" aria-hidden="true"></span>
        <figcaption>
          <button type="button" class="about__switch" aria-label="${t('about.photoSwitch')}">
            <span data-v="2d">${t('about.photo2d')}</span><span data-v="real">${t('about.photoReal')}</span>
          </button>
        </figcaption>
      </figure>

      <div class="about__intro">
        <p class="about__cmd">&gt; cat About_ME.txt</p>
        <p class="about__hello">${t('about.hello')}</p>
        <h3 class="about__name" data-text="${esc(data.name)}">${esc(data.name)}</h3>
        <p class="about__role">${esc(data.title)} <span class="about__status"><i aria-hidden="true"></i>online</span></p>
        <dl class="about__facts">
          <div><dt>${t('about.age')}</dt><dd>${t('about.ageValue', { age: data.age })}</dd></div>
          <div><dt>${t('about.loc')}</dt><dd>${esc(data.location)}</dd></div>
          <div><dt>${t('about.uni')}</dt><dd>${esc(data.university)}</dd></div>
        </dl>
        <div class="about__cta">
          ${email ? `<a class="about__btn about__btn--primary" href="${esc(email.href)}">${email.icon} ${esc(email.label)}</a>` : ''}
          <button type="button" class="about__btn" data-open="projects">${t('about.projects')} →</button>
        </div>
      </div>
    </header>

    <section class="about__sec" data-sec="who">
      <h4 class="about__h"><span>01</span> &gt; ${t('about.sec.who')}</h4>
      <p class="about__bio">${esc(data.bio)}</p>
    </section>

    <section class="about__sec" data-sec="stack">
      <h4 class="about__h"><span>02</span> &gt; ${t('about.sec.stack')}</h4>
      <p class="about__k">${t('about.languages')}</p>
      ${badges(data.skills.languages)}
      <p class="about__k">${t('about.tools')}</p>
      ${badges(data.skills.tools)}
      <p class="about__k">${t('about.soft')}</p>
      <ul class="about__soft">${data.skills.soft.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    </section>

    <section class="about__sec" data-sec="certs">
      <h4 class="about__h"><span>03</span> &gt; ${t('about.sec.certs')}</h4>
      <p class="about__k">${t('about.certsSummary', { n: certs.length, h: hours() })}</p>
      <ol class="about__timeline">
        ${certs
          .map(
            (c) => `
          <li>
            <time datetime="${parseDate(c.date).toISOString().slice(0, 10)}">${fmtDate(c.date)}</time>
            <a href="${esc(c.link)}" target="_blank" rel="noopener noreferrer" title="${t('about.certOpen')}">${esc(c.name)}</a>
            <span>${esc(c.issuer)} · ${esc(c.duration)}</span>
          </li>`,
          )
          .join('')}
      </ol>
    </section>

    <section class="about__sec" data-sec="contact">
      <h4 class="about__h"><span>04</span> &gt; ${t('about.sec.contact')}</h4>
      <p>${t('about.contactLead')}</p>
      <ul class="about__contacts">${data.contact
        .map(
          (c) =>
            `<li><a href="${esc(c.href)}" ${c.href.startsWith('mailto:') ? '' : 'target="_blank" rel="noopener noreferrer"'}><span aria-hidden="true">${c.icon}</span>${esc(c.label)}</a></li>`,
        )
        .join('')}</ul>
      <p class="about__cursor" aria-hidden="true">&gt; <span>_</span></p>
    </section>

    <button type="button" class="about__top" aria-label="${t('about.topAria')}">${t('about.top')}</button>
  </div>`
}

/** Liga os comportamentos da janela. Devolve a função de limpeza (chamada ao fechar/trocar idioma). */
export function mountAbout(body, { intro }) {
  const root = body.querySelector('.about')
  const reduced = motion.reduced
  const smooth = reduced ? 'auto' : 'smooth'
  const kills = []

  // ---- foto: pixel ⇄ real com varredura ----
  const photo = root.querySelector('.about__photo')
  const scan = root.querySelector('.about__scan')
  let showReal = false
  let auto = !reduced
  const flip = () => {
    showReal = !showReal
    photo.classList.toggle('is-real', showReal)
    photo.classList.toggle('is-2d', !showReal)
    if (!reduced) gsap.fromTo(scan, { yPercent: -100, autoAlpha: 1 }, { yPercent: 100, autoAlpha: 0.2, duration: 0.7, ease: 'power2.inOut' })
  }
  const timer = setInterval(() => auto && flip(), 4500)
  kills.push(() => clearInterval(timer))
  root.querySelector('.about__switch').addEventListener('click', () => {
    auto = false // a pessoa escolheu: para a troca automática
    flip()
  })

  // ---- nome digitado (só na primeira abertura) ----
  const name = root.querySelector('.about__name')
  if (intro && !reduced) {
    const full = name.dataset.text
    const p = { n: 0 }
    name.classList.add('is-typing')
    const tw = gsap.to(p, {
      n: full.length,
      duration: 0.06 * full.length,
      ease: 'none',
      delay: 0.35,
      onUpdate: () => (name.textContent = full.slice(0, Math.round(p.n))),
      onComplete: () => name.classList.remove('is-typing'),
    })
    name.textContent = ''
    kills.push(() => tw.kill())
  }

  // ---- seções aparecendo ao rolar + menu marcando a seção atual ----
  const secs = [...root.querySelectorAll('.about__sec')]
  const navBtns = [...root.querySelectorAll('[data-jump]')]
  if (intro && !reduced) secs.forEach((s) => s.classList.add('is-hidden'))
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) e.target.classList.remove('is-hidden')
    },
    { root: body, threshold: 0.12 },
  )
  secs.forEach((s) => io.observe(s))
  kills.push(() => io.disconnect())

  const top = root.querySelector('.about__top')
  const onScroll = () => {
    const y = body.scrollTop
    top.classList.toggle('is-on', y > 240)
    const navH = root.querySelector('.about__nav').offsetHeight
    let current = null
    for (const s of secs) if (s.offsetTop - navH - 40 <= y) current = s.dataset.sec
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) current = secs.at(-1).dataset.sec
    navBtns.forEach((b) => b.classList.toggle('is-on', b.dataset.jump === current))
  }
  body.addEventListener('scroll', onScroll, { passive: true })
  kills.push(() => body.removeEventListener('scroll', onScroll))
  onScroll()

  root.addEventListener('click', (e) => {
    const jump = e.target.closest('[data-jump]')?.dataset.jump
    if (jump) {
      const sec = root.querySelector(`[data-sec="${jump}"]`)
      sec.classList.remove('is-hidden')
      const navH = root.querySelector('.about__nav').offsetHeight
      body.scrollTo({ top: sec.offsetTop - navH - 8, behavior: smooth })
    }
    if (e.target.closest('.about__top')) {
      body.scrollTo({ top: 0, behavior: smooth })
      body.focus({ preventScroll: true })
    }
  })

  return () => kills.forEach((k) => k())
}
