export class Sizes {
  constructor(bus) {
    this.update()
    window.addEventListener('resize', () => {
      this.update()
      bus.emit('resize', this)
    })
  }

  update() {
    this.width = window.innerWidth
    this.height = window.innerHeight
    this.dpr = window.devicePixelRatio || 1
    this.aspect = this.width / this.height
    this.portrait = this.height > this.width
  }
}
