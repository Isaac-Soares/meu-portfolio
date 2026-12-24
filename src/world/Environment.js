import * as THREE from 'three'

// O quarto já vem iluminado do Blender (bake). Estas luzes existem só para o personagem e outros
// objetos dinâmicos combinarem com a luz "pintada" nas texturas: LED no teto, monitor, spot quente.
export const LED_COLORS = [
  { id: 'purple', label: 'Roxo', hex: '#9a4dff' },
  { id: 'blue', label: 'Azul', hex: '#3c78ff' },
  { id: 'white', label: 'Branco', hex: '#eef0ff' },
]

export class Environment {
  back = new THREE.Vector3()
  side = new THREE.Vector3()

  constructor(scene) {
    scene.background = new THREE.Color('#05060a')

    this.hemi = new THREE.HemisphereLight('#7a6ad8', '#2a211c', 1.3)
    this.ledLight = new THREE.PointLight(LED_COLORS[0].hex, 5, 6, 1.5)
    this.ledLight.position.set(0, 2.5, 0)
    // Luz neutra que acompanha a câmera: o tom de pele e a roupa aparecem em qualquer enquadramento.
    this.key = new THREE.DirectionalLight('#ffe6cf', 2.5)
    // Contraluz na cor do LED: separa a roupa e o cabelo pretos do fundo escuro.
    this.rim = new THREE.DirectionalLight(LED_COLORS[0].hex, 3.2)
    this.fill = new THREE.DirectionalLight('#8fa4ff', 0.9) // luz fria da janela
    this.fill.position.set(-3, 3, -1)
    this.monitorLight = new THREE.PointLight('#7fb0ff', 0.9, 3, 2)
    this.lampLight = new THREE.PointLight('#ffb36b', 2, 2.5, 2)
    scene.add(this.hemi, this.ledLight, this.key, this.key.target, this.rim, this.rim.target, this.fill, this.monitorLight, this.lampLight)
  }

  /** Posiciona as luzes de acordo com os objetos do quarto. */
  placeFrom(room) {
    const screen = room.screens.main?.getCenter(new THREE.Vector3())
    if (screen) this.monitorLight.position.set(screen.x, screen.y, screen.z + 0.4)
    const frame = room.items.get('frame_avatar')?.center
    if (frame) this.lampLight.position.set(frame.x, frame.y + 0.3, frame.z + 0.3)
  }

  applyQuality() {}

  /** A cada quadro: luz principal um pouco acima e à esquerda da câmera; contraluz do lado oposto. */
  update(camera, focus) {
    const back = this.back.subVectors(camera.position, focus).setY(0).normalize()
    const side = this.side.set(back.z, 0, -back.x)
    this.key.target.position.copy(focus)
    this.key.position.copy(focus).addScaledVector(back, 2).addScaledVector(side, -1).setY(focus.y + 1)
    this.rim.target.position.copy(focus)
    this.rim.position.copy(focus).addScaledVector(back, -2).addScaledVector(side, 1.4).setY(focus.y + 1.6)
  }

  /** O brilho do monitor no personagem acompanha a tela (0 = apagada, 1 = ligada). */
  setMonitor(on) {
    this.monitorLight.intensity = 0.9 * on
  }

  setLedColor(hex) {
    this.ledLight.color.set(hex)
    this.rim.color.set(hex)
    this.hemi.color.set(hex).lerp(new THREE.Color('#8f95a8'), 0.7)
  }
}
