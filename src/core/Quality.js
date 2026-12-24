// Perfis de qualidade. "antialias" só vale no carregamento (o WebGL não troca isso em tempo real).
// `baked` = sufixo das texturas de luz (4096 px na Alta, 2048 px nas demais).
export const PRESETS = {
  low: { id: 'low', label: 'Baixa', dprCap: 1, shadows: false, shadowSize: 512, antialias: false, baked: '_2k' },
  medium: { id: 'medium', label: 'Média', dprCap: 1.5, shadows: false, shadowSize: 1024, antialias: true, baked: '_2k' },
  high: { id: 'high', label: 'Alta', dprCap: 2, shadows: false, shadowSize: 2048, antialias: true, baked: '' },
}

export const ORDER = ['low', 'medium', 'high']
const KEY = 'isaacos3d.quality'

export function detectQuality() {
  const saved = localStorage.getItem(KEY)
  if (saved && PRESETS[saved]) return saved
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency || 4
  if (coarse) return cores >= 8 ? 'medium' : 'low'
  return 'high'
}

export function saveQuality(id) {
  localStorage.setItem(KEY, id)
}

export const isTouch = () => window.matchMedia('(pointer: coarse)').matches
