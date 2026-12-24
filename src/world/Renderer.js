import * as THREE from 'three'

export class Renderer {
  constructor(canvas, sizes, preset) {
    this.sizes = sizes
    this.instance = new THREE.WebGLRenderer({
      canvas,
      antialias: preset.antialias,
      powerPreference: 'high-performance',
    })
    this.instance.toneMapping = THREE.ACESFilmicToneMapping
    this.instance.toneMappingExposure = 1.05
    this.instance.shadowMap.type = THREE.PCFShadowMap // PCFSoft foi removido no r18x
    this.instance.setClearColor('#06080c')
    this.applyQuality(preset)
  }

  applyQuality(preset) {
    this.preset = preset
    this.instance.shadowMap.enabled = preset.shadows
    this.instance.shadowMap.needsUpdate = true
    this.resize()
  }

  resize() {
    this.instance.setPixelRatio(Math.min(this.sizes.dpr, this.preset.dprCap))
    this.instance.setSize(this.sizes.width, this.sizes.height)
  }

  render(scene, camera) {
    this.instance.render(scene, camera)
  }
}
