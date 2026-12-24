import * as THREE from 'three'

// Coreografia da cadeira (giratória, com rodinhas), sempre com o personagem do lado de fora dela:
//   entrar: atrás dela → segura o encosto → puxa andando de costas → dá a volta enquanto ela gira →
//           senta de costas no assento → gira para a mesa e desliza até o teclado.
//   sair:   desliza para trás girando → levanta para o lado → empurra a cadeira de volta.
// Medidas em metros, no espaço da cadeira: ela olha para -Z; o encosto fica em +Z.
const HOLD = 0.74 // distância do personagem ao centro da cadeira enquanto a segura por trás
const SIDE = 0.58 // … e quando está de pé ao lado, pronto para sentar
const FORWARD = 0.3 // quanto os pés ficam à frente do centro do assento
const OUT_Z = -0.28 // cadeira afastada da mesa (há espaço para girar)
const DESK_Z = -0.95 // cadeira com alguém sentado, na mesa
const TURN = Math.PI / 2 // assento virado para o lado livre do quarto (esquerda)

export class ChairSequence {
  constructor({ room, player }) {
    this.room = room
    this.player = player
    this.chair = room.chair
    this.home = room.chairHome
    this.behind = new THREE.Vector3(this.home.x, 0, this.home.z + HOLD)
    this.chair.traverse((o) => o.isMesh && (this.material = o.material))
  }

  get occupied() {
    return this.player.mode === 'seated' && this.onChair
  }

  // onde ficam os punhos (side: +1 mão esquerda do personagem, -1 direita)
  #onChairPoint = (x, y, z) => (side, out) => this.chair.localToWorld(out.set(x * side, y, z))
  // Por trás, ele olha para o mesmo lado que a cadeira: a mão esquerda dele fica em -X dela.
  #backrest = this.#onChairPoint(-0.18, 0.88, 0.42)
  #armrests = this.#onChairPoint(-0.29, 0.75, -0.08)
  #keyboard = (side, out) => out.set(this.home.x - 0.11 * side, 0.815, -1.25)

  /** Onde o corpo fica quando sentado, para a posição/giro atual da cadeira. */
  #seat() {
    const t = this.chair.rotation.y
    const { x, z } = this.chair.position
    return { x: x - Math.sin(t) * FORWARD, z: z - Math.cos(t) * FORWARD, yaw: Math.PI + t, lift: 0 }
  }

  #moveChair(vars, onUpdate) {
    const { chair } = this
    const s = { x: chair.position.x, z: chair.position.z, turn: chair.rotation.y }
    return this.player.script.to(s, {
      ...vars,
      onUpdate: () => {
        chair.position.set(s.x, 0, s.z)
        chair.rotation.y = s.turn
        onUpdate?.(s)
      },
    })
  }

  // ---------- entrar ----------
  /** Já atrás da cadeira: segura o encosto e puxa, andando de costas. */
  async pull() {
    const { player, chair } = this
    player.mode = 'busy'
    await player.turnTo(Math.PI, 0.3)
    await player.reach(this.#backrest, 0.35)
    player.play('Walking', 0.15).setEffectiveTimeScale(-0.75)
    await this.#moveChair({ z: OUT_Z, duration: 0.95, ease: 'sine.inOut' }, (s) => player.place(chair.position.x, s.z + HOLD, player.yaw))
    player.play('Idle', 0.2)
  }

  /** Dá a volta até a frente do assento enquanto a cadeira gira para recebê-lo. */
  async around() {
    const { player, chair } = this
    player.reach(null, 0.3)
    player.play('Walking', 0.15).setEffectiveTimeScale(0.95)
    const { x, z } = chair.position
    const walk = { a: 0 }
    await Promise.all([
      this.#moveChair({ turn: TURN, duration: 1.05, ease: 'sine.inOut' }),
      player.script.to(walk, {
        a: 1,
        duration: 1.05,
        ease: 'sine.inOut',
        onUpdate: () => {
          const ang = (walk.a * Math.PI) / 2
          const r = HOLD + (SIDE - HOLD) * walk.a
          // vira para a direção da caminhada logo no começo do arco
          const heading = Math.PI * 1.5 - ang
          const yaw = Math.PI + (heading - Math.PI) * Math.min(1, walk.a * 5)
          player.place(x - Math.sin(ang) * r, z + Math.cos(ang) * r, yaw)
        },
      }),
    ])
    player.play('Idle', 0.15)
    await player.turnTo(Math.PI + TURN, 0.3) // de costas para o assento
  }

  async sit() {
    this.onChair = true
    this.sitting = true
    this.player.reach(this.#armrests, 0.7)
    await this.player.sitAt(this.#seat())
    this.sitting = false
  }

  /** Gira para a mesa e desliza até o teclado, com o personagem junto. */
  async rollIn() {
    await this.#moveChair({ turn: 0, z: DESK_Z, duration: 1.15, ease: 'power2.inOut' }, () => this.#carry())
    await this.player.reach(null, 0.12)
    await this.player.reach(this.#keyboard, 0.25)
  }

  /** Cena pulada / "Ir para o desktop": já sentado à mesa. */
  seatNow() {
    const { player, chair } = this
    player.cancelWalk()
    player.script.reset({ fast: true })
    chair.rotation.y = 0
    chair.position.set(this.home.x, 0, DESK_Z)
    player.place(this.home.x - SIDE, OUT_Z)
    this.onChair = true
    player.sitAt(this.#seat())
    player.reach(this.#keyboard)
    player.script.reset()
  }

  #carry() {
    const s = this.#seat()
    this.player.place(s.x, s.z, s.yaw)
  }

  // ---------- sair ----------
  async leave() {
    const { player } = this
    player.script.reset()
    player.reach(this.#armrests, 0.3)
    await this.#moveChair({ turn: TURN, z: OUT_Z, duration: 1, ease: 'power2.inOut' }, () => this.#carry())
    await player.standUp({ x: this.home.x - SIDE, z: OUT_Z })
    this.setOpacity(1)
    this.onChair = false
    player.mode = 'busy'
    await player.turnTo(TURN, 0.3) // de frente para a cadeira
    await player.reach(this.#armrestNear, 0.25)
    const push = this.tuckIn()
    await player.reach(null, 0.45)
    await push
    player.release()
  }

  // Com a cadeira virada para ele, segura os dois braços dela para dar o empurrão.
  #armrestNear = this.#onChairPoint(0.28, 0.78, -0.26)

  /** Cadeira volta para a mesa. */
  tuckIn() {
    return this.#moveChair({ x: this.home.x, z: this.home.z, turn: 0, duration: 0.8, ease: 'power2.out' })
  }

  /** Cena cancelada no meio (Esc), com o personagem ainda de pé. */
  async cancel() {
    const { player } = this
    player.script.reset()
    player.mode = 'busy'
    player.play('Idle', 0.2)
    player.reach(null, 0.25)
    await this.tuckIn()
    player.release()
  }

  /** Some com cadeira e personagem quando a câmera passa por eles, a caminho do monitor. */
  setOpacity(a) {
    this.player.setOpacity(a)
    this.chair.visible = a > 0.01
    this.material.opacity = a
    this.material.transparent = a < 1
  }
}
