// Registro de objetos interativos. Cada item: { id, position (Vector3), radius, label, onTrigger }.
// Novos objetos (guitarras, estante, cama...) só precisam chamar add() — nada aqui muda.
const HOLD_SECONDS = 0.45

export class Interactions {
  constructor({ input, prompt }) {
    this.input = input
    this.prompt = prompt
    this.items = []
    this.active = null
    this.hold = 0
    this.latched = false
    this.enabled = false
    prompt.onActivate = () => this.active && this.#trigger(this.active)
  }

  add(item) {
    this.items.push(item)
    return item
  }

  setEnabled(on) {
    this.enabled = on
    if (!on) this.#setActive(null)
  }

  update(dt, playerPosition, camera) {
    if (!this.enabled) return
    let best = null
    let bestDist = Infinity
    for (const item of this.items) {
      const d = Math.hypot(item.position.x - playerPosition.x, item.position.z - playerPosition.z)
      if (d < item.radius && d < bestDist) {
        best = item
        bestDist = d
      }
    }
    this.#setActive(best)
    if (!this.active) return

    this.prompt.place(this.active.position, camera)
    if (this.input.interactHeld && !this.latched) {
      this.hold += dt
      if (this.hold >= HOLD_SECONDS) this.#trigger(this.active)
    } else {
      if (!this.input.interactHeld) this.latched = false
      this.hold = Math.max(0, this.hold - dt * 3)
    }
    this.prompt.setProgress(this.hold / HOLD_SECONDS)
  }

  #setActive(item) {
    if (item === this.active) return
    this.active = item
    this.hold = 0
    if (item) this.prompt.show(item.label)
    else this.prompt.hide()
  }

  #trigger(item) {
    this.hold = 0
    this.latched = true
    this.prompt.setProgress(0)
    this.#setActive(null)
    item.onTrigger()
  }
}
