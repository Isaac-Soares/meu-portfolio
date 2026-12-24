import * as THREE from 'three'
import gsap from 'gsap'
import { dur } from '../core/motion.js'

const base = import.meta.env.BASE_URL

// Telas "ao vivo" (não baked): o monitor principal mostra o wallpaper do IsaacOS e o da esquerda
// rola um código de verdade (o próprio código do quarto), desenhado num canvas.
const CODE = `// IsaacOS 3D — o quarto é um site
import { Room } from './world/Room.js'
const room = new Room(gltf, scene)
room.setBakedTextures(await baked('purple'))

player.walkTo(anchor).then(() => {
  camera.flyTo(shotFor(item))
  card.show(story)
})

function sitAtPC() {
  chair.pull()
  player.sit()
  monitor.zoom()
  return IsaacOS.boot()
}

while (alive) {
  learn(); build(); ship()
  coffee++
}`.split('\n')

const COLORS = { kw: '#c792ea', str: '#c3e88d', fn: '#82aaff', cm: '#5c6773', tx: '#d6deeb' }

// Tela que liga e desliga como tubo: ao apagar, a imagem achata até virar uma linha verde e some.
function crtMaterial(params) {
  const material = new THREE.MeshBasicMaterial({ toneMapped: false, ...params })
  const on = { value: 1 } // 1 = ligada, 0 = apagada
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uOn = on
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uOn;').replace(
      '#include <map_fragment>',
      `
      float tall = smoothstep(0.35, 1.0, uOn);
      float wide = smoothstep(0.0, 0.35, uOn);
      vec2 size = max(vec2(wide, tall), vec2(0.001, 0.012));
      vec2 p = (vMapUv - 0.5) / size;
      float inside = step(abs(p.x), 0.5) * step(abs(p.y), 0.5) * step(0.001, uOn);
      vec3 image = diffuseColor.rgb * texture2D(map, p + 0.5).rgb;
      diffuseColor.rgb = mix(vec3(0.003, 0.004, 0.005), mix(vec3(0.45, 1.0, 0.3), image, tall), inside);
      `,
    )
  }
  return { material, on }
}

export class Screens {
  constructor(room, texLoader) {
    this.room = room
    this.main = { value: 1 }
    this.left = { value: 1 }
    const main = room.screenMeshes.main
    if (main) {
      const tex = texLoader.load(`${base}os/wallpaper.jpg`)
      tex.flipY = false
      tex.colorSpace = THREE.SRGBColorSpace
      const crt = crtMaterial({ map: tex, color: new THREE.Color(0.85, 0.85, 0.9) })
      main.material = crt.material
      this.main = crt.on
    }
    const left = room.screenMeshes.left
    if (left) {
      this.canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 288 })
      this.ctx = this.canvas.getContext('2d')
      this.codeTex = new THREE.CanvasTexture(this.canvas)
      this.codeTex.flipY = false
      this.codeTex.colorSpace = THREE.SRGBColorSpace
      const crt = crtMaterial({ map: this.codeTex })
      left.material = crt.material
      this.left = crt.on
      this.scroll = 0
      this.draw()
    }
  }

  setLedColor() {}

  /** Liga ou desliga os monitores (só o da esquerda com `only: 'left'`). */
  power(on, { instant = false, only } = {}) {
    const targets = only ? [this[only]] : [this.main, this.left]
    gsap.to(targets, { value: on ? 1 : 0, duration: instant ? 0 : dur(0.45), ease: on ? 'power2.out' : 'power2.in', overwrite: true })
  }

  #tokenColor(word) {
    if (/^\/\//.test(word)) return COLORS.cm
    if (/^(import|from|const|await|function|return|while|new)$/.test(word)) return COLORS.kw
    if (/^['"`]/.test(word)) return COLORS.str
    if (/\($/.test(word) || /^\w+\(/.test(word)) return COLORS.fn
    return COLORS.tx
  }

  draw() {
    const { ctx, canvas } = this
    ctx.fillStyle = '#0b1018'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#141b26'
    ctx.fillRect(0, 0, canvas.width, 22)
    ctx.font = '13px monospace'
    ctx.fillStyle = '#8b97a8'
    ctx.fillText('room.js — IsaacOS', 12, 15)
    const lineH = 17
    const first = Math.floor(this.scroll)
    for (let i = 0; i < 16; i++) {
      const n = (first + i) % CODE.length
      const y = 42 + i * lineH - (this.scroll % 1) * lineH
      ctx.fillStyle = '#3b4656'
      ctx.fillText(String(n + 1).padStart(2, ' '), 10, y)
      let x = 40
      const line = CODE[n]
      const comment = line.trim().startsWith('//')
      for (const word of line.split(/(\s+)/)) {
        ctx.fillStyle = comment ? COLORS.cm : this.#tokenColor(word)
        ctx.fillText(word, x, y)
        x += ctx.measureText(word).width
      }
    }
    this.codeTex.needsUpdate = true
  }

  update(dt) {
    if (!this.canvas) return
    this.acc = (this.acc ?? 0) + dt
    if (this.acc < 1 / 12) return // 12 fps bastam para um texto rolando
    this.scroll += this.acc * 0.6
    this.acc = 0
    this.draw()
  }
}
