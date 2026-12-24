"""
IsaacOS 3D — blockout do quarto (Etapa 2 / protótipo).

Gera o quarto em escala real (1 unidade = 1 metro) com caixas simples e
exporta para public/models/room_blockout.glb.

Convenções de nomes (lidas pelo código em src/world/Room.js):
  WALL_*   paredes (colisão + recorte automático quando ficam entre câmera e personagem)
  FLOOR    piso (colisão)
  COL_*    móveis visíveis que também bloqueiam o personagem
  COLX_*   colisores invisíveis (só física)
  LED_*    fita de LED (cor trocada em tempo real)
  SCREEN_* telas (retângulo usado na transição para o desktop)
  SPAWN, SEAT_*, POI_*, CAM_* empties de marcação (posições de gameplay/câmera)

Uso: npm run blockout   (ou: blender --background --factory-startup --python build_blockout.py -- <saida.glb>)

Eixos do Blender: X direita, Y profundidade (parede do fundo em +Y), Z para cima.
O exportador glTF converte para Y-up automaticamente.
"""

import sys
import bpy

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "room_blockout.glb"

# ---------------------------------------------------------------- cena limpa
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

# ---------------------------------------------------------------- materiais
_materials = {}


def mat(name, color, emission=None, strength=0.0, roughness=0.8):
    if name in _materials:
        return _materials[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True  # obrigatório até o Blender 4.x; ignorado nas versões novas
    except Exception:
        pass
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    _materials[name] = m
    return m


def hex_rgb(h):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # Blender trabalha em linear
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


M = {
    "wall": mat("wall", hex_rgb("#2a2e3a")),
    "floor": mat("floor_wood", hex_rgb("#3b2a22")),
    "white": mat("furniture_white", hex_rgb("#d4d8e0"), roughness=0.6),
    "black": mat("black", hex_rgb("#15161b"), roughness=0.5),
    "bed": mat("bed_blue", hex_rgb("#1f3a70")),
    "pillow": mat("pillow", hex_rgb("#2b4f8f")),
    "rug": mat("rug", hex_rgb("#1c2230")),
    "screen_code": mat("screen_code", hex_rgb("#06140a"), hex_rgb("#4af626"), 0.9, 0.3),
    "screen_wall": mat("screen_wall", hex_rgb("#0b1830"), hex_rgb("#3d6fd1"), 1.4, 0.3),
    "window": mat("window_night", hex_rgb("#0a1530"), hex_rgb("#1a2f6b"), 0.8, 0.2),
    "led": mat("led_strip", hex_rgb("#ffffff"), hex_rgb("#dfe6ff"), 6.0, 0.2),
    "fan": mat("pc_fan", hex_rgb("#cfe0ff"), hex_rgb("#8fb4ff"), 3.0, 0.2),
    "guitar_lp": mat("guitar_lespaul", hex_rgb("#101012"), roughness=0.25),
    "guitar_st": mat("guitar_strat", hex_rgb("#9a4a14"), roughness=0.25),
    "neck": mat("guitar_neck", hex_rgb("#5a3a22")),
    "gold": mat("gold", hex_rgb("#c79a3a"), roughness=0.3),
    "plant": mat("plant", hex_rgb("#2f6b35")),
    "lamp": mat("lamp_warm", hex_rgb("#ffcf8a"), hex_rgb("#ffb35c"), 4.0),
}


# ---------------------------------------------------------------- utilitários
def box(name, x0, x1, y0, y1, z0, z1, material):
    """Caixa alinhada aos eixos definida pelos limites (metros)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    o = bpy.context.active_object
    o.name = name
    o.data.name = name
    o.scale = (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(material)
    return o


def cylinder(name, x, y, z0, z1, r, material, verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=z1 - z0, location=(x, y, (z0 + z1) / 2))
    o = bpy.context.active_object
    o.name = name
    o.data.name = name
    o.data.materials.append(material)
    return o


def marker(name, x, y, z):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.2
    e.location = (x, y, z)
    col.objects.link(e)
    return e


# ---------------------------------------------------------------- dimensões
W, D, H, T = 4.2, 3.8, 2.7, 0.1          # largura (X), profundidade (Y), altura, espessura
X0, X1, Y0, Y1 = -W / 2, W / 2, -D / 2, D / 2

# ---------------------------------------------------------------- estrutura
box("FLOOR", X0 - T, X1 + T, Y0 - T, Y1 + T, -0.1, 0.0, M["floor"])
box("WALL_back", X0 - T, X1 + T, Y1, Y1 + T, 0, H, M["wall"])
box("WALL_front", X0 - T, X1 + T, Y0 - T, Y0, 0, H, M["wall"])
box("WALL_left", X0 - T, X0, Y0, Y1, 0, H, M["wall"])
box("WALL_right", X1, X1 + T, Y0, Y1, 0, H, M["wall"])

# janelas (planos emissivos levemente à frente das paredes)
box("WINDOW_left", X0 + 0.005, X0 + 0.02, -1.55, -0.75, 1.0, 2.1, M["window"])
box("WINDOW_back", -1.55, -0.85, Y1 - 0.02, Y1 - 0.005, 1.0, 2.1, M["window"])

# fita de LED no alto das paredes (cor controlada pelo código)
box("LED_back", X0, X1, Y1 - 0.06, Y1 - 0.02, H - 0.08, H - 0.05, M["led"])
box("LED_left", X0 + 0.02, X0 + 0.06, Y0, Y1, H - 0.08, H - 0.05, M["led"])
box("LED_right", X1 - 0.06, X1 - 0.02, Y0, Y1, H - 0.08, H - 0.05, M["led"])

# ---------------------------------------------------------------- cama (esquerda, frente)
box("COL_bed", -2.05, -0.65, -1.85, 0.15, 0.0, 0.48, M["bed"])
box("bed_frame", -2.08, -0.62, -1.88, 0.18, 0.0, 0.25, M["black"])
box("pillow", -1.95, -0.75, -1.75, -1.35, 0.48, 0.62, M["pillow"])

# ---------------------------------------------------------------- mesa em frente à parede do fundo (direita)
box("COL_desk", -0.05, 2.05, 1.2, 1.9, 0.72, 0.76, M["white"])          # tampo
box("desk_drawers", 1.45, 2.0, 1.25, 1.85, 0.0, 0.72, M["white"])        # gaveteiro
box("desk_leg_l", -0.03, 0.02, 1.25, 1.85, 0.0, 0.72, M["white"])
box("COLX_desk_body", -0.05, 2.05, 1.2, 1.9, 0.0, 0.72, M["white"])      # colisor invisível sob a mesa

# monitores (bezel + tela emissiva voltada para o quarto, -Y)
box("monitor_left_bezel", 0.25, 0.85, 1.66, 1.72, 0.92, 1.30, M["black"])
box("SCREEN_left", 0.28, 0.82, 1.655, 1.66, 0.95, 1.27, M["screen_code"])
box("monitor_right_bezel", 0.9, 1.5, 1.66, 1.72, 0.92, 1.30, M["black"])
box("SCREEN_main", 0.93, 1.47, 1.655, 1.66, 0.95, 1.27, M["screen_wall"])
box("monitor_stand_l", 0.5, 0.6, 1.72, 1.8, 0.76, 0.92, M["black"])
box("monitor_stand_r", 1.15, 1.25, 1.72, 1.8, 0.76, 0.92, M["black"])
box("keyboard", 0.55, 1.2, 1.32, 1.48, 0.76, 0.78, M["black"])
box("mouse", 1.3, 1.36, 1.36, 1.46, 0.76, 0.785, M["black"])
cylinder("mug", 0.2, 1.42, 0.76, 0.86, 0.04, M["white"], 16)

# gabinete com fans
box("pc_tower", 1.6, 1.85, 1.35, 1.85, 0.76, 1.28, M["black"])
for i, z in enumerate((0.88, 1.02, 1.16)):
    cylinder(f"pc_fan_{i}", 1.725, 1.345, z - 0.004, z + 0.004, 0.05, M["fan"], 24).rotation_euler = (1.5708, 0, 0)

# cadeira (sem colisão: o personagem precisa chegar até ela)
box("chair_seat", 0.95, 1.45, 0.55, 1.05, 0.42, 0.5, M["black"])
box("chair_back", 0.95, 1.45, 0.5, 0.58, 0.5, 1.15, M["black"])
cylinder("chair_post", 1.2, 0.8, 0.08, 0.42, 0.03, M["black"], 12)
cylinder("chair_base", 1.2, 0.8, 0.0, 0.08, 0.28, M["black"], 16)

# estante sobre a mesa
box("shelf_bottom", 0.0, 2.1, 1.55, 1.9, 1.62, 1.66, M["white"])
box("shelf_top", 0.0, 2.1, 1.55, 1.9, 2.15, 2.19, M["white"])
for i, x in enumerate((0.0, 0.7, 1.4, 2.06)):
    box(f"shelf_side_{i}", x, x + 0.04, 1.55, 1.9, 1.62, 2.55, M["white"])
colors = ["#7a2e2e", "#2e4f7a", "#c9a23a", "#3d6b3a", "#6b3d6b", "#a35a2a"]
for i in range(9):
    x = 0.75 + i * 0.07
    box(f"book_{i}", x, x + 0.055, 1.6, 1.85, 1.66, 1.92 + (i % 3) * 0.03, mat(f"book_{i % 6}", hex_rgb(colors[i % 6])))
cylinder("trophy", 1.65, 1.72, 1.66, 1.9, 0.05, M["gold"], 16)
cylinder("plant_pot", 0.25, 1.72, 2.19, 2.3, 0.08, M["black"], 16)
cylinder("plant", 0.25, 1.72, 2.3, 2.45, 0.13, M["plant"], 12)
box("lamp_shelf", 1.8, 1.9, 1.6, 1.7, 2.1, 2.14, M["lamp"])

# ---------------------------------------------------------------- guitarras na parede esquerda
for name, y, body_mat in (("guitar_lp", 0.55, M["guitar_lp"]), ("guitar_strat", 1.2, M["guitar_st"])):
    box(f"{name}_body", X0 + 0.02, X0 + 0.08, y - 0.18, y + 0.18, 1.0, 1.45, body_mat)
    box(f"{name}_neck", X0 + 0.03, X0 + 0.06, y - 0.03, y + 0.03, 1.45, 2.05, M["neck"])
    box(f"{name}_hanger", X0 + 0.0, X0 + 0.04, y - 0.04, y + 0.04, 2.0, 2.08, M["black"])

# ---------------------------------------------------------------- tapete e ar-condicionado
cylinder("rug", 0.2, -0.6, 0.0, 0.01, 0.65, M["rug"], 48)
box("air_conditioner", -1.6, -0.6, Y1 - 0.25, Y1, 2.25, 2.55, M["white"])

# ---------------------------------------------------------------- marcadores de gameplay e câmera
marker("SPAWN", 0.2, -0.6, 0.0)
marker("SEAT_chair", 1.2, 0.8, 0.0)          # onde o personagem se posiciona para sentar
marker("POI_computer", 1.2, 1.35, 0.9)       # ponto de interesse (prompt "Sentar")
marker("CAM_monitor", 1.2, 1.15, 1.11)       # câmera final da cinemática (diante da tela)
marker("CAM_monitor_target", 1.2, 1.66, 1.11)

# ---------------------------------------------------------------- exportação
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_extras=True,
    export_lights=False,
    export_cameras=False,
)
print("BLOCKOUT_OK", OUT, len(bpy.data.objects), "objetos")
