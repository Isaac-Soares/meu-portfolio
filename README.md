# IsaacOS 3D (v2 — em desenvolvimento)

Portfólio de Isaac Soares como um quarto 3D. O site 2D anterior está preservado em [`legacy/`](legacy/).

## Rodar

```powershell
npm install
npm run dev            # http://localhost:5173
npm run room:preview   # renderiza prévias do quarto (Cycles) em tools/blender/previews
npm run room:bake      # modela o quarto, faz o bake da luz (3 cores de LED) e exporta GLB + texturas
npm run build          # gera dist/
```

- `#debug` na URL (ou a tecla `` ` ``) abre o painel de desempenho.
- **Como se usa:** clique (ou toque) nos objetos do quarto e o personagem vai até eles sozinho, desviando dos móveis. A câmera se aproxima e um painel conta a história do objeto. Clicar no chão também leva o personagem até lá.
- Arrastar gira a câmera, e a roda ou a pinça dá zoom. `L` troca a cor do LED e `Esc` fecha o painel ou volta ao quarto. `WASD` + `Shift` também andam, como atalho.
- O computador leva ao desktop IsaacOS (About_ME.txt, Projects, Minecraft).

## Estrutura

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

## Pipeline do quarto (Blender → web)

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

## Créditos

- RobotExpressive, de Tomás Laulhé, modificado por Don McCurdy (CC0). Foi o personagem provisório; o site não o carrega mais.
- Minecraft no desktop: Eaglercraft 1.8.8 (mesmo arquivo do IsaacOS 2D). Minecraft é marca da Mojang/Microsoft.
