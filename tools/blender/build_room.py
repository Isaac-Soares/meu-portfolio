"""
IsaacOS 3D — quarto realista (Etapa 3).

Modela o quarto da ilustração original (legacy/assets/room) em escala real, com
materiais procedurais e iluminação "baked" (Cycles) para rodar leve no navegador.

Modos:
  preview  -> renderiza prévias (Cycles) em <saida>/room_hero.png e room_desk.png
  bake     -> faz o bake da luz para cada cor de LED e exporta:
                public/models/room.glb
                public/textures/room/<grupo>_<cor>.webp (+ _2k para celular)
                art/isaac_room.blend (cena editável)

Uso: npm run room:preview | npm run room:bake
     blender --background --factory-startup --python build_room.py -- <modo> <raiz do projeto> [pasta das prévias]

Eixos do Blender: X direita, Y profundidade (parede do fundo em +Y), Z para cima.
Convenção de nomes lida por src/world/Room.js:
  WALL_<lado>  paredes (e WALL_top = teto) recortadas quando ficam entre a câmera e o quarto
  FLOOR        piso       COLX_*  colisores invisíveis      SCREEN_*  telas ao vivo (não baked)
  chair_*      cadeira (grupo móvel)
  Empties: SPAWN, SEAT_chair, POI_computer, CAM_*, ANCHOR_<id> (onde o personagem para)
  Propriedades customizadas (viram userData no three.js):
    interact = id do objeto clicável · wall = lado da parede a que o objeto está preso
    bake_group = room | props | chair
"""

import bpy
import bmesh
import math
import os
import random
import sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODE = argv[0] if argv else "preview"
ROOT = os.path.abspath(argv[1]) if len(argv) > 1 else os.getcwd()
PREVIEW_DIR = argv[2] if len(argv) > 2 else ROOT
ASSETS = os.path.join(ROOT, "legacy", "assets")
R = math.radians
rnd = random.Random(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COL = scene.collection

# Cores da fita de LED (as mesmas variações do site original).
VARIANTS = {"purple": "#9a4dff", "blue": "#3c78ff", "white": "#eef0ff"}
LED_STRENGTH = 9.0
EXPOSURE = 1.25

# ============================================================ cores / materiais


def lin(h):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


def rgba(h):
    return (*lin(h), 1.0)


def material(name, color="#808080", rough=0.6, metal=0.0, coat=0.0, sheen=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgba(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.06
    if sheen:
        b.inputs["Sheen Weight"].default_value = sheen
    if emit:
        b.inputs["Emission Color"].default_value = rgba(emit)
        b.inputs["Emission Strength"].default_value = strength
    return m


def _bsdf(m):
    return m.node_tree.nodes["Principled BSDF"]


def _coords(nt, kind="Object", scale=(1, 1, 1)):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    nt.links.new(tc.outputs[kind], mp.inputs["Vector"])
    return mp.outputs["Vector"]


def _ramp(nt, fac, stops):
    r = nt.nodes.new("ShaderNodeValToRGB")
    els = r.color_ramp.elements
    while len(els) < len(stops):
        els.new(0.5)
    for e, (pos, col) in zip(els, stops):
        e.position = pos
        e.color = rgba(col) if isinstance(col, str) else (col, col, col, 1.0)
    nt.links.new(fac, r.inputs["Fac"])
    return r.outputs["Color"]


def _noise(nt, vec, scale, detail=4.0, rough=0.55):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    nt.links.new(vec, n.inputs["Vector"])
    return n.outputs["Fac"]


def _bump(nt, height, strength, distance=0.01, invert=False):
    b = nt.nodes.new("ShaderNodeBump")
    b.invert = invert
    b.inputs["Strength"].default_value = strength
    b.inputs["Distance"].default_value = distance
    nt.links.new(height, b.inputs["Height"])
    return b.outputs["Normal"]


def _mix(nt, mode, fac, a, b):
    m = nt.nodes.new("ShaderNodeMix")
    m.data_type = "RGBA"
    m.blend_type = mode
    ins = {s.identifier: s for s in m.inputs}
    outs = {s.identifier: s for s in m.outputs}
    for sock, v in ((ins["Factor_Float"], fac), (ins["A_Color"], a), (ins["B_Color"], b)):
        if isinstance(v, bpy.types.NodeSocket):
            nt.links.new(v, sock)
        else:
            sock.default_value = v
    return outs["Result_Color"]


def mat_noisy(name, c1, c2, rough=0.5, scale=6.0, bump=0.0, bump_scale=200.0, **kw):
    m = material(name, c1, rough, **kw)
    nt = m.node_tree
    v = _coords(nt)
    nt.links.new(_ramp(nt, _noise(nt, v, scale, 6), [(0.3, c1), (0.7, c2)]), _bsdf(m).inputs["Base Color"])
    if bump:
        nt.links.new(_bump(nt, _noise(nt, v, bump_scale, 8), bump), _bsdf(m).inputs["Normal"])
    return m


def mat_plaster(name, c1, c2, bump=0.05):
    return mat_noisy(name, c1, c2, rough=0.92, scale=2.5, bump=bump, bump_scale=70.0)


def mat_fabric(name, c1, c2, rough=0.95):
    m = mat_noisy(name, c1, c2, rough=rough, scale=4.0, bump=0.12, bump_scale=600.0, sheen=0.5)
    return m


def mat_wood_floor(name):
    m = material(name, "#3b2618", rough=0.5, coat=0.12)
    nt = m.node_tree
    v = _coords(nt)
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.offset = 0.37
    br.offset_frequency = 1
    br.squash_frequency = 1
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value = 1.35
    br.inputs["Row Height"].default_value = 0.19
    br.inputs["Mortar Size"].default_value = 0.0022
    br.inputs["Mortar Smooth"].default_value = 0.3
    br.inputs["Bias"].default_value = 0.0
    br.inputs["Color1"].default_value = rgba("#5a3824")
    br.inputs["Color2"].default_value = rgba("#33200f")
    br.inputs["Mortar"].default_value = rgba("#140b06")
    nt.links.new(v, br.inputs["Vector"])
    wv = nt.nodes.new("ShaderNodeTexWave")
    wv.wave_type = "BANDS"
    wv.bands_direction = "Y"
    wv.inputs["Scale"].default_value = 9.0
    wv.inputs["Distortion"].default_value = 7.0
    wv.inputs["Detail"].default_value = 3.0
    wv.inputs["Detail Scale"].default_value = 1.5
    nt.links.new(v, wv.inputs["Vector"])
    grain = _ramp(nt, wv.outputs["Fac"], [(0.0, 0.72), (1.0, 1.0)])
    col = _mix(nt, "MULTIPLY", 1.0, br.outputs["Color"], grain)
    nt.links.new(col, _bsdf(m).inputs["Base Color"])
    nt.links.new(_bump(nt, br.outputs["Fac"], 0.35, 0.004, invert=True), _bsdf(m).inputs["Normal"])
    return m


def mat_rug(name):
    m = material(name, "#191c26", rough=1.0, sheen=0.6)
    nt = m.node_tree
    v = _coords(nt)
    wv = nt.nodes.new("ShaderNodeTexWave")
    wv.wave_type = "RINGS"
    wv.inputs["Scale"].default_value = 2.2
    wv.inputs["Distortion"].default_value = 0.6
    nt.links.new(v, wv.inputs["Vector"])
    nt.links.new(_ramp(nt, wv.outputs["Fac"], [(0.45, "#151821"), (0.55, "#23283a")]), _bsdf(m).inputs["Base Color"])
    nt.links.new(_bump(nt, _noise(nt, v, 900, 4), 0.25), _bsdf(m).inputs["Normal"])
    return m


def mat_sunburst(name):
    m = material(name, "#7a2a08", rough=0.12, coat=1.0)
    nt = m.node_tree
    gr = nt.nodes.new("ShaderNodeTexGradient")
    gr.gradient_type = "SPHERICAL"
    nt.links.new(_coords(nt, "Object", (5.2, 4.0, 5.2)), gr.inputs["Vector"])
    nt.links.new(_ramp(nt, gr.outputs["Fac"], [(0.0, "#140804"), (0.35, "#5c1806"), (0.75, "#d9811a"), (1.0, "#f0a83a")]),
                 _bsdf(m).inputs["Base Color"])
    return m


def mat_image(name, path, emit=0.0, closest=False, rough=0.5):
    m = material(name, "#000000", rough)
    nt = m.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    if closest:
        tex.interpolation = "Closest"
    uvn = nt.nodes.new("ShaderNodeUVMap")
    uvn.uv_map = "UVMap"
    nt.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], _bsdf(m).inputs["Base Color"])
    if emit:
        nt.links.new(tex.outputs["Color"], _bsdf(m).inputs["Emission Color"])
        _bsdf(m).inputs["Emission Strength"].default_value = emit
    return m


def mat_code(name):
    """Tela com 'linhas de código' (tijolos finos coloridos) para o monitor da esquerda."""
    m = material(name, "#05070a", 0.3, emit="#000000", strength=1.4)
    nt = m.node_tree
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value = 0.09
    br.inputs["Row Height"].default_value = 0.04
    br.inputs["Mortar Size"].default_value = 0.012
    br.inputs["Bias"].default_value = 0.4
    br.inputs["Color1"].default_value = rgba("#4af626")
    br.inputs["Color2"].default_value = rgba("#6aa8ff")
    br.inputs["Mortar"].default_value = rgba("#0a0d12")
    nt.links.new(_coords(nt, "UV", (1.0, 1.0, 1.0)), br.inputs["Vector"])
    mask = _ramp(nt, _noise(nt, _coords(nt, "UV", (1.0, 0.3, 1.0)), 6, 2), [(0.42, "#000000"), (0.47, "#ffffff")])
    col = _mix(nt, "MULTIPLY", 1.0, br.outputs["Color"], mask)
    col = _mix(nt, "ADD", 1.0, col, rgba("#0b1220"))
    nt.links.new(col, _bsdf(m).inputs["Emission Color"])
    return m


def mat_city(name):
    """Vista noturna da janela: céu azul-escuro + luzes de prédios."""
    m = material(name, "#000000", 1.0, emit="#000000", strength=1.0)
    nt = m.node_tree
    v = _coords(nt)
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value = 0.045
    br.inputs["Row Height"].default_value = 0.04
    br.inputs["Mortar Size"].default_value = 0.012
    br.inputs["Color1"].default_value = rgba("#ffc46b")
    br.inputs["Color2"].default_value = rgba("#9fc0ff")
    br.inputs["Mortar"].default_value = rgba("#000000")
    nt.links.new(v, br.inputs["Vector"])
    on = _ramp(nt, _noise(nt, v, 30, 1), [(0.55, "#000000"), (0.58, "#ffffff")])
    lights = _mix(nt, "MULTIPLY", 1.0, br.outputs["Color"], on)
    sky = _ramp(nt, _noise(nt, v, 1.2, 2), [(0.2, "#050a1e"), (0.8, "#0d1a45")])
    nt.links.new(_mix(nt, "ADD", 0.8, sky, lights), _bsdf(m).inputs["Emission Color"])
    return m


LED_MATS = []


def mat_led(name, strength=LED_STRENGTH):
    m = material(name, "#ffffff", 0.3, emit=VARIANTS["purple"], strength=strength)
    LED_MATS.append(m)
    return m


def set_led(hexc):
    for m in LED_MATS:
        _bsdf(m).inputs["Emission Color"].default_value = rgba(hexc)


M = {
    "wall": mat_plaster("wall_paint", "#64656d", "#71727a"),
    "ceiling": mat_plaster("ceiling_paint", "#77777f", "#82828a", 0.02),
    "floor": mat_wood_floor("floor_wood"),
    "trim": material("trim", "#222228", 0.45),
    "white": mat_noisy("white_laminate", "#e6e6ea", "#dcdce2", 0.38, scale=3),
    "black": material("black_plastic", "#141418", 0.4),
    "matte": material("matte_black", "#0d0d10", 0.8),
    "metal": material("metal", "#b4b8c0", 0.3, metal=1.0),
    "chrome": material("chrome", "#dcdee3", 0.12, metal=1.0),
    "gold": material("gold", "#d9a843", 0.2, metal=1.0),
    "glass": material("dark_glass", "#07070b", 0.05),
    "bedframe": mat_noisy("bed_frame", "#211611", "#2c1d15", 0.55, scale=12),
    "sheet": mat_fabric("sheet", "#d5d7df", "#c9ccd6"),
    "blanket": mat_fabric("blanket", "#1b3466", "#22407c"),
    "pillow": mat_fabric("pillow", "#294b8a", "#2f5598"),
    "headboard": mat_fabric("headboard", "#18181e", "#1f1f27"),
    "chair": mat_fabric("chair_fabric", "#121216", "#18181d", 0.8),
    "rug": mat_rug("rug"),
    "lp": material("lp_black", "#050506", 0.1, coat=1.0),
    "cream": material("cream", "#eadcbd", 0.35),
    "sunburst": mat_sunburst("strat_sunburst"),
    "maple": mat_noisy("maple", "#c9965a", "#b98549", 0.4, scale=20),
    "rosewood": material("rosewood", "#21140d", 0.5),
    "pickguard": material("pickguard", "#f0efe9", 0.3),
    "ac": material("ac_white", "#ececef", 0.3),
    "leaf": mat_noisy("leaf", "#2b6a2a", "#3f8a35", 0.45, scale=30, sheen=0.3),
    "pot": material("pot_terracotta", "#a44d2c", 0.75),
    "helmet_w": material("helmet_white", "#e6e7eb", 0.15, coat=1.0),
    "helmet_b": material("helmet_black", "#0f0f12", 0.2, coat=1.0),
    "visor": material("visor", "#030305", 0.03, coat=1.0),
    "red": material("red_stripe", "#b0141a", 0.25, coat=1.0),
    "paper": material("paper", "#f2f0ea", 0.85),
    "pad": mat_fabric("desk_mat", "#111115", "#16161b"),
    "door": mat_noisy("door_wood", "#5b3520", "#4a2a18", 0.45, scale=8),
    "speaker": material("speaker_cone", "#18181c", 0.85),
    "frame": material("frame_wood", "#16110d", 0.5),
    "mug": material("mug", "#efeff2", 0.2, coat=0.5),
    "key": material("keycap", "#1d1d23", 0.55),
    "screen_main": mat_image("screen_main", os.path.join(ASSETS, "wallpapers", "meu-wallpaper.jpg"), emit=0.9, rough=0.2),
    "screen_code": mat_code("screen_code"),
    "city": mat_city("city_night"),
    "panel": material("ceiling_panel", "#ffffff", 0.5, emit="#ddd2ff", strength=4.0),
    "warm": material("lamp_warm", "#ffd9a0", 0.4, emit="#ffc27a", strength=30.0),
    "ac_led": material("ac_led", "#00ff66", 0.3, emit="#22ff66", strength=12.0),
    "led": mat_led("led_strip"),
    "fan": mat_led("pc_fan_ring", 14.0),
    "avatar": mat_image("pixel_avatar", os.path.join(ASSETS, "icons", "I_2D.jpeg"), closest=True, rough=0.6),
    "photo": mat_image("photo_isaac", os.path.join(ASSETS, "icons", "I.jpeg"), rough=0.5),
}
BOOK_COLORS = ["#8c2a2a", "#23467a", "#c99a2e", "#2f5d37", "#5d2f63", "#b3541e", "#1c1c22", "#d8d2c2", "#3a6f8f"]
M_BOOKS = [mat_noisy(f"book_{i}", c, c, 0.55, scale=40) for i, c in enumerate(BOOK_COLORS)]

# ============================================================ geometria


def smooth_closed(pts, sub=4):
    out = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2, p3 = (Vector(pts[(i + k) % n]) for k in (-1, 0, 1, 2))
        for s in range(sub):
            t = s / sub
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return [(v.x, v.y) for v in out]


def rot_about(center, angle, axis):
    c = Vector(center)
    return Matrix.Translation(c) @ Matrix.Rotation(angle, 4, axis) @ Matrix.Translation(-c)


class Part:
    """Acumula primitivas num único mesh (um objeto, vários materiais)."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def _merge(self, src, mat, M=None, smooth=True):
        if M is not None:
            bmesh.ops.transform(src, matrix=M, verts=src.verts[:])
        if mat not in self.mats:
            self.mats.append(mat)
        idx = self.mats.index(mat)
        vmap = {v: self.bm.verts.new(v.co) for v in src.verts}
        for f in src.faces:
            try:
                nf = self.bm.faces.new([vmap[v] for v in f.verts])
                nf.material_index = idx
                nf.smooth = smooth
            except ValueError:
                pass
        src.free()
        return self

    def _merge_quad(self, corners, mat):
        t = bmesh.new()
        t.faces.new([t.verts.new(c) for c in corners])
        return self._merge(t, mat, smooth=False)

    def box(self, x0, x1, y0, y1, z0, z1, mat, bev=0.0, seg=2, M=None):
        t = bmesh.new()
        sx, sy, sz = abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)
        bmesh.ops.create_cube(t, size=1.0, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
                              @ Matrix.Diagonal((sx, sy, sz, 1.0)))
        if bev > 0:
            bev = min(bev, min(sx, sy, sz) * 0.45)
            bmesh.ops.bevel(t, geom=t.edges[:], offset=bev, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
        return self._merge(t, mat, M)

    def cyl(self, c, r, h, mat, seg=24, r2=None, axis="Z", M=None):
        t = bmesh.new()
        rot = {"Z": Matrix(), "X": Matrix.Rotation(R(90), 4, "Y"), "Y": Matrix.Rotation(R(90), 4, "X")}[axis]
        bmesh.ops.create_cone(t, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h,
                              matrix=Matrix.Translation(c) @ rot)
        return self._merge(t, mat, M)

    def sphere(self, c, s, mat, u=24, v=14, keep=None, M=None):
        t = bmesh.new()
        bmesh.ops.create_uvsphere(t, u_segments=u, v_segments=v, radius=1.0)
        if keep:
            bmesh.ops.delete(t, geom=[vv for vv in t.verts if not keep(vv.co)], context="VERTS")
        bmesh.ops.transform(t, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*s, 1.0)), verts=t.verts[:])
        return self._merge(t, mat, M)

    def lathe(self, prof, mat, seg=32, M=None, closed=False):
        t = bmesh.new()
        vs = [t.verts.new((max(r, 0.0), 0.0, z)) for r, z in prof]
        es = [t.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
        if closed:
            es.append(t.edges.new((vs[-1], vs[0])))
        bmesh.ops.spin(t, geom=vs + es, angle=2 * math.pi, steps=seg, axis=(0, 0, 1), cent=(0, 0, 0))
        bmesh.ops.remove_doubles(t, verts=t.verts[:], dist=1e-5)
        bmesh.ops.recalc_face_normals(t, faces=t.faces[:])
        return self._merge(t, mat, M)

    def torus(self, R0, r, mat, seg=32, rseg=10, M=None):
        prof = [(R0 + r * math.cos(a), r * math.sin(a)) for a in (2 * math.pi * i / rseg for i in range(rseg))]
        return self.lathe(prof, mat, seg, M, closed=True)

    def slab(self, pts, depth, mat, bev=0.0, M=None):
        t = bmesh.new()
        vs = [t.verts.new((x, y, 0.0)) for x, y in pts]
        f = t.faces.new(vs)
        r = bmesh.ops.extrude_face_region(t, geom=[f], use_keep_orig=True)
        bmesh.ops.translate(t, vec=(0, 0, depth), verts=[g for g in r["geom"] if isinstance(g, bmesh.types.BMVert)])
        bmesh.ops.recalc_face_normals(t, faces=t.faces[:])
        if bev > 0:
            t.normal_update()
            edges = [e for e in t.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > R(50)]
            bmesh.ops.bevel(t, geom=edges, offset=bev, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
        return self._merge(t, mat, M)

    def finish(self, name=None, interact=None, origin=None, sharp=40, **extras):
        name = name or self.name
        me = bpy.data.meshes.new(name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        o = bpy.data.objects.new(name, me)
        COL.objects.link(o)
        try:
            me.set_sharp_from_angle(angle=R(sharp))
        except Exception:
            pass
        if origin is not None:
            p = Vector(origin)
            me.transform(Matrix.Translation(-p))
            o.location = p
        if interact:
            o["interact"] = interact
        for k, v in extras.items():
            o[k] = v
        return o


def box(name, *a, extras=None, **k):
    return Part(name).box(*a, **k).finish(**(extras or {}))


def collider(name, *a):
    """Caixa só de física: não aparece no render nem no bake."""
    o = box(name, *a, M["matte"])
    o.hide_render = True
    return o


def picture(name, corners, mat, **extras):
    """Quadro com UV 0..1 (bl, br, tr, tl, olhando de frente)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    f = bm.faces.new([bm.verts.new(c) for c in corners])
    for loop, (u, v) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = (u, v)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    COL.objects.link(o)
    for k, v in extras.items():
        o[k] = v
    return o


def marker(name, x, y, z=0.0):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.15
    e.location = (x, y, z)
    COL.objects.link(e)
    return e


# ============================================================ dimensões
W, D, H, T = 4.2, 3.8, 2.7, 0.12
X0, X1, Y0, Y1 = -W / 2, W / 2, -D / 2, D / 2


def wall_box(side, u0, u1, d0, d1):
    """Converte (u ao longo da parede, d distância da parede para dentro) em limites x/y."""
    if side == "back":
        return u0, u1, Y1 - d1, Y1 - d0
    if side == "front":
        return u0, u1, Y0 + d0, Y0 + d1
    if side == "left":
        return X0 + d0, X0 + d1, u0, u1
    return X1 - d1, X1 - d0, u0, u1


U_AXIS = {"back": "X", "front": "X", "left": "Y", "right": "Y"}

# ============================================================ estrutura
ROOMG = {"bake_group": "room"}
# A casca do quarto é feita só das faces internas (nada de textura gasta com o lado de fora);
# a física usa caixas COLX_ grossas atrás de cada parede.
SHELL = {
    "FLOOR": ([(X0, Y0, 0), (X1, Y0, 0), (X1, Y1, 0), (X0, Y1, 0)], "floor"),
    "WALL_back": ([(X0, Y1, 0), (X1, Y1, 0), (X1, Y1, H), (X0, Y1, H)], "wall"),
    "WALL_front": ([(X1, Y0, 0), (X0, Y0, 0), (X0, Y0, H), (X1, Y0, H)], "wall"),
    "WALL_left": ([(X0, Y0, 0), (X0, Y1, 0), (X0, Y1, H), (X0, Y0, H)], "wall"),
    "WALL_right": ([(X1, Y1, 0), (X1, Y0, 0), (X1, Y0, H), (X1, Y1, H)], "wall"),
    "WALL_top": ([(X0, Y0, H), (X0, Y1, H), (X1, Y1, H), (X1, Y0, H)], "ceiling"),
}
for name, (corners, mk) in SHELL.items():
    p = Part(name)
    p._merge_quad(corners, M[mk])
    p.finish(**ROOMG)

for side, (u0, u1) in {"back": (X0, X1), "front": (X0, X1), "left": (Y0, Y1), "right": (Y0, Y1)}.items():
    x0, x1, y0, y1 = wall_box(side, u0, u1, 0.0, 0.014)
    Part(f"trim_{side}").box(x0, x1, y0, y1, 0.0, 0.09, M["trim"], bev=0.003).finish(bake_group="room", wall=side)
    # perfil de alumínio com fita de LED na junção parede/teto
    p = Part(f"LED_{side}")
    x0, x1, y0, y1 = wall_box(side, u0 + 0.02, u1 - 0.02, 0.0, 0.035)
    p.box(x0, x1, y0, y1, H - 0.05, H - 0.035, M["metal"])
    x0, x1, y0, y1 = wall_box(side, u0 + 0.03, u1 - 0.03, 0.008, 0.03)
    p.box(x0, x1, y0, y1, H - 0.056, H - 0.05, M["led"])
    p.finish(wall=side)

# luminária plafon
Part("ceiling_lamp").box(-0.28, 0.28, -0.28, 0.28, H - 0.06, H, M["white"], bev=0.01) \
    .box(-0.25, 0.25, -0.25, 0.25, H - 0.065, H - 0.06, M["panel"]).finish()


# ============================================================ janelas
def window(side, u0, u1, z0, z1):
    p = Part(f"WINDOW_{side}")
    ua = U_AXIS[side]
    x0, x1, y0, y1 = wall_box(side, u0, u1, 0.0, 0.004)
    p.box(x0, x1, y0, y1, z0, z1, M["city"])
    f = 0.045
    for a, b, c, d in ((u0 - f, u0, z0 - f, z1 + f), (u1, u1 + f, z0 - f, z1 + f), (u0, u1, z1, z1 + f), (u0, u1, z0 - f, z0)):
        x0, x1, y0, y1 = wall_box(side, a, b, 0.0, 0.07)
        p.box(x0, x1, y0, y1, c, d, M["black"], bev=0.004)
    x0, x1, y0, y1 = wall_box(side, u0 - 0.08, u1 + 0.08, 0.0, 0.12)
    p.box(x0, x1, y0, y1, z0 - f - 0.025, z0 - f, M["black"], bev=0.006)  # peitoril
    x0, x1, y0, y1 = wall_box(side, u0 - 0.01, u1 + 0.01, 0.04, 0.09)
    p.box(x0, x1, y0, y1, z1 - 0.05, z1, M["black"], bev=0.006)          # caixa da persiana
    z = z1 - 0.07
    while z > z0 + 0.02:                                                  # lâminas da persiana
        x0, x1, y0, y1 = wall_box(side, u0 + 0.01, u1 - 0.01, 0.05, 0.08)
        c = ((x0 + x1) / 2, (y0 + y1) / 2, z)
        p.box(x0, x1, y0, y1, z - 0.011, z + 0.011, M["white"], M=rot_about(c, R(-28 if side in ("back", "right") else 28), ua))
        z -= 0.03
    return p.finish(interact="window", wall=side)


window("left", -1.55, -0.72, 1.0, 2.1)
window("back", -1.95, -1.25, 1.0, 2.1)

# ============================================================ cama (parede esquerda, frente)
bed = Part("bed")
bed.box(-2.08, -0.06, -1.87, -0.38, 0.08, 0.3, M["bedframe"], bev=0.012)
for x in (-2.0, -0.14):
    for y in (-1.8, -0.45):
        bed.box(x - 0.04, x + 0.04, y - 0.04, y + 0.04, 0.0, 0.08, M["bedframe"])
bed.box(-2.1, -2.03, -1.89, -0.36, 0.0, 0.98, M["headboard"], bev=0.025, seg=3)
bed.box(-2.02, -0.1, -1.83, -0.43, 0.3, 0.54, M["sheet"], bev=0.05, seg=3)
bed.box(-1.5, -0.04, -1.88, -0.37, 0.28, 0.575, M["blanket"], bev=0.06, seg=4)
bed.box(-1.6, -1.42, -1.87, -0.38, 0.54, 0.6, M["blanket"], bev=0.03, seg=3)       # dobra do edredom
bed.box(-2.0, -1.62, -1.76, -0.5, 0.52, 0.68, M["pillow"], bev=0.075, seg=4)
bed.finish(interact="bed")

Part("rug").cyl((0.75, -0.95, 0.006), 0.78, 0.012, M["rug"], seg=72).finish()

# ============================================================ mesa, monitores, periféricos
desk = Part("desk")
desk.box(-0.62, 2.08, 1.2, 1.88, 0.72, 0.75, M["white"], bev=0.006)
desk.box(-0.62, -0.58, 1.22, 1.86, 0.0, 0.72, M["white"], bev=0.003)
desk.box(1.52, 2.06, 1.24, 1.86, 0.02, 0.72, M["white"], bev=0.004)            # gaveteiro
for z0, z1 in ((0.04, 0.26), (0.27, 0.49), (0.5, 0.7)):
    desk.box(1.53, 2.05, 1.222, 1.24, z0, z1, M["white"], bev=0.005)
    desk.box(1.69, 1.89, 1.205, 1.222, z1 - 0.045, z1 - 0.035, M["chrome"], bev=0.003)
desk.finish()

pad = Part("desk_mat").box(0.36, 1.14, 1.24, 1.52, 0.75, 0.753, M["pad"], bev=0.002)
pad.finish()


def monitor(name, cx, face_y, zc, screen_name, screen_mat, yaw=0.0, w=0.62, h=0.37):
    M_ = rot_about((cx, face_y, 0), yaw, "Z")
    p = Part(name)
    p.box(cx - w / 2, cx + w / 2, face_y, face_y + 0.02, zc - h / 2, zc + h / 2, M["black"], bev=0.004, M=M_)
    p.box(cx - w * 0.42, cx + w * 0.42, face_y + 0.02, face_y + 0.055, zc - h * 0.4, zc + h * 0.42, M["black"], bev=0.02, M=M_)
    p.box(cx - 0.03, cx + 0.03, face_y + 0.05, face_y + 0.08, 0.75, zc, M["metal"], bev=0.006, M=M_)
    p.box(cx - 0.13, cx + 0.13, face_y - 0.03, face_y + 0.16, 0.75, 0.762, M["metal"], bev=0.006, M=M_)
    p.finish(interact="computer")
    a, b, z0, z1 = cx - w / 2 + 0.01, cx + w / 2 - 0.01, zc - h / 2 + 0.018, zc + h / 2 - 0.01
    y = face_y - 0.002
    corners = [M_ @ Vector(c) for c in ((a, y, z0), (b, y, z0), (b, y, z1), (a, y, z1))]
    return picture(screen_name, corners, screen_mat, interact="computer")


monitor("monitor_left", 0.0, 1.66, 1.09, "SCREEN_left", M["screen_code"], yaw=R(12))
monitor("monitor_main", 0.68, 1.635, 1.09, "SCREEN_main", M["screen_main"])

kb = Part("keyboard")
kb.box(0.45, 0.91, 1.29, 1.43, 0.753, 0.77, M["black"], bev=0.004)
for row in range(5):
    for colk in range(15):
        x = 0.462 + colk * 0.029
        y = 1.302 + row * 0.025
        kb.box(x, x + 0.025, y, y + 0.021, 0.77, 0.778, M["key"], bev=0.002, seg=1)
kb.finish(interact="computer")

Part("mouse").sphere((1.03, 1.36, 0.752), (0.03, 0.052, 0.022), M["black"], keep=lambda c: c.z > -0.1).finish()
mug = Part("mug")
mug.lathe([(0, 0), (0.037, 0), (0.039, 0.006), (0.04, 0.095), (0.036, 0.095), (0.035, 0.012), (0, 0.012)], M["mug"],
          M=Matrix.Translation((-0.32, 1.38, 0.753)))
mug.torus(0.025, 0.006, M["mug"], M=Matrix.Translation((-0.32 + 0.045, 1.38, 0.753 + 0.05)) @ Matrix.Rotation(R(90), 4, "X"))
mug.finish()

pc = Part("pc_tower")
pc.box(1.2, 1.43, 1.36, 1.86, 0.765, 1.25, M["black"], bev=0.008)
pc.box(1.21, 1.42, 1.35, 1.36, 0.775, 1.24, M["glass"], bev=0.003)
for zc in (0.875, 1.0, 1.125):
    pc.torus(0.05, 0.006, M["fan"], M=Matrix.Translation((1.315, 1.347, zc)) @ Matrix.Rotation(R(90), 4, "X"))
    pc.cyl((1.315, 1.352, zc), 0.016, 0.004, M["matte"], axis="Y", seg=16)
for x in (1.22, 1.41):
    for y in (1.39, 1.83):
        pc.cyl((x, y, 0.759), 0.012, 0.012, M["matte"], seg=12)
pc.finish(interact="pc_tower")

pr = Part("printer")
pr.box(1.52, 1.96, 1.46, 1.84, 0.75, 0.9, M["black"], bev=0.018, seg=3)
pr.box(1.54, 1.94, 1.5, 1.82, 0.9, 0.92, M["matte"], bev=0.01)
pr.box(1.58, 1.9, 1.38, 1.47, 0.8, 0.806, M["paper"], bev=0.002)
pr.box(1.85, 1.92, 1.455, 1.465, 0.86, 0.885, M["ac_led"], bev=0.002)
pr.finish()

sub = Part("subwoofer")
sub.box(1.12, 1.42, 1.5, 1.86, 0.0, 0.36, M["black"], bev=0.012)
sub.cyl((1.27, 1.497, 0.18), 0.1, 0.008, M["speaker"], axis="Y", seg=32)
sub.cyl((1.27, 1.492, 0.18), 0.03, 0.006, M["matte"], axis="Y", seg=16)
sub.finish()


def plant(name, base, pot_r, pot_h, n_leaves, spread, height, hang=0, hang_len=0.4, interact=None):
    x, y, z = base
    p = Part(name)
    p.lathe([(0, 0), (pot_r * 0.75, 0), (pot_r, pot_h), (pot_r * 1.06, pot_h), (pot_r * 1.06, pot_h + 0.012),
             (pot_r * 0.9, pot_h + 0.012), (pot_r * 0.9, pot_h - 0.01), (0, pot_h - 0.01)], M["pot"], seg=24,
            M=Matrix.Translation((x, y, z)))
    for _ in range(n_leaves):
        a = rnd.uniform(0, 2 * math.pi)
        rr = rnd.uniform(0.0, spread)
        h = rnd.uniform(0.02, height)
        c = Vector((x + math.cos(a) * rr, y + math.sin(a) * rr, z + pot_h + h))
        rot = Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(R(rnd.uniform(-50, 10)), 4, "Y")
        p.sphere((0, 0, 0), (0.035, 0.022, 0.004), M["leaf"], u=8, v=5, M=Matrix.Translation(c) @ rot)
    for s in range(hang):  # ramos pendentes (jiboia)
        a = (s + 0.5) / hang * math.pi - math.pi / 2
        bx = x + math.sin(a) * pot_r * 1.2
        by = y - pot_r * 0.8
        for k in range(int(hang_len / 0.04)):
            c = Vector((bx + rnd.uniform(-0.015, 0.015), by - 0.02 - k * 0.004, z + pot_h - k * 0.04))
            rot = Matrix.Rotation(rnd.uniform(0, 6.28), 4, "Z") @ Matrix.Rotation(R(rnd.uniform(40, 80)), 4, "X")
            p.sphere((0, 0, 0), (0.028, 0.018, 0.003), M["leaf"], u=8, v=5, M=Matrix.Translation(c) @ rot)
    return p.finish(interact=interact)


plant("plant_desk", (2.0, 1.32, 0.75), 0.045, 0.08, 26, 0.05, 0.12)

# ============================================================ estante sobre a mesa (parede do fundo)
SY0, SY1 = 1.52, 1.9
sh = Part("shelf_unit")
for z0, z1 in ((1.55, 1.58), (2.12, 2.15), (2.49, 2.52)):
    sh.box(-0.62, 2.1, SY0, SY1, z0, z1, M["white"], bev=0.003)
sh.box(-0.6, 0.0, SY0, SY1, 1.84, 1.86, M["white"], bev=0.003)
for x in (-0.62, 0.0, 1.5, 2.07):
    sh.box(x, x + 0.03, SY0, SY1, 1.55, 2.52, M["white"], bev=0.003)
sh.box(0.75, 0.77, SY0, SY1, 2.15, 2.49, M["white"], bev=0.003)
for x0, x1 in ((0.035, 0.762), (0.768, 1.495)):                            # portas de vidro fumê
    sh.box(x0, x1, SY0 - 0.02, SY0, 1.585, 2.115, M["white"], bev=0.004)
    sh.box(x0 + 0.03, x1 - 0.03, SY0 - 0.024, SY0 - 0.018, 1.615, 2.085, M["glass"], bev=0.002)
for x in (0.73, 0.8):
    sh.box(x - 0.006, x + 0.006, SY0 - 0.04, SY0 - 0.02, 1.8, 1.9, M["chrome"], bev=0.002)
sh.finish()

led_shelf = Part("LED_shelf")
led_shelf.box(-0.6, 2.07, SY0 + 0.03, SY0 + 0.06, 1.538, 1.55, M["metal"])
led_shelf.box(-0.59, 2.06, SY0 + 0.035, SY0 + 0.055, 1.533, 1.538, M["led"])
led_shelf.finish()

spot = Part("shelf_spot")
spot.cyl((1.79, 1.72, 2.095), 0.03, 0.05, M["black"], seg=20)
spot.cyl((1.79, 1.72, 2.068), 0.022, 0.004, M["warm"], seg=20)
spot.finish()

# capacetes (prateleira de cima, à esquerda)
hel = Part("helmets")
for cx, shell, stripe in ((0.21, M["helmet_w"], None), (0.56, M["helmet_b"], M["red"])):
    c = (cx, 1.71, 2.25)
    s = (0.13, 0.145, 0.125)
    hel.sphere(c, s, shell, keep=lambda co: co.z > -0.45)
    hel.sphere(c, tuple(v * 1.02 for v in s), M["visor"], keep=lambda co: co.y < -0.55 and -0.25 < co.z < 0.45)
    if stripe:
        hel.sphere(c, tuple(v * 1.012 for v in s), stripe, keep=lambda co: abs(co.x) < 0.12 and co.z > 0.2)
hel.finish(interact="helmets")

# livros (prateleira de cima, ao centro) — certificações
books = Part("books")
x = 0.79
while x < 1.46:
    t = rnd.uniform(0.026, 0.045)
    h = rnd.uniform(0.2, 0.29)
    d = rnd.uniform(0.15, 0.2)
    books.box(x, x + t, SY0 + 0.03, SY0 + 0.03 + d, 2.15, 2.15 + h, rnd.choice(M_BOOKS), bev=0.003)
    x += t + 0.002
books.finish(interact="books")

books2 = Part("books_left")
x = -0.57
while x < -0.25:
    t = rnd.uniform(0.025, 0.04)
    h = rnd.uniform(0.16, 0.22)
    books2.box(x, x + t, SY0 + 0.05, SY0 + 0.22, 1.86, 1.86 + h, rnd.choice(M_BOOKS), bev=0.003)
    x += t + 0.002
books2.finish()

# troféu (prateleira de cima, à direita)
tr = Part("trophy")
tr.box(1.6, 1.76, 1.64, 1.8, 2.15, 2.19, M["matte"], bev=0.004)
tr.lathe([(0, 0), (0.035, 0), (0.035, 0.01), (0.012, 0.02), (0.01, 0.07), (0.022, 0.085), (0.05, 0.12), (0.06, 0.17),
          (0.056, 0.172), (0.046, 0.125), (0.0, 0.1)], M["gold"], M=Matrix.Translation((1.68, 1.72, 2.19)))
for sgn in (-1, 1):
    tr.torus(0.025, 0.005, M["gold"], seg=16, rseg=8,
             M=Matrix.Translation((1.68 + sgn * 0.06, 1.72, 2.33)) @ Matrix.Rotation(R(90), 4, "X"))
tr.finish(interact="trophy")
plant("plant_shelf", (1.95, 1.72, 2.15), 0.05, 0.09, 30, 0.06, 0.14)

# jiboia pendurada (seção esquerda)
plant("plant_pothos", (-0.32, 1.72, 2.15), 0.07, 0.11, 40, 0.09, 0.12, hang=6, hang_len=0.5)

# quadro pixel art (seu avatar 2D) com spot de luz quente
fr = Part("frame_avatar")
fr.box(1.61, 1.97, 1.8, 1.835, 1.585, 2.075, M["frame"], bev=0.006)
fr.finish(interact="frame_avatar")
picture("frame_avatar_art", [(1.635, 1.797, 1.61), (1.945, 1.797, 1.61), (1.945, 1.797, 2.05), (1.635, 1.797, 2.05)],
        M["avatar"], interact="frame_avatar")

# porta-retrato com sua foto (seção esquerda, embaixo)
ph = Part("photo_frame")
ph.box(-0.2, -0.05, 1.7, 1.72, 1.58, 1.78, M["frame"], bev=0.004, M=rot_about((-0.125, 1.71, 1.58), R(-8), "X"))
ph.finish(interact="frame_photo")
picture("photo_frame_art", [(-0.188, 1.697, 1.592), (-0.062, 1.697, 1.592), (-0.062, 1.725, 1.766), (-0.188, 1.725, 1.766)],
        M["photo"], interact="frame_photo")

# ============================================================ parede esquerda: ar-condicionado e guitarras
ac = Part("air_conditioner")
x0, x1, y0, y1 = wall_box("left", -0.25, 0.75, 0.0, 0.21)
ac.box(x0, x1, y0, y1, 2.2, 2.52, M["ac"], bev=0.04, seg=3)
x0, x1, y0, y1 = wall_box("left", -0.2, 0.7, 0.19, 0.215)
ac.box(x0, x1, y0, y1, 2.215, 2.245, M["matte"], bev=0.006)
x0, x1, y0, y1 = wall_box("left", 0.62, 0.66, 0.205, 0.213)
ac.box(x0, x1, y0, y1, 2.27, 2.285, M["ac_led"], bev=0.002)
ac.finish(interact="ac")

LP = [(0, 0), (7, 0.6), (12.5, 3.2), (15.8, 8), (16.6, 14), (15.6, 19.5), (13, 23.5), (11.6, 27), (12.2, 31.5), (11.6, 36),
      (9.6, 40), (7.6, 42.4), (6.4, 42), (5.2, 38.8), (3.6, 35.8), (2.8, 36), (2.8, 44), (-2.8, 44), (-6.8, 43.2),
      (-10.6, 40.6), (-12.8, 36.6), (-13.2, 31.8), (-12, 27.2), (-13.4, 23.2), (-15.9, 19.2), (-16.6, 14), (-15.8, 8),
      (-12.5, 3.2), (-7, 0.6)]
STRAT = [(0, 0), (8, 0.8), (13, 3.6), (15.6, 8.5), (15.8, 14), (13.8, 19), (11.2, 22.5), (10.8, 26), (12, 30.5), (12, 35),
         (10, 38.5), (8, 39.4), (6.2, 37.5), (4.6, 33.5), (2.8, 32.5), (-2.8, 32.5), (-4.8, 34.5), (-7, 39), (-9, 42.5),
         (-11.2, 43), (-12.6, 40), (-13, 35), (-12, 30), (-11, 26), (-11.8, 22.6), (-14.2, 19), (-15.8, 14), (-15.6, 8.5),
         (-13, 3.6), (-8, 0.8)]


def guitar(name, kind, u, hook_z=1.9):
    p = Part(name)
    lp = kind == "lp"
    depth = 0.05 if lp else 0.045
    body = [(x / 100, y / 100) for x, y in smooth_closed(LP if lp else STRAT, 4)]
    p.slab(body, depth, M["lp"] if lp else M["sunburst"], bev=0.007)
    top = depth
    neck_y0 = 0.36 if lp else 0.3
    p.box(-0.024, 0.024, neck_y0, 0.875, top - 0.028, top - 0.004, M["maple"] if not lp else M["rosewood"], bev=0.006)
    p.box(-0.025, 0.025, neck_y0 + 0.04, 0.872, top - 0.004, top + 0.004, M["rosewood"] if lp else M["maple"], bev=0.002)
    y = 0.872
    scale = 0.86
    for _ in range(20):                                     # trastes
        y -= (0.872 - 0.12) * 0.0561 * scale
        scale *= 0.944
        if y < neck_y0 + 0.05:
            break
        p.box(-0.025, 0.025, y - 0.0012, y + 0.0012, top + 0.004, top + 0.006, M["chrome"])
    head = [(-0.024, 0), (0.024, 0), (0.046, 0.08), (0.043, 0.17), (0, 0.19), (-0.043, 0.17), (-0.046, 0.08)] if lp else \
        [(-0.024, 0), (0.024, 0), (0.028, 0.05), (0.03, 0.16), (0.05, 0.195), (0.034, 0.215), (-0.018, 0.2), (-0.03, 0.12),
         (-0.026, 0.04)]
    p.slab(head, 0.016, M["lp"] if lp else M["maple"], bev=0.003, M=Matrix.Translation((0, 0.875, top - 0.024)))
    for i in range(6):
        if lp:
            sx = -0.05 if i < 3 else 0.05
            sy = 0.875 + 0.04 + (i % 3) * 0.05
        else:
            sx, sy = -0.034, 0.875 + 0.03 + i * 0.027
        p.cyl((sx, sy, top - 0.016), 0.006, 0.03, M["chrome"], seg=10, axis="X")
    if lp:
        for py in (0.13, 0.27):
            p.box(-0.036, 0.036, py - 0.02, py + 0.02, top, top + 0.012, M["cream"], bev=0.003)
        p.box(-0.04, 0.04, 0.085, 0.095, top, top + 0.012, M["chrome"], bev=0.002)
        p.box(-0.038, 0.038, 0.19, 0.2, top, top + 0.014, M["chrome"], bev=0.002)
        for kx, ky in ((0.085, 0.06), (0.115, 0.1), (0.06, 0.1), (0.09, 0.14)):
            p.cyl((kx, ky, top + 0.008), 0.011, 0.016, M["gold"], seg=14)
    else:
        guard = [(x / 100, y / 100) for x, y in smooth_closed(
            [(-12, 8), (-4, 5), (6, 6), (11, 10), (10, 18), (6, 25), (4, 33), (-3.5, 34), (-8, 30), (-11, 22), (-12, 14)], 3)]
        p.slab(guard, 0.002, M["pickguard"], M=Matrix.Translation((0, 0, top)))
        for py in (0.13, 0.2, 0.27):
            p.box(-0.035, 0.035, py - 0.009, py + 0.009, top + 0.002, top + 0.01, M["pickguard"], bev=0.003)
        p.box(-0.04, 0.04, 0.07, 0.1, top, top + 0.005, M["chrome"], bev=0.002)
        for kx, ky in ((0.075, 0.085), (0.09, 0.12), (0.1, 0.155)):
            p.cyl((kx, ky, top + 0.008), 0.01, 0.014, M["pickguard"], seg=14)
    for i in range(6):                                      # cordas
        sx = -0.019 + i * 0.0076
        p.box(sx - 0.0005, sx + 0.0005, 0.09, 0.875, top + 0.007, top + 0.008, M["chrome"])
    # orientação: x local -> Y do mundo, y local -> Z, z local -> +X (para dentro do quarto)
    rot = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    base = Vector((X0 + 0.035, u, hook_z - 0.875))
    bmesh.ops.transform(p.bm, matrix=Matrix.Translation(base) @ rot, verts=p.bm.verts[:])
    # suporte de parede
    x0_, x1_, y0_, y1_ = wall_box("left", u - 0.035, u + 0.035, 0.0, 0.012)
    p.box(x0_, x1_, y0_, y1_, hook_z - 0.03, hook_z + 0.04, M["matte"], bev=0.003)
    for sgn in (-1, 1):
        p.cyl((X0 + 0.045, u + sgn * 0.03, hook_z - 0.005), 0.005, 0.07, M["matte"], seg=10, axis="X")
    return p.finish(interact=name, origin=(X0 + 0.06, u, hook_z - 0.6), wall="left")


guitar("guitar_lp", "lp", 0.0)
guitar("guitar_strat", "strat", 0.62)

# ============================================================ cadeira gamer (grupo móvel)
CX, CY = 0.68, 0.93
ch = Part("chair_main")
for k in range(5):
    a = R(90 + k * 72)
    rotm = rot_about((CX, CY, 0), a, "Z")
    ch.box(CX + 0.03, CX + 0.3, CY - 0.02, CY + 0.02, 0.065, 0.1, M["black"], bev=0.01, M=rotm)
    tip = rotm @ Vector((CX + 0.29, CY, 0.0))
    ch.sphere((tip.x, tip.y, 0.032), (0.03, 0.03, 0.03), M["matte"], u=12, v=8)
ch.cyl((CX, CY, 0.09), 0.05, 0.05, M["black"], seg=20)
ch.cyl((CX, CY, 0.26), 0.022, 0.3, M["chrome"], seg=16)
ch.cyl((CX, CY, 0.2), 0.032, 0.14, M["black"], seg=16, r2=0.026)
ch.box(CX - 0.12, CX + 0.12, CY - 0.12, CY + 0.12, 0.38, 0.42, M["black"], bev=0.01)
ch.box(CX - 0.25, CX + 0.25, CY - 0.24, CY + 0.22, 0.42, 0.52, M["chair"], bev=0.045, seg=3)
for sgn in (-1, 1):
    ch.box(CX + sgn * 0.25 - 0.05, CX + sgn * 0.25 + 0.05, CY - 0.24, CY + 0.22, 0.45, 0.56, M["chair"], bev=0.04, seg=3)
back = rot_about((CX, CY - 0.2, 0.5), R(12), "X")   # reclina para TRÁS (-Y)
ch.box(CX - 0.24, CX + 0.24, CY - 0.28, CY - 0.18, 0.5, 1.32, M["chair"], bev=0.045, seg=3, M=back)
for sgn in (-1, 1):
    ch.box(CX + sgn * 0.24 - 0.05, CX + sgn * 0.24 + 0.05, CY - 0.3, CY - 0.16, 0.55, 1.12, M["chair"], bev=0.04, seg=3, M=back)
ch.box(CX - 0.14, CX + 0.14, CY - 0.18, CY - 0.1, 1.12, 1.26, M["chair"], bev=0.04, seg=3, M=back)   # almofada
for sgn in (-1, 1):
    ch.box(CX + sgn * 0.29 - 0.015, CX + sgn * 0.29 + 0.015, CY - 0.08, CY - 0.04, 0.42, 0.68, M["black"], bev=0.008)
    ch.box(CX + sgn * 0.29 - 0.04, CX + sgn * 0.29 + 0.04, CY - 0.17, CY + 0.12, 0.68, 0.71, M["black"], bev=0.012)
ch.finish(origin=(CX, CY, 0.0), bake_group="chair")

# ============================================================ parede direita: porta
door = Part("door")
x0, x1, y0, y1 = wall_box("right", -1.45, -0.6, 0.0, 0.04)
door.box(x0, x1, y0, y1, 0.0, 2.05, M["door"], bev=0.004)
for a, b, c, d in ((-1.52, -1.45, 0.0, 2.12), (-0.6, -0.53, 0.0, 2.12), (-1.52, -0.53, 2.05, 2.12)):
    x0, x1, y0, y1 = wall_box("right", a, b, 0.0, 0.02)
    door.box(x0, x1, y0, y1, c, d, M["white"], bev=0.004)
x0, x1, y0, y1 = wall_box("right", -0.75, -0.62, 0.04, 0.06)
door.box(x0, x1, y0, y1, 1.0, 1.02, M["chrome"], bev=0.004)
x0, x1, y0, y1 = wall_box("right", -0.4, -0.32, 0.0, 0.012)
door.box(x0, x1, y0, y1, 1.15, 1.23, M["white"], bev=0.004)                                # interruptor
door.finish(interact="door", wall="right")

# ============================================================ luzes que só existem no bake / prévia
world = bpy.data.worlds.new("night")
scene.world = world
try:
    world.use_nodes = True
except Exception:
    pass
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = rgba("#0a1030")
bg.inputs["Strength"].default_value = 0.3


def light(name, kind, loc, energy, color, size=0.05, rot=None, spot=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = lin(color)
    if kind == "AREA":
        ld.size = size[0]
        ld.shape = "RECTANGLE"
        ld.size_y = size[1]
    elif kind in ("POINT", "SPOT"):
        ld.shadow_soft_size = size
    if spot:
        ld.spot_size = spot
        ld.spot_blend = 0.6
    o = bpy.data.objects.new(name, ld)
    o.location = loc
    if rot:
        o.rotation_euler = rot
    COL.objects.link(o)
    return o


light("L_spot_frame", "SPOT", (1.79, 1.72, 2.06), 6.0, "#ffbf75", 0.02, rot=(R(18), 0, 0), spot=R(75))
light("L_window_left", "AREA", (X0 + 0.12, -1.13, 1.55), 6.0, "#7d9bff", (0.8, 1.0), rot=(0, R(-90), 0))
light("L_window_back", "AREA", (-1.6, Y1 - 0.12, 1.55), 6.0, "#7d9bff", (0.7, 1.0), rot=(R(-90), 0, 0))

# ============================================================ colisores e marcadores
collider("COLX_bed", -2.1, -0.04, -1.9, -0.36, 0.0, 0.7)
collider("COLX_desk", -0.64, 2.1, 1.18, 1.9, 0.0, 0.78)
collider("COLX_guitars", X0, X0 + 0.13, -0.25, 0.87, 0.95, 2.1)
collider("COLX_sill_back", -2.05, -1.15, Y1 - 0.13, Y1, 0.9, 1.0)
collider("COLX_floor", X0 - T, X1 + T, Y0 - T, Y1 + T, -0.2, 0.0)
collider("COLX_wall_back", X0 - T, X1 + T, Y1, Y1 + T, 0, H)
collider("COLX_wall_front", X0 - T, X1 + T, Y0 - T, Y0, 0, H)
collider("COLX_wall_left", X0 - T, X0, Y0, Y1, 0, H)
collider("COLX_wall_right", X1, X1 + T, Y0, Y1, 0, H)

marker("SPAWN", -0.95, 1.0)
marker("SEAT_chair", CX, CY)
marker("POI_computer", 0.68, 1.4, 0.9)
marker("CAM_monitor", 0.68, 1.12, 1.09)
marker("CAM_monitor_target", 0.68, 1.635, 1.09)
marker("CAM_home", 1.55, -3.35, 2.2)
marker("CAM_home_target", -0.35, 0.55, 1.05)
ANCHORS = {
    "guitar_lp": (-1.45, 0.02), "guitar_strat": (-1.45, 0.6), "frame_avatar": (1.78, 0.72), "books": (1.12, 0.72),
    "helmets": (0.3, 0.75), "trophy": (1.7, 0.75), "pc_tower": (1.32, 0.78), "window": (-1.55, 1.05),
    "bed": (0.12, -1.05), "ac": (-1.4, 0.25), "door": (1.55, -1.02),
}
for k, (x, y) in ANCHORS.items():
    marker(f"ANCHOR_{k}", x, y)

# ============================================================ render / bake


def setup_cycles(samples):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    device = "CPU"
    for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                device = kind
                break
        except Exception:
            continue
    scene.cycles.device = "GPU" if device != "CPU" else "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.view_settings.view_transform = "AgX"
    for look in ("AgX - Medium High Contrast", "AgX - Base Contrast", "None"):
        try:
            scene.view_settings.look = look
            break
        except Exception:
            continue
    scene.view_settings.exposure = EXPOSURE
    print("DEVICE", device)
    return device


def camera_at(name, loc, target, lens=20):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.clip_start = 0.05
    o = bpy.data.objects.new(name, cd)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    COL.objects.link(o)
    return o


def preview():
    setup_cycles(96)
    for o in bpy.data.objects:
        if o.name in ("WALL_front", "trim_front", "LED_front") or o.get("wall") == "front":
            o.visible_camera = False
    scene.render.resolution_x, scene.render.resolution_y = 1100, 880
    shots = {
        "hero": ((1.65, -3.6, 2.25), (-0.3, 0.6, 1.0), 22),
        "desk": ((0.95, -0.2, 1.45), (0.55, 1.7, 1.25), 22),
        "left": ((1.2, 0.4, 1.6), (-2.1, -0.2, 1.4), 18),
    }
    only = os.environ.get("ROOM_SHOTS", "hero,desk,left").split(",")
    for key in only:
        loc, tgt, lens = shots[key]
        scene.camera = camera_at(f"cam_{key}", loc, tgt, lens)
        scene.render.filepath = os.path.join(PREVIEW_DIR, f"room_{key}.png")
        bpy.ops.render.render(write_still=True)
        print("PREVIEW", scene.render.filepath)


import time
_T0 = time.time()


def log(msg):
    print(f"[{time.time() - _T0:7.1f}s] {msg}", flush=True)


def select_only(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def bake_group_of(o):
    if o.type != "MESH" or o.name.startswith(("SCREEN_", "COLX_")):
        return None
    return o.get("bake_group", "props")


GROUP_SIZE = {"room": 4096, "props": 4096, "chair": 1024}
# Resolução relativa no atlas: o que a câmera vê de perto ganha mais pixels, o que é repetitivo, menos.
UV_WEIGHTS = {"WINDOW_": 0.35, "keyboard": 0.45, "books": 0.65, "plant_": 0.5, "trim_": 0.5, "LED_": 0.4,
              "guitar_": 1.7, "frame_avatar": 1.6, "photo_frame": 1.4, "helmets": 1.3, "FLOOR": 1.25}


def uv_weight(name):
    return next((v for k, v in UV_WEIGHTS.items() if name.startswith(k)), 1.0)


def prepare(group, objs):
    size = GROUP_SIZE[group]
    img = bpy.data.images.new(f"bake_{group}", size, size, alpha=False, float_buffer=True)
    copies = {}
    for o in objs:
        for slot in o.material_slots:
            m = slot.material
            if m.name not in copies:
                c = m.copy()
                c.name = f"{m.name}__{group}"
                n = c.node_tree.nodes.new("ShaderNodeTexImage")
                n.image = img
                n.name = "BAKE_TARGET"
                c.node_tree.nodes.active = n
                copies[m.name] = c
            slot.material = copies[m.name]
        uv = o.data.uv_layers.new(name="bake")
        o.data.uv_layers.active = uv
    select_only(objs)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=R(62), island_margin=0.0, area_weight=0.0, correct_aspect=True,
                             scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        k = uv_weight(o.name)
        if k != 1.0:
            for d in o.data.uv_layers["bake"].data:
                d.uv = d.uv * k
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    log(f"  {group}: smart project ok")
    try:
        bpy.ops.uv.pack_islands(rotate=True, margin=0.0025, shape_method="AABB")
    except TypeError:
        bpy.ops.uv.pack_islands(rotate=True, margin=0.0025)
    bpy.ops.object.mode_set(mode="OBJECT")
    log(f"  {group}: pack ok ({len(objs)} objetos)")
    # Cópia unida só para o bake: um único objeto por grupo deixa o bake muitas vezes mais rápido.
    select_only(objs)
    bpy.ops.object.duplicate()
    bpy.ops.object.join()
    proxy = bpy.context.view_layer.objects.active
    proxy.name = f"__bake_{group}"
    proxy.hide_render = False
    for o in objs:
        o.hide_render = True
    return img, proxy


def save_variant(img, path_base):
    s = scene.render.image_settings
    s.file_format = "WEBP"
    s.quality = 88
    s.color_mode = "RGB"
    img.save_render(path_base + ".webp", scene=scene)
    # versão 2048 para celular: reabre o arquivo já convertido (sRGB) e só reduz
    small = bpy.data.images.load(path_base + ".webp")
    small.scale(img.size[0] // 2, img.size[1] // 2)
    small.filepath_raw = path_base + "_2k.webp"
    small.file_format = "WEBP"
    try:
        small.save(quality=86)
    except TypeError:
        small.save()
    bpy.data.images.remove(small)


def bake():
    samples = int(os.environ.get("ROOM_BAKE_SAMPLES", "512"))
    setup_cycles(samples)
    scene.render.bake.margin = 8
    tex_dir = os.path.join(ROOT, "public", "textures", "room")
    os.makedirs(tex_dir, exist_ok=True)
    groups = {}
    for o in list(bpy.data.objects):
        g = bake_group_of(o)
        if g:
            groups.setdefault(g, []).append(o)
    prepared = {g: prepare(g, objs) for g, objs in groups.items()}
    for g, objs in groups.items():
        for o in objs:
            o.hide_render = True
    for _, proxy in prepared.values():
        proxy.hide_render = False
    variants = os.environ.get("ROOM_VARIANTS", ",".join(VARIANTS)).split(",")
    for variant in variants:
        set_led(VARIANTS[variant])
        for g, (img, proxy) in prepared.items():
            select_only([proxy])
            bpy.ops.object.bake(type="COMBINED", margin=8, use_clear=True)
            save_variant(img, os.path.join(tex_dir, f"{g}_{variant}"))
            log(f"BAKED {g} {variant}")
    set_led(VARIANTS["purple"])
    for _, proxy in prepared.values():
        bpy.data.objects.remove(proxy)
    for objs in groups.values():
        for o in objs:
            o.hide_render = False

    os.makedirs(os.path.join(ROOT, "art"), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "art", "isaac_room.blend"), copy=True)

    # exportação: materiais simples (o three.js aplica as texturas baked) e só a UV do bake
    for g, objs in groups.items():
        baked = bpy.data.materials.new(f"BAKED_{g}")
        for o in objs:
            o.data.materials.clear()
            o.data.materials.append(baked)
            for poly in o.data.polygons:
                poly.material_index = 0
            for uv in [u for u in o.data.uv_layers if u.name != "bake"]:
                o.data.uv_layers.remove(uv)
    for o in bpy.data.objects:
        if o.name.startswith("SCREEN_") or o.name.startswith("COLX_"):
            o.data.materials.clear()
            o.data.materials.append(bpy.data.materials.new(f"LIVE_{o.name}"))
    for o in [o for o in bpy.data.objects if o.type in ("LIGHT", "CAMERA")]:
        bpy.data.objects.remove(o)
    out = os.path.join(ROOT, "public", "models", "room.glb")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True, export_apply=True, export_extras=True,
                              export_lights=False, export_cameras=False, export_image_format="NONE")
    print("ROOM_OK", out)


if MODE == "bake":
    bake()
else:
    preview()
    print("ROOM_OK preview")
