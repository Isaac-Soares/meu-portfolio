import gsap from 'gsap'
// Tokens de movimento compartilhados (GSAP) + respeito a prefers-reduced-motion.
const query = window.matchMedia('(prefers-reduced-motion: reduce)')

export const motion = {
  get reduced() {
    return query.matches
  },
  onChange(fn) {
    query.addEventListener('change', () => fn(query.matches))
  },
  dur: { micro: 0.16, fast: 0.24, base: 0.36, slow: 0.7, cinematic: 1.7 },
  ease: {
    out: 'power3.out',
    in: 'power2.in',
    inOut: 'power2.inOut',
    expo: 'expo.out',
    expoInOut: 'expo.inOut',
    camera: 'power3.inOut',
  },
}

/** Duração ajustada: com movimento reduzido, nada passa de um fade curto. */
export const dur = (seconds) => (motion.reduced ? Math.min(seconds, 0.18) : seconds)

/** Amortecimento exponencial independente de FPS. */
export const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt))

/**
 * Roteiro de animação que pode ser pulado: `to()` devolve uma Promise por passo; `finish()` leva o
 * passo atual ao fim e faz os próximos serem instantâneos; `stop()` cancela o atual e ignora os
 * próximos. Os dois valem até o próximo `reset()`.
 */
export class Script {
  constructor() {
    this.fast = false
    this.halted = false
    this.active = new Set()
  }

  reset({ fast = false } = {}) {
    this.stop()
    this.halted = false
    this.fast = fast
  }

  to(target, vars) {
    if (this.halted) return Promise.resolve()
    if (this.fast) {
      const { duration, delay, ease, ...end } = vars
      gsap.set(target, end)
      vars.onUpdate?.()
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      const end = () => {
        this.active.delete(tween)
        resolve()
      }
      const tween = gsap.to(target, { ...vars, duration: dur(vars.duration), onComplete: end, onInterrupt: end })
      this.active.add(tween)
    })
  }

  finish() {
    this.fast = true
    for (const t of [...this.active]) t.progress(1)
  }

  stop() {
    this.halted = true
    for (const t of [...this.active]) t.kill()
    this.active.clear()
  }
}
