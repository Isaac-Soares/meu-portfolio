// Barramento de eventos mínimo: desacopla mundo 3D, interface e desktop.
export class EventBus {
  #listeners = new Map()

  on(type, fn) {
    if (!this.#listeners.has(type)) this.#listeners.set(type, new Set())
    this.#listeners.get(type).add(fn)
    return () => this.off(type, fn)
  }

  off(type, fn) {
    this.#listeners.get(type)?.delete(fn)
  }

  emit(type, payload) {
    this.#listeners.get(type)?.forEach((fn) => fn(payload))
  }
}
