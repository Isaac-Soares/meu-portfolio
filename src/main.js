import gsap from 'gsap'
import './styles/main.css'
import './styles/os.css'
import { Experience } from './world/Experience.js'

// GSAP é o único relógio: o ticker dirige o quadro 3D e todas as animações de interface.
const experience = new Experience({
  canvas: document.getElementById('world'),
  uiRoot: document.getElementById('ui'),
  osRoot: document.getElementById('os-root'),
})

gsap.ticker.lagSmoothing(500, 33)
gsap.ticker.add((_time, deltaMs) => experience.update(deltaMs / 1000))
experience.start()

if (import.meta.env.DEV) window.experience = experience
