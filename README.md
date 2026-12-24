<div align="center">

<img src="https://readme-typing-svg.demolab.com?font=VT323&size=36&pause=1200&color=4AF626&center=true&vCenter=true&width=600&lines=IsaacOS+3D;My+portfolio+is+a+room;Click+around+and+explore" alt="IsaacOS 3D" />

**A portfolio you can walk around in.** An explorable 3D bedroom where my character walks to the objects, sits at the desk and boots up a retro OS.

[![Live](https://img.shields.io/badge/▶_Open_IsaacOS_3D-4AF626?style=for-the-badge&logoColor=black)](https://isaacos.netlify.app)
[![2D version](https://img.shields.io/badge/Original_2D_version-1a1a1a?style=for-the-badge)](https://isaac-soares.github.io/meu-portfolio/legacy/)
[![Profile](https://img.shields.io/badge/About_me-000000?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Isaac-Soares)

<a href="https://isaacos.netlify.app"><img src="docs/quarto.jpg" alt="Isaac's 3D bedroom, with his character standing next to the desk" width="900" /></a>

</div>

---

## `> FEATURES`

- **Click anything.** The character finds a path around the furniture, the camera flies in and a card tells the story behind the object.
- **Sit at the computer.** He pulls the chair, sits, rolls to the desk, and the PC boots in green phosphor until the desktop opens.
- **IsaacOS desktop.** Windows you can drag, resize and maximize: `About_ME.txt`, Projects and Minecraft.
- **Portuguese and English**, detected from the browser and switchable at any time.
- **Works on phones**, with tap, drag and pinch, in portrait and landscape.

| The character | The desktop |
|---|---|
| ![Character sitting on the bed](docs/avatar.jpg) | ![IsaacOS desktop with About_ME.txt open](docs/desktop.jpg) |

## `> STACK`

![Three.js](https://img.shields.io/badge/Three.js-000000?style=flat-square&logo=threedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![GSAP](https://img.shields.io/badge/GSAP-0AE448?style=flat-square&logo=gsap&logoColor=black)
![Rapier](https://img.shields.io/badge/Rapier_Physics-B7410E?style=flat-square)
![Blender](https://img.shields.io/badge/Blender-E87D0D?style=flat-square&logo=blender&logoColor=white)
![Netlify](https://img.shields.io/badge/Netlify-00AD9F?style=flat-square&logo=netlify&logoColor=white)

The room lighting is baked in Blender (Cycles) into textures, so the scene looks lit without paying for real-time lights.

## `> RUN_LOCALLY`

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

**Controls:** click or tap an object, or the floor, to walk there · drag to look around · scroll or pinch to zoom · `WASD` + `Shift` to walk and run · `L` changes the LED · `Esc` goes back.

<details>
<summary><b>Technical notes (Portuguese)</b></summary>

`npm run room:bake` refaz o quarto e a luz no Blender; `npm run avatar` gera o personagem. `#debug` na URL abre o painel de desempenho.

### Estrutura

```
src/
  core/         EventBus, Input (tap/arraste/pinça/WASD), Sizes, Quality, motion
  world/        Experience (orquestrador), Renderer, Environment, CameraRig (diorama + voos),
                Physics (Rapier), Room (texturas baked), Player, NavGrid (A*), Interactables
                (hover/clique), RoomActions (andar → enquadrar → painel), Screens (telas ao vivo)
  ui/           Loader (boot), Hud, InfoCard, Debug
  transitions/  RoomToOS (quarto ⇄ desktop)
  os/           OS (desktop em DOM, sem dependência do 3D)
  content/      data.js (fonte única) · room.js (o que cada objeto conta)
tools/blender/  build_room.py + run-room.mjs (quarto atual) · build_avatar.py +
                run-avatar.mjs (avatar) · build_blockout.py (blockout da Etapa 2)
art/            isaac_room.blend (cena editável gerada pelo bake) · isaac_avatar.blend (avatar editável)
public/models/  room.glb · isaac.glb (avatar) · RobotExpressive.glb (robô antigo, sem uso)
public/textures/room/  <grupo>_<cor>.webp (4096 px) e _2k.webp (celular)
```

### Pipeline do quarto (Blender → web)

1. `build_room.py` modela o quarto da ilustração original em escala real (1 unidade = 1 m), com materiais procedurais.
2. No bake, cada grupo (`room`, `props`, `chair`) recebe uma UV de lightmap e a luz é calculada no Cycles (GPU), uma vez para cada cor de LED (roxo, azul e branco).
3. O GLB sai sem imagens. O three.js aplica as texturas baked em `MeshBasicMaterial`, sem nenhuma luz em tempo real no quarto. Trocar a cor do LED é só trocar a textura.

Convenção de nomes:

| Nome / propriedade | Uso |
| --- | --- |
| `WALL_<lado>`, `WALL_top` | paredes e teto: são recortados quando ficam entre a câmera e o quarto |
| `FLOOR` | piso (limites da navegação) |
| `COLX_*` | colisores invisíveis (física e navegação) |
| `SCREEN_*` | telas ao vivo; o retângulo da principal é usado na transição para o desktop |
| `chair_*` | cadeira, que desliza ao sentar |
| `interact` | id do objeto clicável (os textos ficam em `src/content/room.js`) |
| `wall` | parede a que o objeto está preso (some junto com ela) |
| Empties `SPAWN`, `SEAT_chair`, `POI_computer`, `CAM_*`, `ANCHOR_<id>` | marcadores (`ANCHOR_` = onde o personagem para diante do objeto) |

</details>

---

## Créditos

- RobotExpressive, de Tomás Laulhé, modificado por Don McCurdy (CC0). Foi o personagem provisório; o site não o carrega mais.
- Minecraft no desktop: Eaglercraft 1.8.8 (mesmo arquivo do IsaacOS 2D). Minecraft é marca da Mojang/Microsoft.
