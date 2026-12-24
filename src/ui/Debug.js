import { PRESETS, ORDER } from '../core/Quality.js'
import { PLAYER } from '../world/Player.js'

// Painel de desempenho: abre com #debug na URL ou com a tecla ` (crase).
export class Debug {
  constructor(root, bus) {
    this.bus = bus
    this.el = document.createElement('aside')
    this.el.className = 'debug'
    this.el.innerHTML = `
      <pre class="debug__stats">…</pre>
      <label>Qualidade <select data-q>${ORDER.map((id) => `<option value="${id}">${PRESETS[id].label}</option>`).join('')}</select></label>
      <label>Anim. andar (m/s) <input data-p="walkAnimSpeed" type="number" step="0.05"></label>
      <label>Anim. correr (m/s) <input data-p="runAnimSpeed" type="number" step="0.05"></label>`
    root.append(this.el)
    this.stats = this.el.querySelector('.debug__stats')
    this.el.querySelector('[data-q]').addEventListener('change', (e) => bus.emit('quality:set', e.target.value))
    this.el.querySelectorAll('[data-p]').forEach((input) => {
      input.value = PLAYER[input.dataset.p]
      input.addEventListener('input', () => (PLAYER[input.dataset.p] = Number(input.value)))
    })
    this.visible = location.hash.includes('debug')
    this.el.hidden = !this.visible
    bus.on('debug:toggle', () => {
      this.visible = !this.visible
      this.el.hidden = !this.visible
    })
    this.frames = 0
    this.elapsed = 0
    this.worst = 0
  }

  setQuality(id) {
    this.el.querySelector('[data-q]').value = id
  }

  /** Chamar logo após o render (renderer.info zera a cada quadro). */
  update(dt, renderer, exp) {
    this.frames++
    this.elapsed += dt
    this.worst = Math.max(this.worst, dt)
    if (!this.visible || this.elapsed < 0.5) return
    const info = renderer.info
    const fps = this.frames / this.elapsed
    this.stats.textContent = [
      `FPS        ${fps.toFixed(0).padStart(4)}   (pior ${(this.worst * 1000).toFixed(1)} ms)`,
      `Triângulos ${String(info.render.triangles).padStart(7)}`,
      `Draw calls ${String(info.render.calls).padStart(7)}`,
      `Geometrias ${String(info.memory.geometries).padStart(7)}  Texturas ${info.memory.textures}`,
      `DPR        ${renderer.getPixelRatio().toFixed(2)}`,
      `Personagem ${exp.player.mode} · ${exp.player.speed.toFixed(2)} m/s`,
    ].join('\n')
    this.frames = 0
    this.elapsed = 0
    this.worst = 0
  }
}
