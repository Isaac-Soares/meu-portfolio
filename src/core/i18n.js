import { STRINGS } from '../content/strings.js'

// Idioma do site (pt | en).
// 1ª visita: segue o idioma do navegador (pt-BR, pt-PT… → português; qualquer outro → inglês).
// Não usamos geolocalização/IP: o idioma do navegador diz melhor o que a pessoa lê, sem pedir permissão
// nem chamar serviço externo. A escolha manual (botão PT/EN) fica salva no navegador.
const KEY = 'isaacos.lang'
const LANGS = ['pt', 'en']
const listeners = new Set()

function detect() {
  try {
    const saved = localStorage.getItem(KEY)
    if (LANGS.includes(saved)) return saved
  } catch {
    /* modo privado sem storage */
  }
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language || 'en']
  return prefs.some((l) => /^pt\b/i.test(l)) ? 'pt' : 'en'
}

let current = detect()

export const lang = () => current

/** Texto da interface por chave (`t('hud.desktop')`). `{x}` no texto é trocado por vars.x. */
export function t(key, vars) {
  const s = STRINGS[current]?.[key] ?? STRINGS.pt[key] ?? key
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '') : s
}

/** Escolhe entre duas versões de um texto: `L('Cama', 'Bed')`. */
export const L = (pt, en) => (current === 'pt' ? pt : en)

export function setLang(next) {
  if (!LANGS.includes(next) || next === current) return
  current = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    /* sem storage: vale só nesta visita */
  }
  applyDocument()
  listeners.forEach((fn) => fn(next))
}

export const toggleLang = () => setLang(current === 'pt' ? 'en' : 'pt')

/** Avisa quando o idioma muda. Devolve a função para parar de ouvir. */
export function onLang(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function applyDocument() {
  document.documentElement.lang = t('meta.htmlLang')
  document.title = t('meta.title')
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'))
}
applyDocument()

/** Botão PT | EN (pode haver vários na página — todos ficam sincronizados). */
export function langButton(extraClass = '') {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = `lang ${extraClass}`.trim()
  btn.innerHTML = '<span data-l="pt">PT</span><span aria-hidden="true">/</span><span data-l="en">EN</span>'
  const sync = () => {
    btn.setAttribute('aria-label', t('lang.switch'))
    btn.title = t('lang.switch')
    btn.querySelectorAll('[data-l]').forEach((s) => s.classList.toggle('is-on', s.dataset.l === current))
  }
  sync()
  onLang(sync)
  btn.addEventListener('click', toggleLang)
  return btn
}
