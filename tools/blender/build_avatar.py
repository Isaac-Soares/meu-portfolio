"""Avatar do Isaac em estilo Funko Pop: camisa social preta, óculos, cabelo preto, pele parda.

Modela, cria o esqueleto, anima e exporta public/models/isaac.glb.
Uso: node tools/blender/run-avatar.mjs [pasta das prévias]

Medidas em metros. Nos helpers, o ponto é (x, f, z): x = esquerda dele, f = frente, z = altura.
No Blender a frente é -Y, que vira +Z no three.js. As animações são calculadas em código: o pé de
apoio anda para trás na velocidade do passo, por isso não escorrega no site (ver WALK e RUN).
"""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Matrix, Quaternion, noise
from mathutils.bvhtree import BVHTree

ROOT, PREVIEWS = sys.argv[sys.argv.index("--") + 1:][:2]
FPS = 30
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)


def V(x, f, z):
    return Vector((x, -f, z))


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


# ---------------------------------------------------------------- materiais
def material(name, hexa, rough, metal=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    rgb = [int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    b.inputs["Base Color"].default_value = (*lin, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        m.surface_render_method = "BLENDED"
    return m


MATS = {
    "skin": material("skin", "#b27c54", 0.62),
    "lips": material("lips", "#8d5142", 0.55),
    "hair": material("hair", "#0c0b0e", 0.6),
    "fade": material("fade", "#1c1311", 0.85),
    "ear": material("ear", "#96633f", 0.65),
    "shirt": material("shirt", "#17181d", 0.66),
    "trim": material("trim", "#22242b", 0.6),
    "button": material("button", "#4b4e59", 0.3),
    "trousers": material("trousers", "#101116", 0.75),
    "leather": material("leather", "#0a0a0c", 0.28),
    "metal": material("metal", "#a9acb6", 0.3, 0.9),
    "frame": material("frame", "#0b0b10", 0.25),
    "lens": material("lens", "#c9d6ff", 0.08, 0, 0.05),
    "eye": material("eye", "#efece6", 0.3),
    "iris": material("iris", "#3b2214", 0.3),
    "pupil": material("pupil", "#050404", 0.15),
    "glint": material("glint", "#ffffff", 0.2),
}
MAT_IDS = {k: i for i, k in enumerate(MATS)}

# ---------------------------------------------------------------- malha
VERTS, FACES, FMATS, WEIGHTS = [], [], [], []
WARP = None  # proporção aplicada às peças do corpo (ver "proporção")


def add(verts, faces, mat, weight):
    """weight: nome do osso, ou função ponto -> {osso: peso}."""
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    base = len(VERTS)
    for v in bm.verts:
        VERTS.append(WARP(v.co) if WARP else v.co.copy())
        WEIGHTS.append({weight: 1.0} if isinstance(weight, str) else weight(v.co))
    bm.verts.index_update()
    for f in bm.faces:
        FACES.append([base + v.index for v in f.verts])
        FMATS.append(MAT_IDS[mat])
    bm.free()


def catmull(rows, n):
    """Interpola linhas numéricas (listas de mesmo tamanho) com n passos por trecho."""
    out = []
    for i in range(len(rows) - 1):
        p0, p1, p2, p3 = rows[max(i - 1, 0)], rows[i], rows[i + 1], rows[min(i + 2, len(rows) - 1)]
        for k in range(n):
            t = k / n
            out.append([0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                        for a, b, c, d in zip(p0, p1, p2, p3)])
    out.append(list(rows[-1]))
    return out


def loft(rows, side, seg=20, steps=4, power=2.0):
    """Tubo por seções (x, f, z, raio_lateral, raio_outro). `side` = direção do raio_lateral."""
    rows = catmull(rows, steps)
    side = V(*side)
    pts = [V(*r[:3]) for r in rows]
    verts, faces = [], []
    for i, r in enumerate(rows):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        s = (side - t * side.dot(t)).normalized()
        u = t.cross(s)
        for k in range(seg):
            a = 2 * math.pi * k / seg
            c, d = math.cos(a), math.sin(a)
            c, d = (math.copysign(abs(q) ** (2 / power), q) for q in (c, d))
            verts.append(pts[i] + s * c * max(r[3], 1e-4) + u * d * max(r[4], 1e-4))
    n = len(rows)
    for i in range(n - 1):
        for k in range(seg):
            j = (k + 1) % seg
            faces.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
    for ring, p in ((0, pts[0]), (n - 1, pts[-1])):
        verts.append(p)
        faces += [(ring * seg + k, ring * seg + (k + 1) % seg, len(verts) - 1) for k in range(seg)]
    return verts, faces


def tube(points, r, seg=8, closed=False):
    """Tubo fino por pontos (x, f, z)."""
    pts = [V(*p) for p in points]
    n = len(pts)
    verts, faces = [], []
    for i, p in enumerate(pts):
        a, b = (pts[i - 1], pts[(i + 1) % n]) if closed else (pts[max(i - 1, 0)], pts[min(i + 1, n - 1)])
        t = (b - a).normalized()
        ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((0, 0, 1))
        s = (ref - t * ref.dot(t)).normalized()
        u = t.cross(s)
        rr = r[i] if isinstance(r, (list, tuple)) else r
        verts += [p + (s * math.cos(2 * math.pi * k / seg) + u * math.sin(2 * math.pi * k / seg)) * rr for k in range(seg)]
    for i in range(n if closed else n - 1):
        for k in range(seg):
            j, m = (k + 1) % seg, (i + 1) % n
            faces.append((i * seg + k, i * seg + j, m * seg + j, m * seg + k))
    if not closed:
        faces += [tuple(range(seg)), tuple((n - 1) * seg + k for k in range(seg))]
    return verts, faces


def ellipsoid(c, r, rot=(0, 0, 0), seg=20, rings=12):
    from mathutils import Euler
    m = Euler(rot).to_matrix()
    verts, faces = [], []
    for i in range(rings + 1):
        a = math.pi * i / rings
        for k in range(seg):
            b = 2 * math.pi * k / seg
            p = Vector((math.sin(a) * math.cos(b) * r[0], math.sin(a) * math.sin(b) * r[1], math.cos(a) * r[2]))
            verts.append(V(*c) + m @ p)
    for i in range(rings):
        for k in range(seg):
            j = (k + 1) % seg
            faces.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    bm.verts.index_update()
    out = [v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return out


def sheet(fn, nu, nv, thick=0.003):
    """Superfície fn(u, v) -> (x, f, z), com espessura."""
    grid = [[V(*fn(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    front, back = [], []
    for i in range(nu + 1):
        for j in range(nv + 1):
            du = grid[min(i + 1, nu)][j] - grid[max(i - 1, 0)][j]
            dv = grid[i][min(j + 1, nv)] - grid[i][max(j - 1, 0)]
            n = du.cross(dv).normalized() * thick / 2
            front.append(grid[i][j] + n)
            back.append(grid[i][j] - n)
    w, off = nv + 1, len(front)
    faces = []
    for i in range(nu):
        for j in range(nv):
            a, b, c, d = i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j
            faces += [(a, b, c, d), (off + d, off + c, off + b, off + a)]
    rim = [i * w for i in range(nu + 1)] + [nu * w + j for j in range(1, w)] + \
          [i * w + nv for i in range(nu - 1, -1, -1)] + [j for j in range(nv - 1, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        faces.append((a, b, off + b, off + a))
    return front + back, faces


# ---------------------------------------------------------------- medidas humanas (o corpo é modelado nelas)
HIP, KNEE, ANKLE = 0.87, 0.475, 0.09
LEG_X = 0.082
ARM_OUT = math.radians(16)
SHOULDER = (0.146, 0.0, 1.150)
UPPER, FORE = 0.262, 0.236


def along(l):
    """Ponto a `l` metros do ombro, descendo pelo braço esquerdo."""
    return (SHOULDER[0] + math.sin(ARM_OUT) * l, 0.0, SHOULDER[2] - math.cos(ARM_OUT) * l)


# ---------------------------------------------------------------- proporção: humano -> Funko
# Pernas e braços curtos e grossos, tronco compacto. Pesos e detalhes são calculados nas medidas
# humanas; só a posição final passa por estas funções (malha e ossos usam as mesmas).
HIP_Z, ANKLE_Z, LEG_K, BODY_K = 0.558, 0.105, 0.581, 1.127


def body_z(z):
    return HIP_Z + (z - HIP) * (BODY_K if z > HIP else LEG_K)


def torso_p(p):
    return Vector((p.x * 1.2, p.y * 1.25, body_z(p.z)))


def leg_p(p):
    s = math.copysign(1, p.x)
    return Vector((LEG_X * 1.2 * s + (p.x - LEG_X * s) * 1.2, p.y * 1.2, body_z(p.z)))


def foot_p(p):
    s = math.copysign(1, p.x)
    return Vector((LEG_X * 1.2 * s + (p.x - LEG_X * s) * 1.32, p.y * 1.25, p.z * ANKLE_Z / ANKLE))


def arm_p(p):
    s = math.copysign(1, p.x)
    top = V(SHOULDER[0] * s, *SHOULDER[1:])
    axis = Vector((math.sin(ARM_OUT) * s, 0, -math.cos(ARM_OUT)))
    l = (p - top).dot(axis)
    wrist = UPPER + FORE
    l2 = l * 0.70 if l < wrist else wrist * 0.70 + (l - wrist) * 1.05
    return torso_p(top) + axis * (l2 if l > 0 else l) + (p - top - axis * l) * 1.18


# ---------------------------------------------------------------- esqueleto (posição de repouso)
BONES = [  # nome, pai, cabeça, cauda
    ("Root", None, (0, 0, 0), (0, 0.15, 0)),
    ("Hips", "Root", (0, 0, 0.88), (0, 0, 0.96)),
    ("Spine", "Hips", (0, 0, 0.96), (0, 0, 1.06)),
    ("Chest", "Spine", (0, 0, 1.06), (0, 0, 1.235)),
    ("Neck", "Chest", (0, 0, 1.235), (0, 0, 1.25)),
    ("Head", "Neck", (0, 0, 1.25), (0, 0, 1.40)),
    ("Eyes", "Head", (0, 0.2, 1.224), (0, 0.26, 1.224)),  # já na proporção final
]
for s, k in ((1, ".L"), (-1, ".R")):
    m = lambda p: (p[0] * s, p[1], p[2])
    BONES += [
        ("UpperArm" + k, "Chest", m(SHOULDER), m(along(UPPER))),
        ("LowerArm" + k, "UpperArm" + k, m(along(UPPER)), m(along(UPPER + FORE))),
        ("Hand" + k, "LowerArm" + k, m(along(UPPER + FORE)), m(along(UPPER + FORE + 0.09))),
        ("UpperLeg" + k, "Hips", (LEG_X * s, 0, HIP), (LEG_X * s, 0, KNEE)),
        ("LowerLeg" + k, "UpperLeg" + k, (LEG_X * s, 0, KNEE), (LEG_X * s, 0, ANKLE)),
        ("Foot" + k, "LowerLeg" + k, (LEG_X * s, 0, ANKLE), (LEG_X * s, 0.12, 0.03)),
    ]


def torso_w(p):
    a, b = smooth(0.92, 1.0, p.z), smooth(1.02, 1.12, p.z)
    return {"Hips": 1 - a, "Spine": a * (1 - b), "Chest": a * b}


def chain_w(names, at, soft):
    """Pesos suaves numa junta: distância ao longo do membro medida em `at(p)`."""
    def w(p):
        t = smooth(-soft, soft, at(p))
        return {names[0]: 1 - t, names[1]: t}
    return w


def bone_p(name, p):
    v = V(*p)
    if name in ("Root", "Eyes"):
        return v
    part = name.split(".")[0]
    return {"UpperLeg": leg_p, "LowerLeg": leg_p, "Foot": foot_p, "UpperArm": arm_p, "LowerArm": arm_p, "Hand": arm_p}.get(part, torso_p)(v)


# medidas finais, usadas nas animações
HIP2, KNEE2 = body_z(HIP), body_z(KNEE)
THIGH, SHIN = HIP2 - KNEE2, KNEE2 - ANKLE_Z

# ---------------------------------------------------------------- tronco e camisa
WARP = torso_p
TORSO = [  # x, f, z, meia-largura, meia-profundidade
    (0, 0.004, 0.885, 0.118, 0.088), (0, 0.006, 0.93, 0.122, 0.090), (0, 0.008, 0.98, 0.124, 0.089),
    (0, 0.008, 1.05, 0.136, 0.096), (0, 0.006, 1.11, 0.150, 0.100), (0, 0.000, 1.162, 0.156, 0.090),
    (0, -0.004, 1.200, 0.132, 0.076), (0, -0.004, 1.227, 0.090, 0.064), (0, -0.002, 1.240, 0.055, 0.050),
]
tv, tf = loft(TORSO, (1, 0, 0), seg=40, steps=5, power=2.35)
add(tv, tf, "shirt", torso_w)
TORSO_BVH = BVHTree.FromPolygons(tv, tf)


def hit(bvh, x, z, default=0.05):
    """Profundidade da frente da superfície em (x, z)."""
    p = bvh.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))[0]
    return -p.y if p else default


chest = lambda x, z: hit(TORSO_BVH, x, z)
add(*loft([(0, -0.012, 1.15, 0.05, 0.05), (0, -0.008, 1.24, 0.052, 0.054), (0, -0.002, 1.30, 0.050, 0.054),
           (0, 0.0, 1.36, 0.054, 0.058)], (1, 0, 0), 24), "skin", lambda p: {"Chest": 1 - smooth(1.2, 1.27, p.z), "Neck": smooth(1.2, 1.27, p.z)})

V_TIP = 1.125  # até onde a camisa está aberta (1º botão solto, como na foto)


def v_neck(u, v):
    z = lerp(V_TIP, 1.252, v)
    x = (u * 2 - 1) * (0.002 + (z - V_TIP) * 0.40)
    return x, lerp(chest(x, min(z, 1.205)) + 0.0015, 0.048 - 6 * x * x, smooth(1.200, 1.250, z)) + 0.003 * smooth(1.2, 1.22, z), z


add(*sheet(v_neck, 8, 10, 0.004), "skin", "Chest")
for s in (1, -1):  # borda da abertura
    add(*sheet(lambda u, v, s=s: ((lambda z: ((0.003 + (z - V_TIP) * 0.40 + (u - 0.3) * 0.016) * s,
                                             chest((0.003 + (z - V_TIP) * 0.40) * s, min(z, 1.222)) + 0.005, z))(lerp(V_TIP - 0.004, 1.225, v))),
               3, 10, 0.004), "trim", "Chest")
add(*sheet(lambda u, v: ((u * 2 - 1) * 0.0145, chest((u * 2 - 1) * 0.0145, lerp(0.915, V_TIP + 0.004, v)) + 0.003, lerp(0.915, V_TIP + 0.004, v)),
           4, 24, 0.005), "trim", torso_w)
for z in (1.108, 1.062, 1.016, 0.970):
    f = chest(0, z) + 0.006
    add(*loft([(0, f - 0.002, z, 0.0095, 0.0095), (0, f + 0.0030, z, 0.0095, 0.0095), (0, f + 0.0042, z, 0.0072, 0.0072)], (1, 0, 0), 14, 1), "button", torso_w)


def collar(s):
    def fn(u, v):
        a = math.radians(lerp(180, 24, u))
        k = (1 + math.cos(a)) / 2
        top = Vector((0.063 * math.sin(a), 0.062 * math.cos(a) - 0.004, 1.276 - 0.036 * k * k))
        low = Vector((0.086 * math.sin(a), 0.080 * math.cos(a) - 0.004, 1.232))
        tip = Vector((0.070, chest(0.070, 1.140) + 0.010, 1.140))
        low = low.lerp(tip, smooth(0.45, 1, u))
        p = top.lerp(low, v)
        p.y += 0.007 * math.sin(math.pi * v) * k
        p.y = max(p.y, chest(p.x, min(p.z, 1.222)) + 0.007) if u > 0.6 else p.y
        return p.x * s, p.y, p.z
    return fn


for s in (1, -1):
    add(*sheet(collar(s), 22, 6, 0.005), "shirt", "Chest")
    add(*tube([collar(s)(u / 22, 1) for u in range(23)] + [collar(s)(1, 1 - v / 6) for v in range(1, 7)], 0.0028, 6), "trim", "Chest")

# ---------------------------------------------------------------- braços, mangas dobradas e mãos
WARP = arm_p
for s, k in ((1, ".L"), (-1, ".R")):
    def at(l, s=s):
        x, f, z = along(l)
        return x * s, f, z

    axis = (V(*at(1)) - V(*at(0))).normalized()
    dist = lambda p, s=s, axis=axis: (p - V(*at(0))).dot(axis)
    elbow = chain_w(("UpperArm" + k, "LowerArm" + k), lambda p, d=dist: d(p) - UPPER, 0.045)

    def sleeve_w(p, d=dist, e=elbow, k=k):
        c = 1 - smooth(-0.05, 0.03, d(p))
        w = {b: v * (1 - c) for b, v in e(p).items()}
        w["Chest"] = c * 0.6
        w["UpperArm" + k] = w.get("UpperArm" + k, 0) + c * 0.4
        return w

    add(*loft([(*at(-0.045), 0.010, 0.012), (*at(-0.034), 0.031, 0.036), (*at(-0.005), 0.048, 0.056), (*at(0.05), 0.053, 0.057), (*at(0.15), 0.048, 0.051),
               (*at(UPPER), 0.044, 0.046), (*at(UPPER + 0.06), 0.043, 0.045), (*at(UPPER + 0.09), 0.042, 0.044)], (1, 0, 0), 22), "shirt", sleeve_w)
    # dobra da manga, abaixo do cotovelo
    add(*loft([(*at(UPPER + 0.050), 0.044, 0.046), (*at(UPPER + 0.054), 0.049, 0.051), (*at(UPPER + 0.075), 0.051, 0.053), (*at(UPPER + 0.100), 0.050, 0.052),
               (*at(UPPER + 0.106), 0.046, 0.048), (*at(UPPER + 0.102), 0.036, 0.038)], (1, 0, 0), 22, 3), "trim", "LowerArm" + k)
    add(*loft([(*at(UPPER + 0.04), 0.038, 0.040), (*at(UPPER + 0.13), 0.034, 0.036), (*at(UPPER + FORE - 0.02), 0.024, 0.028), (*at(UPPER + FORE + 0.02), 0.021, 0.029)],
              (1, 0, 0), 18), "skin", chain_w(("LowerArm" + k, "Hand" + k), lambda p, d=dist: d(p) - UPPER - FORE, 0.02))
    W = UPPER + FORE
    hand = lambda l, f, side=0.0, s=s: (at(W + l)[0] - side * s, f, at(W + l)[2])  # side > 0 = para o corpo
    add(*loft([(*hand(-0.012, 0), 0.017, 0.022), (*hand(0.015, 0), 0.020, 0.033), (*hand(0.05, 0.001), 0.020, 0.039), (*hand(0.078, 0.001), 0.017, 0.037),
               (*hand(0.088, 0.001), 0.009, 0.028)], (1, 0, 0), 18), "skin", "Hand" + k)
    for f0, ln in ((0.028, 0.058), (0.010, 0.066), (-0.009, 0.062), (-0.026, 0.048)):
        add(*loft([(*hand(0.066, f0), 0.0100, 0.0100), (*hand(0.080 + ln * 0.35, f0 * 1.04, 0.003), 0.0100, 0.0102),
                   (*hand(0.080 + ln * 0.72, f0 * 1.02, 0.012), 0.0094, 0.0096), (*hand(0.080 + ln * 0.95, f0, 0.022), 0.0080, 0.0082),
                   (*hand(0.080 + ln, f0, 0.025), 0.004, 0.004)], (1, 0, 0), 12, 3), "skin", "Hand" + k)
    add(*loft([(*hand(0.012, 0.020, 0.004), 0.012, 0.013), (*hand(0.040, 0.044, 0.012), 0.0125, 0.0130), (*hand(0.066, 0.055, 0.020), 0.0110, 0.0115),
               (*hand(0.084, 0.057, 0.025), 0.0085, 0.0085), (*hand(0.090, 0.057, 0.026), 0.004, 0.004)], (1, 0, 0), 12, 3), "skin", "Hand" + k)

# ---------------------------------------------------------------- calça, cinto e sapatos
WARP = torso_p
add(*loft([(0, -0.004, 0.790, 0.030, 0.040), (0, -0.004, 0.805, 0.085, 0.068), (0, -0.002, 0.855, 0.122, 0.087), (0, 0.004, 0.905, 0.124, 0.093)],
          (1, 0, 0), 36, 4, 2.3), "trousers", "Hips")
add(*loft([(0, 0.004, 0.898, 0.120, 0.090), (0, 0.004, 0.899, 0.1275, 0.0965), (0, 0.005, 0.926, 0.1265, 0.0955), (0, 0.005, 0.927, 0.118, 0.088)],
          (1, 0, 0), 40, 2, 2.35), "leather", "Hips")
bf = 0.1005
add(*tube([(x, bf + 0.002, z) for x, z in ((-0.017, 0.900), (0.017, 0.900), (0.019, 0.902), (0.019, 0.923), (0.017, 0.925), (-0.017, 0.925), (-0.019, 0.923), (-0.019, 0.902))],
          0.0026, 8, True), "metal", "Hips")
for s, k in ((1, ".L"), (-1, ".R")):
    x = LEG_X * s
    WARP = leg_p

    def leg_w(p, k=k):
        a, b = smooth(0.79, 0.87, p.z), smooth(KNEE - 0.055, KNEE + 0.055, p.z)
        return {"Hips": a * 0.5, "UpperLeg" + k: b * (1 - a * 0.5), "LowerLeg" + k: 1 - b}

    add(*loft([(x, 0, 0.925, 0.02, 0.02), (x * 0.80, 0.002, 0.905, 0.052, 0.074), (x * 0.80, 0.002, 0.85, 0.069, 0.091), (x * 0.90, 0.002, 0.72, 0.069, 0.082), (x, 0.004, 0.56, 0.057, 0.064),
               (x, 0.004, KNEE, 0.053, 0.058), (x, -0.002, 0.34, 0.051, 0.056), (x, -0.004, 0.20, 0.048, 0.053), (x, -0.002, 0.085, 0.049, 0.055),
               (x, -0.002, 0.075, 0.046, 0.052), (x, -0.002, 0.085, 0.03, 0.03)], (1, 0, 0), 24), "trousers", leg_w)
    foot = "Foot" + k
    WARP = foot_p
    out = lambda d: x + 0.012 * d * s
    add(*loft([(x, -0.066, 0.045, 0.014, 0.018), (x, -0.060, 0.050, 0.034, 0.036), (x, -0.030, 0.056, 0.042, 0.044), (out(0.2), 0.020, 0.052, 0.044, 0.042),
               (out(0.5), 0.070, 0.039, 0.047, 0.031), (out(1), 0.115, 0.034, 0.044, 0.024), (out(1), 0.150, 0.030, 0.034, 0.018), (out(1), 0.166, 0.026, 0.012, 0.008)],
              (1, 0, 0), 22, 4, 2.4), "leather", foot)
    add(*loft([(x, -0.066, 0.008, 0.012, 0.0078), (x, -0.060, 0.008, 0.034, 0.0080), (x, -0.030, 0.008, 0.042, 0.0080), (out(0.2), 0.020, 0.008, 0.044, 0.0080),
               (out(0.5), 0.070, 0.008, 0.047, 0.0080), (out(1), 0.118, 0.008, 0.044, 0.0080), (out(1), 0.152, 0.008, 0.033, 0.0080), (out(1), 0.167, 0.008, 0.010, 0.0078)],
              (1, 0, 0), 22, 4, 4), "pupil", foot)
    add(*loft([(x, -0.004, 0.05, 0.034, 0.040), (x, -0.004, 0.10, 0.034, 0.038)], (1, 0, 0), 16), "trousers", foot)

# ---------------------------------------------------------------- cabeça (estilo Funko Pop)
HEAD = (0, 0.012, 1.262)
HW, HD, HH = 0.300, 0.250, 0.287  # meia-largura, meia-profundidade, meia-altura
WARP = None  # a cabeça já é modelada na proporção final


def head_pt(d, off=0.0):
    """Ponto (x, f, z) da cabeça (caixa bem arredondada) na direção d = (x, f, z)."""
    n = sum(abs(c) ** 3.3 for c in d) ** (1 / 3.3)
    x, f, z = (c / n for c in d)
    low, high = max(0, -z), max(0, z)
    X = (HW + off) * x * (1 - 0.08 * low ** 2.2 - 0.07 * high ** 2)
    F = (HD + off) * f * (1 - (0.20 if f < 0 else 0.07) * low ** 2)
    return HEAD[0] + X, HEAD[1] + F, HEAD[2] + (HH + off) * z


def head_shell(offset, mat, n=30, hidden=None):
    """Cópia da superfície da cabeça deslocada por offset(d, p); negativo = some sob a pele."""
    verts, faces, seen = [], [], {}
    for axis in range(3):
        for sg in (1, -1):
            idx = {}
            for i in range(n + 1):
                for j in range(n + 1):
                    a, b = (math.tan((q / n * 2 - 1) * math.pi / 4) for q in (i, j))
                    c = [0, 0, 0]
                    c[axis], c[(axis + 1) % 3], c[(axis + 2) % 3] = sg, a, b
                    d = Vector(c).normalized()
                    key = tuple(round(q, 5) for q in d)
                    if key not in seen:
                        seen[key] = len(verts)
                        verts.append(V(*head_pt(d, offset(d, head_pt(d)))))
                    idx[i, j] = seen[key]
            faces += [(idx[i, j], idx[i + 1, j], idx[i + 1, j + 1], idx[i, j + 1]) for i in range(n) for j in range(n)]
    tree = BVHTree.FromPolygons(verts, faces)
    if hidden:
        dirs = {i: Vector(k) for k, i in seen.items()}
        faces = [f for f in faces if not all(hidden(dirs[i], head_pt(dirs[i])) for i in f)]
        used = sorted({i for f in faces for i in f})
        new = {i: j for j, i in enumerate(used)}
        verts, faces = [verts[i] for i in used], [[new[i] for i in f] for f in faces]
    add(verts, faces, mat, "Head")
    return tree


FACE = head_shell(lambda d, p: 0, "skin", 24, lambda d, p: d[2] > 0.66)
face = lambda x, z: hit(FACE, x, z, 0.2)
EYE_X, EYE_Z = 0.128, HEAD[2] - 0.038

for s in (1, -1):
    # orelhas
    add(*ellipsoid((0.298 * s, -0.005, EYE_Z - 0.002), (0.026, 0.044, 0.060), (0.12, 0, -0.3 * s)), "skin", "Head")
    add(*ellipsoid((0.313 * s, 0.006, EYE_Z), (0.014, 0.026, 0.040), (0.12, 0, -0.3 * s), 14, 8), "ear", "Head")
    # olhos de botão
    add(*ellipsoid((EYE_X * s, face(EYE_X * s, EYE_Z) - 0.002, EYE_Z), (0.056, 0.020, 0.056), (0, 0, 0.13 * s), 28, 16), "pupil", "Eyes")
    # sobrancelhas
    brow = []
    for i in range(9):
        t = i / 8
        x = lerp(0.066, 0.196, t) * s
        z = HEAD[2] + 0.076 + 0.014 * math.sin(math.pi * min(1, t * 1.05) * 0.75) - 0.010 * t * t
        brow.append((x, face(x, z) + 0.002, z, 0.0125 * (1 - 0.55 * t ** 2.2), 0.0105 * (1 - 0.45 * t ** 2)))
    add(*loft(brow, (0, 0, 1), 12, 2), "hair", "Head")

# nariz pequeno, sem boca (como nos Funko)
NZ = HEAD[2] - 0.092
nf = face(0, NZ)
add(*loft([(0, nf - 0.006, NZ + 0.030, 0.006, 0.006), (0, nf + 0.006, NZ + 0.012, 0.0125, 0.0125), (0, nf + 0.014, NZ - 0.004, 0.0190, 0.0165),
           (0, nf + 0.009, NZ - 0.016, 0.0150, 0.0120), (0, nf - 0.003, NZ - 0.022, 0.005, 0.005)], (1, 0, 0), 18), "skin", "Head")

# ---------------------------------------------------------------- óculos
GF = face(0.05, EYE_Z) + 0.032
glass_f = lambda x: GF - 0.62 * x * x
LW, LH, CR = 0.092, 0.072, 0.030
GX = 0.122  # centro de cada lente


def rim(s):
    pts = []
    for cx, cz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(7):
            a = math.radians(a0 + 15 * i)
            x = (cx * (LW - CR) + CR * math.cos(a)) * (1 + 0.03 * cz)
            pts.append((GX * s + x * s, EYE_Z + cz * (LH - CR) + CR * math.sin(a)))
    return [(x, glass_f(x), z) for x, z in pts]


side_x = lambda f: HW * max(0, 1 - (max(0, f - HEAD[1]) / HD) ** 3.3) ** (1 / 3.3) + 0.012
for s in (1, -1):
    r = rim(s)
    add(*tube(r, 0.0082, 10, True), "frame", "Head")
    c = V(GX * s, glass_f(GX), EYE_Z)
    add([c] + [V(*p) for p in r], [(0, i + 1, (i + 1) % len(r) + 1) for i in range(len(r))], "lens", "Head")
    ox = GX + LW * 1.02
    add(*tube([(ox * s, glass_f(ox), EYE_Z + 0.034)] + [(max(ox + 0.012, side_x(f)) * s, f, EYE_Z + 0.036) for f in (0.20, 0.17, 0.13, 0.08, 0.03)] + [(0.318 * s, -0.004, EYE_Z + 0.040)],
              0.0078, 10), "frame", "Head")
bx = GX - LW + 0.002
add(*tube([(x * bx, glass_f(0) + 0.004, EYE_Z + 0.024 + 0.008 * (1 - x * x)) for x in (-1, -0.5, 0, 0.5, 1)], 0.0078, 10), "frame", "Head")


# ---------------------------------------------------------------- cabelo: laterais baixas + topo com franja
def interp(x, table):
    for (x0, y0), (x1, y1) in zip(table, table[1:]):
        if x <= x1:
            return lerp(y0, y1, smooth(x0, x1, x))
    return table[-1][1]


HAIRLINE = [(0, 0.140), (45, 0.125), (62, 0.080), (74, -0.030), (86, -0.020), (97, 0.050), (110, 0.040), (124, -0.070), (145, -0.150), (180, -0.160)]


def azimuth(d):
    return abs(math.degrees(math.atan2(d[0], d[1])))


def fade(d, p):
    h = p[2] - HEAD[2] - interp(azimuth(d), HAIRLINE)
    return max(-0.012, min(0.007, h * 0.30))


def top_hair(d, p):
    h = p[2] - HEAD[2] - interp(azimuth(d), [(0, 0.135), (60, 0.120), (100, 0.090), (180, 0.010)])
    return max(-0.012, min(1, h / 0.09) * 0.050 + (noise.noise(Vector(d) * 4) * 0.010 if h > 0 else 0))


head_shell(fade, "fade", 28, lambda d, p: fade(d, p) <= -0.0119 or top_hair(d, p) > 0.012)
head_shell(top_hair, "hair", 28, lambda d, p: top_hair(d, p) <= -0.0119)


def elevation(az, z):
    """Ângulo em que a superfície da cabeça passa pela altura z (relativa ao centro)."""
    lo, hi = -math.pi / 2, math.pi / 2
    for _ in range(24):
        m = (lo + hi) / 2
        d = (math.sin(az) * math.cos(m), math.cos(az) * math.cos(m), math.sin(m))
        lo, hi = (m, hi) if head_pt(d)[2] - HEAD[2] < z else (lo, m)
    return lo


def lock(az0, az1, z_end, lift, width, thick=0.026, tip_out=0.0, start=0.12):
    """Mecha grossa, "esculpida": sai do topo e desce até z_end (relativo ao centro da cabeça)."""
    a1 = math.radians(az1)
    end = elevation(a1, z_end)
    rows = []
    for i in range(9):
        t = i / 8
        az = math.radians(lerp(az0, az1, smooth(0, 0.8, t)))
        el = lerp(math.radians(90 - start * 90), end, t)
        d = (math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))
        x, f, z = head_pt(d, lerp(0.050, lift, t) + 0.012 * math.sin(math.pi * t) + tip_out * t ** 3)
        w = width * (0.45 + 0.55 * math.sin(math.pi * min(1, 0.08 + t * 0.95) * 0.75)) * (1 - 0.86 * smooth(0.62, 1.0, t))
        rows.append((x, f, z, w, thick * (1 - 0.72 * smooth(0.6, 1, t))))
    add(*loft(rows, (math.cos(a1), -math.sin(a1), 0), 12, 2), "hair", "Head")


R = random.uniform
for i in range(9):  # franja: mechas largas, para a frente e um pouco para a direita dele
    a = lerp(-62, 58, i / 8)
    lock(a * 0.6 + 16, a - 6 + R(-2, 2), 0.100 + 0.010 * (a / 60) ** 2 + (0.014 if i % 2 else -0.004), 0.020 + (0.012 if i % 2 else 0), R(0.052, 0.060), 0.028, 0.004)
for i in range(6):  # segunda camada, dá volume
    a = lerp(-46, 50, i / 5)
    lock(a * 0.5 + 22, a + R(-5, 5), 0.180 + R(-0.010, 0.014), 0.052, R(0.046, 0.054), 0.028, R(0.006, 0.014), 0.06)
for i in range(13):  # laterais e parte de trás
    a = lerp(70, 290, i / 12)
    back = smooth(100, 180, min(a, 360 - a))
    lock(a + R(-10, 10), a + R(-3, 3), lerp(0.090, 0.000, back) + (0.016 if i % 2 else -0.008), 0.012 + (0.008 if i % 2 else 0), R(0.058, 0.066), 0.026)
for i in range(7):  # topo
    a = i * 137.5
    lock(a, a + R(15, 35), 0.245 + R(-0.012, 0.008), 0.056, R(0.044, 0.054), 0.026, R(0.004, 0.010), 0.03)

# ---------------------------------------------------------------- objeto + esqueleto
me = bpy.data.meshes.new("isaac")
me.from_pydata(VERTS, [], FACES)
for m in MATS.values():
    me.materials.append(m)
me.polygons.foreach_set("material_index", FMATS)
me.polygons.foreach_set("use_smooth", [True] * len(FACES))
me.update()
ob = bpy.data.objects.new("isaac", me)
bpy.context.collection.objects.link(ob)

arm = bpy.data.armatures.new("IsaacRig")
rig = bpy.data.objects.new("IsaacRig", arm)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, parent, h, t in BONES:
    b = arm.edit_bones.new(name)
    b.head, b.tail = bone_p(name, h), bone_p(name, t)
    b.roll = 0
    if parent:
        b.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
groups = {b[0]: ob.vertex_groups.new(name=b[0]) for b in BONES}
for i, w in enumerate(WEIGHTS):
    for bone, val in w.items():
        if val > 1e-3:
            groups[bone].add([i], val, "REPLACE")
ob.parent = rig
ob.modifiers.new("rig", "ARMATURE").object = rig

# ---------------------------------------------------------------- animações
REST = {b.name: b.matrix_local.to_3x3() for b in arm.bones}
PARENT = {b[0]: b[1] for b in BONES}
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"


def rot(x=0, y=0, z=0):
    """Graus nos eixos do boneco. Membros: x < 0 leva para a frente. Tronco: x > 0 inclina para a frente."""
    r = math.radians
    return (Matrix.Rotation(r(z), 3, "Z") @ Matrix.Rotation(r(y), 3, "Y") @ Matrix.Rotation(r(x), 3, "X")).to_quaternion()


def leg(f, z, hip_z):
    """IK do tornozelo em (f, z), com o quadril em hip_z: graus da coxa e da canela para a frente."""
    dx, dz = f, hip_z - z
    d = min(math.hypot(dx, dz), THIGH + SHIN - 0.002)
    g = math.atan2(dx, dz)
    a = math.acos((THIGH ** 2 + d * d - SHIN ** 2) / (2 * THIGH * d))
    k = math.pi - math.acos((THIGH ** 2 + SHIN ** 2 - d * d) / (2 * THIGH * SHIN))
    return math.degrees(g + a), math.degrees(g + a - k)


def clip(name, seconds, fn):
    """fn(t 0..1) -> dict: 'move' (x, f, z do quadril), 'blink', osso: rot relativo, '=osso': rot absoluto."""
    act = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = act
    n = round(seconds * FPS)
    prev = {}
    for i in range(n + 1):
        p = fn(i / n)
        G = {"Root": Quaternion()}
        for bone, parent, *_ in BONES[1:]:
            G[bone] = p["=" + bone] if "=" + bone in p else G[parent] @ p.get(bone, Quaternion())
            pb = rig.pose.bones[bone]
            q = (REST[bone].inverted() @ (G[parent].inverted() @ G[bone]).to_matrix() @ REST[bone]).to_quaternion()
            if bone in prev and prev[bone].dot(q) < 0:
                q.negate()
            prev[bone] = q
            pb.rotation_quaternion = q
            pb.keyframe_insert("rotation_quaternion", frame=i)
        hips = rig.pose.bones["Hips"]
        hips.location = REST["Hips"].inverted() @ V(*p.get("move", (0, 0, 0)))
        hips.keyframe_insert("location", frame=i)
        eyes = rig.pose.bones["Eyes"]
        # o eixo local do osso que aponta para cima (o osso olha para a frente)
        up = max(range(3), key=lambda c: abs(REST["Eyes"].col[c].z))
        eyes.scale = [lerp(1, 0.06, p.get("blink", 0)) if c == up else 1 for c in range(3)]
        eyes.keyframe_insert("scale", frame=i)
    tr = rig.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 0, act)
    tr.mute = True
    rig.animation_data.action = None


HANG = 3  # aproxima um pouco o braço do corpo
TAU = 2 * math.pi


def arms(p, swing=(0, 0), elbow=(14, 14), out=(0, 0), yaw=0, palm=0):
    """yaw = antebraço para dentro; palm = graus que a palma gira para baixo (metade no antebraço)."""
    for i, (s, k) in enumerate(((1, ".L"), (-1, ".R"))):
        p["UpperArm" + k] = rot(-swing[i], (HANG - out[i]) * s, 0)
        p["LowerArm" + k] = rot(-elbow[i], 3 * s, -yaw * s) @ rot(0, 0, -palm / 2 * s)
        p["Hand" + k] = rot(-4, 2 * s, -palm / 2 * s)
    return p


def legs(p, feet, hip_z):
    for k, (f, z, pitch) in zip((".L", ".R"), feet):
        a, b = leg(f, z, hip_z)
        p["=UpperLeg" + k], p["=LowerLeg" + k], p["=Foot" + k] = rot(-a), rot(-b), rot(pitch)
    return p


def idle(t):
    br, sw = math.sin(TAU * 2 * t), math.sin(TAU * t)
    drop = -0.006 - 0.002 * br
    p = {"move": (0.006 * sw, 0, drop), "Spine": rot(1 + 0.6 * br, 0, 0), "Chest": rot(-1.5 - 1.1 * br, 0, 1.2 * sw), "Head": rot(1.5 + 0.8 * math.sin(TAU * 2 * t - 1), 0, 5 * math.sin(TAU * t + 0.6) - 1.2 * sw)}
    p["blink"] = max(max(0, 1 - abs(t - c) / 0.018) for c in (0.22, 0.61, 0.66))
    arms(p, (1.5 * br, 1.5 * br), (13 + br, 13 + br), (0.8 * br, 0.8 * br))
    return legs(p, ((0, ANKLE_Z, 0), (0, ANKLE_Z, 0)), HIP2 + drop)


def gait(speed, seconds, stance, lift, drop, bounce, arm, elbow, lean):
    """Passo com o pé de apoio andando para trás na mesma velocidade do personagem."""
    reach = speed * seconds * stance

    def foot(t):
        t %= 1
        if t < stance:
            u = t / stance
            pitch = lerp(-16, 0, smooth(0, 0.18, u)) + 30 * smooth(0.62, 1, u)
            z = ANKLE_Z + 0.040 * smooth(0.62, 1, u) + 0.010 * (1 - smooth(0, 0.18, u))
            return reach * (0.5 - u), z, pitch
        u = (t - stance) / (1 - stance)
        # curva de Hermite: sai e chega na velocidade do chão, sem tranco
        m = -reach / stance * (1 - stance)
        h = (2 * u ** 3 - 3 * u ** 2 + 1) * -0.5 * reach + (u ** 3 - 2 * u ** 2 + u) * m + (3 * u ** 2 - 2 * u ** 3) * 0.5 * reach + (u ** 3 - u ** 2) * m
        return h, ANKLE_Z + lerp(0.040, 0.010, u) + lift * math.sin(math.pi * u) ** 1.3 * (1 - 0.35 * u), lerp(30, -16, smooth(0.1, 0.9, u))

    def fn(t):
        c = math.cos(TAU * t)  # +1 = pé esquerdo na frente
        dz = drop + bounce * -math.cos(2 * TAU * (t - 0.02))
        p = {"move": (0.012 * math.sin(TAU * t), 0, dz), "Hips": rot(lean * 0.4, 3 * math.sin(TAU * t), -6 * c), "Spine": rot(lean * 0.3, 0, 6 * c), "Chest": rot(lean * 0.3, 0, 7 * c)}
        p["=Head"] = rot(lean * 0.25 + 1.2 * math.cos(2 * TAU * t), 2.2 * math.sin(TAU * t), 0)
        arms(p, (-arm * c, arm * c), (elbow - elbow * 0.35 * c, elbow + elbow * 0.35 * c), (3, 3))
        return legs(p, (foot(t), foot(t + 0.5)), HIP2 + dz)
    return fn


# Com pernas curtas, sentar é um pulinho: o quadril recua e sobe até o assento (0,53 m) e as pernas ficam penduradas.
SIT_BACK, SEAT_HIP = 0.28, 0.600


def sit(t):
    e = smooth(0, 1, t)
    back = SIT_BACK * e
    dz = (SEAT_HIP - HIP2) * smooth(0.25, 0.9, t) + 0.075 * math.sin(math.pi * smooth(0.12, 1, t)) - 0.05 * math.sin(math.pi * smooth(0, 0.3, t))
    lean = 14 * math.sin(math.pi * t)
    p = {"move": (0, -back, dz), "Hips": rot(lean * 0.5 - 3 * e), "Spine": rot(lean * 0.3 + 2 * e), "Chest": rot(lean * 0.2 + 1 * e)}
    p["=Head"] = rot(lean * 0.3 + 2 * e)
    arms(p, (lerp(0, 14, e) - 20 * math.sin(math.pi * t),) * 2, (lerp(16, 62, e),) * 2, (12 * e,) * 2, 26 * e, 84 * e)
    k = smooth(0.3, 0.95, t)
    legs(p, ((lerp(back, THIGH + 0.02, k), lerp(ANKLE_Z, SEAT_HIP - 0.015 - SHIN, k), 12 * k),) * 2, HIP2 + dz)
    for s, side in ((1, ".L"), (-1, ".R")):  # joelhos levemente abertos
        for b in ("UpperLeg", "LowerLeg", "Foot"):
            p[f"={b}{side}"] = rot(0, 0, 8 * e * s) @ p[f"={b}{side}"]
    return p


WALK = (1.3, 0.56)  # m/s, segundos por ciclo (= walkAnimSpeed e runAnimSpeed no Player.js)
RUN = (2.9, 0.44)
clip("Idle", 6, idle)
clip("Walking", WALK[1], gait(*WALK, 0.60, 0.055, -0.036, 0.010, 26, 24, 3))
clip("Running", RUN[1], gait(*RUN, 0.33, 0.11, -0.045, 0.024, 44, 74, 10))
clip("Sitting", 0.8, sit)
clip("Standing", 0.8, lambda t: sit(1 - t))


# ---------------------------------------------------------------- prévias, .blend e GLB
def preview():
    sc = bpy.context.scene
    try:
        sc.render.engine = "BLENDER_EEVEE"
    except TypeError:
        sc.render.engine = "BLENDER_EEVEE_NEXT"
    sc.eevee.taa_render_samples = 12
    w = sc.world = bpy.data.worlds.new("w")
    w.use_nodes = True
    next(n for n in w.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.22, 0.23, 0.27, 1)
    for loc, e, size in (((1.6, -2.6, 2.6), 130, 1.2), ((-2.4, -1.2, 1.6), 50, 1.5), ((0.5, 2.6, 2.4), 140, 1)):
        l = bpy.data.lights.new("l", "AREA")
        l.energy, l.size = e, size
        o = bpy.data.objects.new("l", l)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, 1)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.view_settings.view_transform = "Standard"

    def shot(file, az, target, dist, size, clip_name="Idle", t=0.0, h=0.0):
        rig.animation_data.action = bpy.data.actions[clip_name]
        a, b = bpy.data.actions[clip_name].frame_range
        sc.frame_set(round(lerp(a, b, t)))
        a = math.radians(az)
        cam.location = V(math.sin(a) * dist, math.cos(a) * dist, target + h)
        cam.rotation_euler = (V(0, 0, target) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = 60
        sc.render.resolution_x, sc.render.resolution_y = size
        sc.render.filepath = os.path.join(PREVIEWS, file + ".png")
        bpy.ops.render.render(write_still=True)

    for n, az in (("frente", 0), ("3q", 35), ("lado", 90), ("costas", 180)):
        shot("corpo_" + n, az, 0.82, 3.6, (480, 800))
        shot("rosto_" + n, az, 1.28, 1.9, (560, 560))
    shot("andar", 60, 0.8, 3.6, (440, 640), "Walking", 0.1)
    shot("correr", 75, 0.8, 3.6, (440, 640), "Running", 0.1)
    shot("pulo", 60, 0.8, 3.6, (440, 640), "Sitting", 0.5)
    for i, az in enumerate((90, 40)):
        shot(f"sentar_{i}", az, 0.85, 3.6, (440, 640), "Sitting", 1)
    rig.animation_data.action = None


sc = bpy.context.scene
sc.render.fps = FPS
if PREVIEWS != "-":
    preview()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "art", "isaac_avatar.blend"))
for o in bpy.data.objects:
    o.select_set(o in (ob, rig))
for t in rig.animation_data.nla_tracks:
    t.mute = False
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, "public", "models", "isaac.glb"), export_format="GLB", use_selection=True, export_yup=True,
                          export_animation_mode="NLA_TRACKS", export_texcoords=False, export_optimize_animation_size=True, export_skins=True, export_def_bones=False)
print(f"AVATAR_OK verts={len(VERTS)} faces={len(FACES)}")
