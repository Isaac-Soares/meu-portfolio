import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { EventBus } from '../core/EventBus.js'
import { Sizes } from '../core/Sizes.js'
import { Input } from '../core/Input.js'
import { PRESETS, ORDER, detectQuality, saveQuality } from '../core/Quality.js'
import { Renderer } from './Renderer.js'
import { Environment, LED_COLORS } from './Environment.js'
import { CameraRig } from './CameraRig.js'
import { Physics } from './Physics.js'
import { Room } from './Room.js'
import { Player } from './Player.js'
import { NavGrid } from './NavGrid.js'
import { Interactables } from './Interactables.js'
import { RoomActions } from './RoomActions.js'
import { Screens } from './Screens.js'
import { Loader } from '../ui/Loader.js'
import { Hud } from '../ui/Hud.js'
import { InfoCard } from '../ui/InfoCard.js'
import { Debug } from '../ui/Debug.js'
import { OS } from '../os/OS.js'
import { RoomToOS } from '../transitions/RoomToOS.js'

const base = import.meta.env.BASE_URL
const BAKE_GROUPS = ['room', 'props', 'chair']

// Orquestrador: cria os módulos, carrega os assets e roda o quadro (chamado pelo gsap.ticker).
export class Experience {
  constructor({ canvas, uiRoot, osRoot }) {
    this.canvas = canvas
    this.uiRoot = uiRoot
    this.bus = new EventBus()
    this.sizes = new Sizes(this.bus)
    this.input = new Input(this.bus, canvas)
    this.qualityId = detectQuality()
    this.renderer = new Renderer(canvas, this.sizes, PRESETS[this.qualityId])
    this.scene = new THREE.Scene()
    this.env = new Environment(this.scene)
    this.cameraRig = new CameraRig(this.sizes)
    this.os = new OS(osRoot, this.bus)
    this.texLoader = new THREE.TextureLoader()
    this.bakedCache = new Map()
    this.ready = false
    this.paused = false
    this.ledIndex = 0

    this.bus.on('resize', () => {
      this.renderer.resize()
      this.cameraRig.resize()
      if (this.paused) this.render()
    })
    this.bus.on('quality:cycle', () => this.setQuality(ORDER[(ORDER.indexOf(this.qualityId) + 1) % ORDER.length]))
    this.bus.on('quality:set', (id) => this.setQuality(id))
    this.bus.on('led:cycle', () => this.setLed((this.ledIndex + 1) % LED_COLORS.length))
  }

  /** Texturas de luz de uma cor de LED (carregadas sob demanda e guardadas em cache). */
  #baked(variant) {
    const suffix = PRESETS[this.qualityId].baked
    const key = variant + suffix
    if (!this.bakedCache.has(key)) {
      const maxAniso = this.renderer.instance.capabilities.getMaxAnisotropy()
      const load = (g) =>
        this.texLoader.loadAsync(`${base}textures/room/${g}_${variant}${suffix}.webp`).then((t) => {
          t.flipY = false // UVs do glTF
          t.colorSpace = THREE.SRGBColorSpace
          t.anisotropy = Math.min(8, maxAniso)
          return [g, t]
        })
      this.bakedCache.set(key, Promise.all(BAKE_GROUPS.map(load)).then(Object.fromEntries))
    }
    return this.bakedCache.get(key)
  }

  async start() {
    const loader = new Loader(this.uiRoot)
    try {
      const manager = new THREE.LoadingManager()
      manager.onProgress = (_url, loaded, total) => loader.setProgress((loaded / total) * 0.85)
      this.texLoader.manager = manager
      const gltf = new GLTFLoader(manager)
      const [physics, roomGltf, avatarGltf, baked] = await Promise.all([
        Physics.create(),
        gltf.loadAsync(`${base}models/room.glb`),
        gltf.loadAsync(`${base}models/isaac.glb`),
        this.#baked(LED_COLORS[0].id),
      ])
      this.texLoader.manager = THREE.DefaultLoadingManager
      this.physics = physics
      this.room = new Room(roomGltf, this.scene)
      this.room.setBakedTextures(baked)
      physics.addStaticBoxes(this.room.colliders)
      loader.setProgress(0.92)

      this.screens = new Screens(this.room, this.texLoader)
      this.env.placeFrom(this.room)
      this.player = new Player({ gltf: avatarGltf, scene: this.scene, physics, spawn: this.room.markers.SPAWN })
      this.player.nav = new NavGrid(this.room)
      this.player.faceTowards(this.room.markers.CAM_home, true)
      this.cameraRig.setHome(this.room.markers.CAM_home, this.room.markers.CAM_home_target)
      this.card = new InfoCard(this.uiRoot, this.bus)
      this.actions = new RoomActions(this)
      this.interactables = new Interactables({ exp: this })
      this.hud = new Hud(this.uiRoot, this.bus)
      this.debug = new Debug(this.uiRoot, this.bus)
      this.transition = new RoomToOS(this)
      this.setLed(0)
      this.setQuality(this.qualityId)

      this.cameraRig.snapHome()
      this.renderer.instance.compile(this.scene, this.cameraRig.camera)
      this.ready = true
      loader.setProgress(1)
    } catch (error) {
      console.error(error)
      loader.fail(error)
      return
    }

    const choice = await loader.ready()
    loader.hide()
    if (choice === 'desktop') this.bus.emit('os:enter', { instant: true })
    else this.setRoomControls(true)
  }

  /** Liga/desliga o controle do quarto (cliques nos objetos, WASD, HUD). */
  setRoomControls(on) {
    this.input.enabled = on
    if (!on) this.input.reset()
    this.interactables.setEnabled(on)
    if (on) this.hud.show()
    else this.hud.hide()
  }

  setWorldPaused(paused) {
    this.paused = paused
  }

  setQuality(id) {
    if (!PRESETS[id]) return
    const changedSize = PRESETS[id].baked !== PRESETS[this.qualityId].baked
    this.qualityId = id
    saveQuality(id)
    const preset = PRESETS[id]
    this.renderer.applyQuality(preset)
    if (changedSize) this.#applyLed()
    this.hud?.setQuality(id)
    this.debug?.setQuality(id)
  }

  setLed(index) {
    this.ledIndex = index
    const { hex, id } = LED_COLORS[index]
    this.env.setLedColor(hex)
    this.screens?.setLedColor(hex)
    this.hud?.setLed(id)
    this.#applyLed()
  }

  #applyLed() {
    if (!this.room) return
    const index = this.ledIndex
    this.#baked(LED_COLORS[index].id).then((tex) => {
      if (index !== this.ledIndex) return // a pessoa já trocou de novo
      this.room.setBakedTextures(tex)
      if (this.paused) this.render()
    })
  }

  update(dt) {
    if (!this.ready || this.paused) return
    dt = Math.min(dt, 0.1)
    this.input.update()
    // Subpassos de no máximo 1/30 s: com quedas de FPS o personagem mantém a velocidade real.
    const steps = Math.ceil(dt / (1 / 30))
    for (let i = 0; i < steps; i++) this.player.update(dt / steps, this.input, this.cameraRig.yaw)
    this.cameraRig.update(dt, this.input, this.player.position)
    this.room.update(dt, this.cameraRig.camera.position)
    this.transition.update()
    this.env.update(this.cameraRig.camera, this.player.focus)
    this.screens.update(dt)
    this.env.setMonitor(this.screens.main.value)
    this.interactables.update()
    this.render()
    this.debug.update(dt, this.renderer.instance, this)
  }

  render() {
    this.renderer.render(this.scene, this.cameraRig.camera)
  }
}
