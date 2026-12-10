"""
The storefront's campaign imagery: studio still lifes of GENERIC, unbranded goods, rendered with Blender (Cycles) in the brand palette.

They are art direction, not product photography: nothing here depicts an article of the catalog, and the interface never presents one as such. A category or
product that has its own photograph always shows that photograph instead (src/features/home/category-art.ts, hero.tsx).

    blender -b --factory-startup -P scripts/campaign/render.py -- --out /tmp/renders [--only hero,wholesale] [--scale 0.4] [--samples 40]
    python3 scripts/campaign/export.py /tmp/renders src/assets/campaign

Everything is built from code (lathed profiles, bevelled solids, curves, procedural materials): no third-party model, texture or photograph is used.
"""
import math
import random
import sys

import bpy
from mathutils import Vector

# --------------------------------------------------------------------------------------------------------------------------------------------- arguments
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default


OUT = arg("--out", "/tmp/renders")
ONLY = [s for s in arg("--only", "").split(",") if s]
SCALE = float(arg("--scale", "1"))
SAMPLES = int(arg("--samples", "110"))

# --------------------------------------------------------------------------------------------------------------------------------------------- palette
CREAM = "#f3ecdf"
SAND = "#e6d8c2"
SAND_DEEP = "#d3bfa0"
TEAL = "#14574f"
TEAL_DEEP = "#0b3732"
TERRACOTTA = "#b5441b"
CLAY = "#c96f45"
OCHRE = "#c99a4b"
INK = "#2a2723"
WHITE = "#f7f4ee"
CARDBOARD = "#b98c5c"
WOOD = "#a8743f"
WOOD_PALE = "#cfa978"


def linear(hexcolor):
    def channel(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    h = hexcolor.lstrip("#")
    return tuple(channel(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


# --------------------------------------------------------------------------------------------------------------------------------------------- materials
def material(color, rough=0.55, metallic=0.0, coat=0.0, glass=0.0, sheen=0.0, bump=0.0, bump_scale=60.0, mottle=0.0, mottle_scale=6.0):
    m = bpy.data.materials.new("m")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    p = nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = linear(color)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metallic
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = 0.08
    p.inputs["Transmission Weight"].default_value = glass
    p.inputs["Sheen Weight"].default_value = sheen
    coords = nodes.new("ShaderNodeTexCoord")
    if bump:
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump_scale
        noise.inputs["Detail"].default_value = 6
        links.new(coords.outputs["Object"], noise.inputs["Vector"])
        b = nodes.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = bump
        b.inputs["Distance"].default_value = 0.02
        links.new(noise.outputs["Fac"], b.inputs["Height"])
        links.new(b.outputs["Normal"], p.inputs["Normal"])
    if mottle:
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = mottle_scale
        noise.inputs["Detail"].default_value = 5
        links.new(coords.outputs["Object"], noise.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        base = linear(color)
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.35, tuple(c * (1 - mottle) for c in base[:3]) + (1,)
        ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.68, tuple(min(1, c * (1 + mottle * 0.6)) for c in base[:3]) + (1,)
        links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        links.new(ramp.outputs["Color"], p.inputs["Base Color"])
    return m


def wood(color, rough=0.45):
    m = material(color, rough=rough, coat=0.15)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    p = nodes["Principled BSDF"]
    coords = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (14, 14, 1.2)
    links.new(coords.outputs["Object"], mapping.inputs["Vector"])
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.6
    noise.inputs["Detail"].default_value = 7
    noise.inputs["Distortion"].default_value = 0.8
    links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    base = linear(color)
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.4, tuple(c * 0.55 for c in base[:3]) + (1,)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.62, base
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], p.inputs["Base Color"])
    return m


def ceramic(color, rough=0.42):
    return material(color, rough=rough, coat=0.25, mottle=0.06, mottle_scale=38, bump=0.08, bump_scale=140)


def enamel(color):
    return material(color, rough=0.18, coat=0.85, mottle=0.03, mottle_scale=3)


def fabric(color):
    return material(color, rough=0.92, sheen=0.35, bump=0.55, bump_scale=95, mottle=0.07, mottle_scale=55)


def paper(color):
    return material(color, rough=0.8, bump=0.18, bump_scale=70, mottle=0.08, mottle_scale=3.5)


def steel(rough=0.28):
    return material("#c4c6c4", rough=rough, metallic=1.0, bump=0.03, bump_scale=30)


# --------------------------------------------------------------------------------------------------------------------------------------------- geometry
def link(obj, mat=None, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def smooth(mesh, angle=40):
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.use_auto_smooth = True
    mesh.auto_smooth_angle = math.radians(angle)


def mesh_object(name, verts, faces, mat, parent=None, angle=40):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    smooth(mesh, angle)
    return link(bpy.data.objects.new(name, mesh), mat, parent)


def curve_through(points, steps=6, closed=False):
    """Catmull-Rom through the points: smooth silhouettes from a few control points."""
    n = len(points)
    out = []
    for i in range(n if closed else n - 1):
        p0, p1, p2, p3 = (points[(i + k) % n] if closed else points[min(max(i + k, 0), n - 1)] for k in (-1, 0, 1, 2))
        for j in range(steps):
            t = j / steps
            out.append(tuple(0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t ** 3) for c in range(len(p1))))
    if not closed:
        out.append(tuple(points[-1]))
    return out


def lathe(profile, mat, at=(0, 0, 0), segments=96, parent=None, squash=1.0, angle=50):
    """A solid of revolution from [(radius, height), ...]."""
    verts, faces = [], []
    for r, z in profile:
        for s in range(segments):
            a = 2 * math.pi * s / segments
            verts.append((r * math.cos(a), r * math.sin(a) * squash, z))
    for i in range(len(profile) - 1):
        for s in range(segments):
            a, b = i * segments + s, i * segments + (s + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    o = mesh_object("lathe", verts, faces, mat, parent, angle)
    o.location = at
    return o


def box(size, mat, at=(0, 0, 0), bevel=0.02, rot=0.0, parent=None, segments=5):
    """A bevelled box; `at` is the centre of its base."""
    sx, sy, sz = (v / 2 for v in size)
    verts = [(x, y, z) for z in (0, 2 * sz) for y in (-sy, sy) for x in (-sx, sx)]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    o = mesh_object("box", verts, faces, mat, parent, 40)
    o.location = at
    o.rotation_euler.z = rot
    if bevel:
        m = o.modifiers.new("bevel", "BEVEL")
        m.width = min(bevel, min(size) * 0.49)
        m.segments = segments
        m.harden_normals = False
    return o


def tube(points, radius, mat, parent=None, taper_end=1.0, resolution=24):
    """A smooth round tube through the points."""
    curve = bpy.data.curves.new("c", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 6
    curve.resolution_u = resolution
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for i, (p, bp) in enumerate(zip(points, spline.bezier_points)):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = "AUTO"
        bp.radius = 1.0 + (taper_end - 1.0) * (i / max(1, len(points) - 1))
    return link(bpy.data.objects.new("tube", curve), mat, parent)


def group(at=(0, 0, 0), rot=0.0):
    o = bpy.data.objects.new("g", None)
    bpy.context.scene.collection.objects.link(o)
    o.location = at
    o.rotation_euler.z = rot
    return o


# --------------------------------------------------------------------------------------------------------------------------------------------- goods
def pot(at, color=TERRACOTTA, r=0.62, h=0.56, rot=0.0):
    g = group(at, rot)
    body = enamel(color)
    lathe([(0, 0), (r * 0.82, 0), (r * 0.94, 0.04), (r * 0.99, 0.12), (r, h * 0.6), (r * 0.985, h - 0.02), (r * 1.025, h), (r * 1.025, h + 0.025), (r * 0.9, h + 0.02), (0, h + 0.02)], body, parent=g)
    lathe([(r * 1.01, h + 0.03), (r * 1.01, h + 0.06), (r * 0.9, h + 0.11), (r * 0.62, h + 0.18), (r * 0.3, h + 0.22), (0, h + 0.235)], body, parent=g)
    lathe([(0, h + 0.23), (r * 0.1, h + 0.235), (r * 0.085, h + 0.3), (r * 0.17, h + 0.33), (r * 0.18, h + 0.37), (r * 0.13, h + 0.4), (0, h + 0.405)], wood(WOOD), parent=g)
    for side in (-1, 1):
        tube([(side * r * 0.96, -0.2, h * 0.76), (side * (r + 0.17), -0.13, h * 0.78), (side * (r + 0.2), 0, h * 0.79), (side * (r + 0.17), 0.13, h * 0.78), (side * r * 0.96, 0.2, h * 0.76)], 0.042, body, parent=g)
    return g


def vase(at, color=CREAM, h=1.3, r=0.36):
    profile = [(0, 0), (r * 0.62, 0), (r * 0.72, 0.015), (r * 0.92, h * 0.16), (r, h * 0.34), (r * 0.9, h * 0.55), (r * 0.55, h * 0.72), (r * 0.34, h * 0.82), (r * 0.32, h * 0.92), (r * 0.42, h * 0.99),
               (r * 0.4, h), (r * 0.31, h * 0.985), (r * 0.25, h * 0.9), (r * 0.27, h * 0.82)]
    return lathe([(max(0.0, pr), pz) for pr, pz in curve_through(profile)], ceramic(color), at=at)


def dried_stems(at, h=1.25, count=15, color=OCHRE, seed=3):
    rng = random.Random(seed)
    stem = material("#8d7148", rough=0.8)
    head = material(color, rough=0.9, sheen=0.4)
    x0, y0, z0 = at
    for _ in range(count):
        a, spread, length = rng.uniform(0, 2 * math.pi), rng.uniform(0.08, 0.55), rng.uniform(0.6, 1.0) * h
        tip = Vector((x0 + math.cos(a) * spread, y0 + math.sin(a) * spread * 0.55, z0 + length))
        mid = Vector((x0 + math.cos(a) * spread * 0.22, y0 + math.sin(a) * spread * 0.15, z0 + length * 0.55))
        tube([(x0, y0, z0 - 0.3), tuple(mid), tuple(tip)], 0.0065, stem, taper_end=0.55)
        direction = (tip - mid).normalized()
        for k in range(rng.randint(10, 18)):
            p = tip - direction * (k * 0.017)
            seedling = lathe([(0, -0.028), (0.011, -0.012), (0.012, 0.006), (0, 0.03)], head, at=tuple(p + Vector((rng.uniform(-.022, .022), rng.uniform(-.022, .022), 0))), segments=8)
            seedling.rotation_euler = (rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), rng.uniform(0, 6))


def folded(at, colors, w=1.05, d=0.74, layer=0.13, rot=0.0, seed=1):
    """A stack of folded textiles: each is two rounded leaves joined on the visible side."""
    rng = random.Random(seed)
    g = group(at, rot)
    z = 0.0
    for color in colors:
        mat = fabric(color)
        dx, dr = rng.uniform(-0.03, 0.03), rng.uniform(-0.04, 0.04)
        for leaf in range(2):
            box((w - leaf * 0.03, d - leaf * 0.02, layer * 0.52), mat, at=(dx, 0, z + leaf * layer * 0.47), bevel=layer * 0.25, rot=dr, parent=g)
        box((w * 0.985, 0.07, layer * 0.9), mat, at=(dx, -d / 2 + 0.045, z + 0.012), bevel=layer * 0.44, rot=dr, parent=g)
        z += layer * 0.99
    return g


def rolled_towel(at, color, r=0.17, length=0.7, rot=0.0):
    g = group(at, rot)
    mat = fabric(color)
    o = lathe([(0, -length / 2), (r * 0.9, -length / 2), (r, -length / 2 + 0.035), (r, length / 2 - 0.035), (r * 0.9, length / 2), (0, length / 2)], mat, at=(0, 0, r), parent=g, segments=64)
    o.rotation_euler.y = math.pi / 2
    for side in (-1, 1):
        spiral = [(side * (length / 2 + 0.004), math.cos(t) * r * 0.86 * (t / 13.0), r + math.sin(t) * r * 0.86 * (t / 13.0)) for t in [i * 0.55 for i in range(1, 25)]]
        tube(spiral, 0.008, fabric(SAND_DEEP), parent=g)
    return g


def bottle(at, color, h=0.9, r=0.2, glass=0.0, cap=INK, rough=0.35):
    body = material(color, rough=0.06 if glass else rough, glass=glass, coat=0.3)
    lathe([(0, 0), (r * 0.9, 0), (r, 0.03), (r, h * 0.66), (r * 0.93, h * 0.73), (r * 0.42, h * 0.8), (r * 0.34, h * 0.83), (r * 0.34, h * 0.9)], body, at=at)
    x, y, z = at
    lathe([(0, h * 0.895), (r * 0.4, h * 0.895), (r * 0.4, h), (r * 0.35, h * 1.015), (0, h * 1.015)], material(cap, rough=0.35, coat=0.3), at=(x, y, z))


def pump(at, color, h=0.78, r=0.2):
    lathe([(0, 0), (r * 0.92, 0), (r, 0.025), (r, h * 0.88), (r * 0.9, h * 0.97), (r * 0.35, h), (0, h)], material(color, rough=0.32, coat=0.35), at=at)
    x, y, z = at
    dark = material(INK, rough=0.3, coat=0.4)
    lathe([(0, h), (r * 0.34, h), (r * 0.34, h + 0.08), (0, h + 0.08)], dark, at=at)
    tube([(x, y, z + h + 0.06), (x, y, z + h + 0.2), (x - 0.05, y - 0.02, z + h + 0.215), (x - 0.2, y - 0.05, z + h + 0.2)], 0.024, dark)


def jar(at, color, h=0.34, r=0.27, lid=WOOD_PALE):
    lathe([(0, 0), (r * 0.92, 0), (r, 0.035), (r, h * 0.8), (r * 0.94, h * 0.84), (0, h * 0.84)], ceramic(color, rough=0.3), at=at)
    lathe([(0, h * 0.84), (r * 0.98, h * 0.84), (r, h * 0.88), (r, h * 1.08), (r * 0.96, h * 1.12), (0, h * 1.12)], wood(lid), at=at)


def soap(at, color, rot=0.0):
    return box((0.42, 0.27, 0.13), material(color, rough=0.5, mottle=0.08, mottle_scale=12), at=at, bevel=0.06, rot=rot)


def carton(at, size, rot=0.0, tape=TERRACOTTA, label=True):
    g = group(at, rot)
    w, d, h = size
    box(size, paper(CARDBOARD), bevel=0.018, parent=g, segments=3)
    band = material(tape, rough=0.35, coat=0.2)
    box((w * 0.16, d + 0.006, 0.006), band, at=(0, 0, h - 0.001), bevel=0, parent=g)
    box((w * 0.16, 0.006, h * 0.28), band, at=(0, -d / 2 - 0.002, h * 0.721), bevel=0, parent=g)
    if label:
        box((w * 0.3, 0.006, h * 0.2), paper(WHITE), at=(-w * 0.26, -d / 2 - 0.002, h * 0.16), bevel=0, parent=g)
        for i in range(3):
            box((w * (0.22 - i * 0.04), 0.007, h * 0.018), material(INK, rough=0.6), at=(-w * 0.26 - w * i * 0.02, -d / 2 - 0.003, h * (0.31 - i * 0.045)), bevel=0, parent=g)
    return g


def rope_coil(at, r=0.4, turns=5, thickness=0.043, color="#c7a574"):
    mat = material(color, rough=0.9, bump=0.9, bump_scale=48, mottle=0.14, mottle_scale=30)
    x, y, z = at
    steps = turns * 12
    points = []
    for i in range(steps + 1):
        a = i / 12 * 2 * math.pi
        wobble = 1 + 0.035 * math.sin(i * 1.7)
        points.append((x + math.cos(a) * r * wobble, y + math.sin(a) * r * wobble, z + thickness + (i / steps) * turns * thickness * 1.45))
    points.append((x + r * 1.5, y - r * 0.55, z + thickness))
    tube(points, thickness, mat)


def plates(at, count=4, r=0.5, color=WHITE, rim=None):
    x, y, z = at
    for i in range(count):
        lathe([(0, 0), (r * 0.55, 0), (r * 0.62, 0.012), (r, 0.062), (r * 1.005, 0.075), (r * 0.97, 0.078), (r * 0.62, 0.036), (0, 0.034)], ceramic(rim if rim and i == count - 1 else color, rough=0.25), at=(x, y, z + i * 0.045))


def bowl(at, color, r=0.34, h=0.22):
    lathe([(0, 0), (r * 0.45, 0), (r * 0.5, 0.02), (r * 0.86, h * 0.48), (r, h), (r * 0.965, h * 1.02), (r * 0.82, h * 0.56), (r * 0.42, h * 0.17), (0, h * 0.15)], ceramic(color), at=at)


def cup(at, color, r=0.19, h=0.34):
    lathe([(0, 0), (r * 0.78, 0), (r * 0.86, 0.02), (r, h), (r * 0.94, h * 1.015), (r * 0.82, 0.05), (0, 0.045)], ceramic(color), at=at)
    x, y, z = at
    tube([(x + r * 0.92, y, z + h * 0.8), (x + r * 1.55, y, z + h * 0.72), (x + r * 1.45, y, z + h * 0.32), (x + r * 0.9, y, z + h * 0.24)], 0.028, ceramic(color))


def spoon(at, rot=0.0, length=0.95):
    mat = wood(WOOD_PALE)
    g = group(at, rot)
    tube([(-length / 2, 0, 0.03), (0, 0, 0.034), (length * 0.32, 0, 0.032)], 0.03, mat, parent=g, taper_end=0.8)
    head = lathe([(0, 0), (0.1, 0.006), (0.14, 0.03), (0.12, 0.05), (0, 0.035)], mat, at=(length * 0.43, 0, 0.004), parent=g, squash=0.72)
    head.scale.x = 1.25


def stool(at, h=1.0, r=0.44, color=WOOD):
    mat = wood(color)
    x, y, z = at
    lathe([(0, h - 0.11), (r * 0.95, h - 0.11), (r, h - 0.09), (r, h - 0.015), (r * 0.97, h), (0, h)], mat, at=at)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        tube([(x + math.cos(a) * r * 0.86, y + math.sin(a) * r * 0.86, z + 0.01), (x + math.cos(a) * r * 0.62, y + math.sin(a) * r * 0.62, z + h - 0.09)], 0.048, mat, taper_end=1.2)
    ring = [(x + math.cos(a) * r * 0.76, y + math.sin(a) * r * 0.76, z + h * 0.36) for a in [math.pi / 4 + i * math.pi / 2 for i in range(5)]]
    for a, b in zip(ring, ring[1:]):
        tube([a, b], 0.022, mat)


def lamp(at, color=TEAL):
    x, y, z = at
    lathe([(0, 0), (0.26, 0), (0.27, 0.03), (0.16, 0.12), (0.2, 0.34), (0.12, 0.5), (0.045, 0.54), (0.035, 0.74), (0, 0.74)], enamel(color), at=at)
    lathe([(0.46, 0.66), (0.3, 1.14), (0.29, 1.14), (0.45, 0.665)], paper("#efe4d0"), at=at)
    glow = bpy.data.lights.new("bulb", "POINT")
    glow.energy, glow.color, glow.shadow_soft_size = 12, (1.0, 0.78, 0.52), 0.12
    link(bpy.data.objects.new("bulb", glow)).location = (x, y, z + 0.86)


def pipe(a, b, r=0.075, mat=None):
    mat = mat or steel()
    a, b = Vector(a), Vector(b)
    length = (b - a).length
    o = lathe([(r * 0.78, 0), (r, 0), (r, length), (r * 0.78, length), (r * 0.78, 0)], mat, at=tuple(a), segments=48, angle=30)
    o.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()


def bucket(at, color=TEAL, r=0.42, h=0.7):
    body = material(color, rough=0.3, coat=0.4)
    lathe([(0, 0), (r * 0.78, 0), (r * 0.82, 0.02), (r, h), (r * 1.06, h), (r * 1.06, h + 0.035), (r * 0.96, h + 0.03), (r * 0.79, 0.06), (0, 0.055)], body, at=at)
    x, y, z = at
    tube([(x - r, y, z + h * 0.94), (x - r * 0.75, y - r * 0.55, z + h * 0.72), (x, y - r * 0.9, z + h * 0.62), (x + r * 0.75, y - r * 0.55, z + h * 0.72), (x + r, y, z + h * 0.94)], 0.016, steel(0.4))


def hammer(at, rot=0.0):
    g = group(at, rot)
    tube([(-0.5, 0, 0.07), (0, 0, 0.065), (0.42, 0, 0.068)], 0.045, wood(WOOD_PALE), parent=g, taper_end=0.85)
    box((0.14, 0.42, 0.13), steel(0.34), at=(0.46, 0, 0.005), bevel=0.035, parent=g)


def nuts(at, count=26, seed=5, spread=0.35):
    rng = random.Random(seed)
    mat = steel(0.32)
    x, y, z = at
    for _ in range(count):
        px, py = x + rng.gauss(0, spread * 0.45), y + rng.gauss(0, spread * 0.3)
        lathe([(0.025, 0), (0.052, 0), (0.052, 0.032), (0.025, 0.032), (0.025, 0)], mat, at=(px, py, z), segments=6, angle=20)


def sandal(at, color=TERRACOTTA, rot=0.0, mirror=1):
    g = group(at, rot)
    outline = [(0, -0.62), (0.17, -0.55), (0.2, -0.32), (0.17, -0.06), (0.25, 0.22), (0.26, 0.44), (0.14, 0.61), (-0.05, 0.63), (-0.2, 0.5), (-0.22, 0.24), (-0.17, -0.08), (-0.2, -0.36), (-0.15, -0.56)]
    pts = [(x * mirror, y) for x, y in curve_through(outline, steps=5, closed=True)]
    for z0, z1, mat in ((0.0, 0.075, material(INK, rough=0.7)), (0.075, 0.15, material(WOOD_PALE, rough=0.6, bump=0.2, mottle=0.1))):
        n = len(pts)
        verts = [(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts]
        faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
        o = mesh_object("sole", verts, faces, mat, g, 35)
        m = o.modifiers.new("bevel", "BEVEL")
        m.width, m.segments = 0.03, 4
    leather = material(color, rough=0.45, bump=0.25, bump_scale=80, coat=0.15)
    for y, lift in ((0.28, 0.26), (-0.22, 0.2)):
        for dy in (-0.045, 0.0, 0.045):
            tube([(-0.21 * mirror, y + dy - 0.07, 0.13), (-0.11 * mirror, y + dy, 0.15 + lift * 0.85), (0.03 * mirror, y + dy + 0.015, 0.15 + lift), (0.16 * mirror, y + dy, 0.15 + lift * 0.8), (0.23 * mirror, y + dy - 0.07, 0.13)], 0.026, leather, parent=g)


def tote(at, color=SAND_DEEP, rot=0.0):
    g = group(at, rot)
    mat = fabric(color)
    box((0.95, 0.34, 0.92), mat, bevel=0.09, parent=g)
    for y in (-0.172, 0.172):
        tube([(-0.25, y, 0.88), (-0.22, y, 1.22), (0, y, 1.36), (0.22, y, 1.22), (0.25, y, 0.88)], 0.028, fabric(TEAL), parent=g)


def basket(at, r=0.5, h=0.5, color="#bb8f58"):
    mat = material(color, rough=0.75, bump=0.5, bump_scale=40, mottle=0.2, mottle_scale=22)
    x, y, z = at
    rows = int(h / 0.052)
    for i in range(rows):
        rr = r * (0.82 + 0.18 * math.sin(math.pi * 0.5 * (i + 1) / rows))
        ring = [(x + math.cos(a) * rr, y + math.sin(a) * rr, z + 0.03 + i * 0.052 + 0.006 * math.sin(a * 22 + i * math.pi)) for a in [k * 2 * math.pi / 88 for k in range(89)]]
        tube(ring, 0.029, mat, resolution=6)
    lathe([(0, 0.015), (r * 0.8, 0.015), (r * 0.8, 0.045), (0, 0.045)], mat, at=at)


def plinth(at, size, color, round_=False):
    mat = material(color, rough=0.78, bump=0.12, bump_scale=55, mottle=0.035, mottle_scale=4)
    if round_:
        r, h = size
        return lathe([(0, 0), (r - 0.02, 0), (r, 0.02), (r, h - 0.02), (r - 0.02, h), (0, h)], mat, at=at, angle=40)
    return box(size, mat, at=at, bevel=0.025, segments=3)


def arch(x, y, width, height, color, thickness=0.12):
    """A flat arched panel standing behind the goods."""
    r = width / 2
    outline = [(-r, 0.0)] + [(-r * math.cos(a), height - r + r * math.sin(a)) for a in [i * math.pi / 40 for i in range(41)]] + [(r, 0.0)]
    n = len(outline)
    verts = [(x + px, y, pz) for px, pz in outline] + [(x + px, y + thickness, pz) for px, pz in outline]
    faces = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    return mesh_object("arch", verts, faces, material(color, rough=0.85, bump=0.1, bump_scale=45), angle=30)


# --------------------------------------------------------------------------------------------------------------------------------------------- studio
def sweep(color, depth=3.4, radius=1.6, half=14.0):
    """Floor that curves into the wall: no horizon line."""
    profile = [(-12.0, 0.0), (depth - radius, 0.0)]
    profile += [(depth - radius + radius * math.sin(a), radius - radius * math.cos(a)) for a in [i * math.pi / 2 / 18 for i in range(1, 19)]]
    profile += [(depth, 12.0)]
    verts = [(x, y, z) for y, z in profile for x in (-half, half)]
    faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(profile) - 1)]
    mesh_object("sweep", verts, faces, material(color, rough=0.9, bump=0.06, bump_scale=26, mottle=0.02, mottle_scale=1.2), angle=60)


def area_light(at, energy, size, color, target=(0, 0, 0.8)):
    data = bpy.data.lights.new("a", "AREA")
    data.energy, data.size, data.color = energy, size, color
    o = link(bpy.data.objects.new("a", data))
    o.location = at
    o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


def studio(width, height, backdrop, camera, target, lens=80, aperture=None, key=1.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.max_bounces = 8
    try:
        scene.cycles.use_denoising = True
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:  # a build without the denoiser: more samples instead
        scene.cycles.use_denoising = False
        scene.cycles.samples = SAMPLES * 3
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.resolution_x, scene.render.resolution_y = int(width * SCALE), int(height * SCALE)
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = -0.08
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = linear("#f6efe4")
    bg.inputs["Strength"].default_value = 0.3
    scene.world = world
    sweep(backdrop)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.color, sun.angle = 3.4 * key, (1.0, 0.89, 0.74), math.radians(5)
    s = link(bpy.data.objects.new("sun", sun))
    s.rotation_euler = (math.radians(50), math.radians(4), math.radians(-52))
    area_light((4.5, -3.5, 2.6), 36 * key, 3.5, (0.86, 0.92, 1.0))
    area_light((-1.0, -1.0, 5.0), 24 * key, 4.0, (1.0, 0.95, 0.87))
    cam = bpy.data.cameras.new("cam")
    cam.lens = lens
    cam.sensor_fit = "HORIZONTAL" if width >= height else "VERTICAL"
    cam.sensor_width = cam.sensor_height = 36
    c = link(bpy.data.objects.new("cam", cam))
    c.location = camera
    c.rotation_euler = (Vector(target) - Vector(camera)).to_track_quat("-Z", "Y").to_euler()
    if aperture:
        cam.dof.use_dof = True
        cam.dof.focus_distance = (Vector(target) - Vector(camera)).length
        cam.dof.aperture_fstop = aperture
    scene.camera = c
    return scene


# --------------------------------------------------------------------------------------------------------------------------------------------- scenes
def goods_of_the_house():
    """The hero composition: goods from several departments, so that no single one defines the store."""
    arch(-0.3, 1.45, 2.6, 3.0, TEAL)
    arch(1.55, 1.9, 1.45, 2.25, CLAY)
    # tall plinth, left: vase with dried stems
    plinth((-1.45, 0.42, 0), (0.5, 0.86), SAND_DEEP, round_=True)
    vase((-1.45, 0.42, 0.86), CREAM, h=1.12, r=0.36)
    dried_stems((-1.45, 0.42, 1.96), h=0.95, count=17)
    # middle block: the enamel pot
    plinth((-0.18, 0.12, 0), (1.55, 0.95, 0.5), CREAM)
    pot((-0.18, 0.12, 0.5), TERRACOTTA, r=0.55, h=0.52, rot=math.radians(-8))
    # right: stacked textiles with a pair of sandals beside them
    plinth((1.28, 0.38, 0), (1.15, 0.95, 0.78), SAND)
    folded((1.28, 0.36, 0.78), [TEAL, WHITE, CLAY, SAND_DEEP], w=0.95, d=0.7, layer=0.14, rot=math.radians(6))
    bottle((1.55, 0.42, 1.335), "#7d4a1c", h=0.62, r=0.14, glass=0.85, cap=INK)
    # front row
    rope_coil((-1.28, -0.58, 0), r=0.31, turns=5, thickness=0.036)
    sandal((0.98, -0.68, 0), TERRACOTTA, rot=math.radians(-22), mirror=1)
    sandal((1.46, -0.55, 0), TERRACOTTA, rot=math.radians(-14), mirror=-1)
    carton((0.2, -0.62, 0), (0.62, 0.5, 0.36), rot=math.radians(13))
    soap((0.17, -0.65, 0.36), "#d9c7a4", rot=math.radians(32))
    jar((-0.5, -0.72, 0), WHITE, h=0.27, r=0.2)


def hero():
    studio(1500, 1620, SAND, camera=(0.7, -9.4, 3.15), target=(0.0, 0.15, 1.38), lens=83, aperture=2.8)
    goods_of_the_house()


def hero_wide():
    """The same set recomposed for phones and tablets: lower camera, tighter on the goods."""
    studio(1500, 1125, SAND, camera=(0.5, -9.0, 2.95), target=(0.0, 0.1, 1.3), lens=68, aperture=2.8)
    goods_of_the_house()


def category_kitchen():
    studio(960, 1200, SAND, camera=(0.9, -6.4, 2.7), target=(0.0, 0.0, 0.86), lens=86, aperture=3.2)
    arch(0.05, 1.3, 1.9, 2.12, TEAL)
    plinth((0, 0.3, 0), (1.7, 1.1, 0.34), CREAM)
    pot((-0.18, 0.36, 0.34), TERRACOTTA, r=0.5, h=0.62)
    plates((0.62, 0.02, 0.34), count=5, r=0.34, rim=TEAL)
    bowl((0.62, 0.02, 0.6), OCHRE, r=0.22, h=0.15)
    cup((-0.62, -0.42, 0), WHITE)
    cup((-0.2, -0.62, 0), TEAL)
    spoon((0.45, -0.66, 0.0), rot=math.radians(24))


def category_textiles():
    studio(960, 1200, "#dcc8aa", camera=(0.8, -6.4, 2.55), target=(0.0, 0.0, 0.84), lens=86, aperture=3.2)
    arch(-0.1, 1.3, 1.9, 2.12, CLAY)
    plinth((0, 0.25, 0), (1.6, 1.05, 0.3), CREAM)
    folded((-0.1, 0.28, 0.3), [TEAL_DEEP, SAND, TERRACOTTA, WHITE, TEAL, SAND_DEEP], w=1.18, d=0.78, layer=0.145, rot=math.radians(-6))
    rolled_towel((-0.35, -0.55, 0), WHITE, r=0.16, length=0.68, rot=math.radians(12))
    rolled_towel((0.42, -0.5, 0), CLAY, r=0.16, length=0.62, rot=math.radians(-18))


def category_beauty():
    studio(960, 1200, "#e9d9c9", camera=(0.7, -6.3, 2.45), target=(0.0, 0.0, 0.84), lens=88, aperture=2.8)
    arch(0.1, 1.3, 1.8, 2.12, TEAL)
    plinth((-0.42, 0.28, 0), (0.46, 0.62), CREAM, round_=True)
    plinth((0.45, 0.12, 0), (0.55, 0.28), SAND_DEEP, round_=True)
    pump((-0.52, 0.28, 0.62), WHITE, h=0.72, r=0.19)
    bottle((-0.18, 0.4, 0.62), "#8a5320", h=0.62, r=0.13, glass=0.85)
    bottle((0.5, 0.22, 0.28), TERRACOTTA, h=0.86, r=0.18, cap=WOOD_PALE)
    jar((0.17, -0.08, 0.28), WHITE, h=0.26, r=0.2)
    jar((-0.4, -0.42, 0), TEAL, h=0.3, r=0.27)
    soap((0.4, -0.55, 0), "#d9c29b", rot=math.radians(-12))
    soap((0.42, -0.55, 0.128), "#c77a58", rot=math.radians(8))


def category_hardware():
    studio(960, 1200, "#d9cbb4", camera=(1.1, -6.6, 2.85), target=(0.05, 0.0, 0.78), lens=84, aperture=3.4)
    arch(-0.15, 1.3, 1.9, 2.05, TEAL_DEEP)
    bucket((-0.45, 0.32, 0), TERRACOTTA, r=0.44, h=0.72)
    for i, (dx, dz) in enumerate([(0.0, 0.085), (0.17, 0.085), (0.34, 0.085), (0.085, 0.235), (0.255, 0.235), (0.17, 0.385)]):
        pipe((0.3 + dx, -0.35, dz), (0.42 + dx + i * 0.004, 0.95, dz))
    rope_coil((-0.42, -0.45, 0), r=0.33, turns=6, thickness=0.037)
    hammer((0.15, -0.78, 0), rot=math.radians(14))
    nuts((0.72, -0.66, 0), count=22, spread=0.26)


def category_furniture():
    studio(960, 1200, SAND, camera=(1.3, -7.0, 2.65), target=(0.0, 0.0, 1.08), lens=80, aperture=3.6)
    arch(0.05, 1.35, 1.9, 2.45, CLAY)
    stool((-0.42, 0.1, 0), h=1.05, r=0.44)
    lamp((-0.42, 0.1, 1.05), TEAL)
    plinth((0.62, 0.25, 0), (0.8, 0.8, 0.55), CREAM)
    vase((0.72, 0.25, 0.55), TERRACOTTA, h=0.72, r=0.27)
    dried_stems((0.72, 0.25, 1.24), h=0.62, count=9, color="#d9c9a4", seed=11)
    folded((0.4, 0.05, 0.55), [WHITE, TEAL], w=0.42, d=0.4, layer=0.1, rot=math.radians(14))
    basket((0.28, -0.62, 0), r=0.36, h=0.34)


def category_footwear():
    studio(960, 1200, "#e4d2ba", camera=(0.3, -4.7, 4.1), target=(0.0, 0.04, 0.3), lens=74, aperture=4.0)
    plinth((0, 0.05, 0), (1.0, 0.24), TEAL, round_=True)
    sandal((-0.28, 0.05, 0.24), TERRACOTTA, rot=math.radians(9), mirror=1)
    sandal((0.3, 0.02, 0.24), TERRACOTTA, rot=math.radians(-7), mirror=-1)
    plinth((0.66, 1.05, 0), (0.46, 0.46), CLAY, round_=True)
    sandal((0.66, 1.05, 0.46), INK, rot=math.radians(-35))
    sandal((-0.58, -0.86, 0), SAND_DEEP, rot=math.radians(48), mirror=-1)


def category_general():
    studio(960, 1200, SAND, camera=(1.0, -6.6, 2.7), target=(0.0, 0.0, 0.86), lens=84, aperture=3.4)
    arch(-0.05, 1.3, 1.9, 2.1, TEAL)
    plinth((0.05, 0.3, 0), (1.7, 1.0, 0.22), CREAM)
    tote((-0.35, 0.36, 0.22), SAND_DEEP, rot=math.radians(-8))
    vase((0.52, 0.4, 0.22), TERRACOTTA, h=0.82, r=0.27)
    basket((-0.5, -0.42, 0), r=0.34, h=0.32)
    carton((0.38, -0.34, 0), (0.62, 0.5, 0.38), rot=math.radians(-14))
    jar((0.38, -0.36, 0.38), WHITE, h=0.24, r=0.18)


def wholesale():
    """One, several, many: the idea behind prices by quantity."""
    studio(1600, 1200, TEAL_DEEP, camera=(1.4, -8.8, 3.55), target=(0.12, 0.1, 0.82), lens=84, aperture=3.2, key=1.15)
    size = (0.66, 0.56, 0.44)
    carton((-1.6, -0.25, 0), size, rot=math.radians(14))
    for i, (x, z) in enumerate([(-0.72, 0), (-0.02, 0), (-0.37, 0.441)]):
        carton((x, 0.0, z), size, rot=math.radians((i - 1) * 3), label=i != 1)
    rng = random.Random(9)
    for level, count in enumerate([3, 3, 2, 1]):
        for k in range(count):
            carton((0.72 + k * 0.67 + level * 0.12, 0.42 + rng.uniform(-0.04, 0.04), level * 0.441), size, rot=rng.uniform(-0.05, 0.05), label=(k + level) % 2 == 0, tape=TERRACOTTA if (k + level) % 3 else CREAM)
    jar((-0.95, -0.72, 0), WHITE, h=0.3, r=0.22)
    folded((0.25, -0.68, 0), [TERRACOTTA, WHITE, SAND_DEEP], w=0.7, d=0.46, layer=0.11, rot=math.radians(-10))


def offers():
    """A still life in terracotta for reduced prices (no figure, no percentage: those come from the catalog)."""
    studio(1200, 1200, TERRACOTTA, camera=(0.8, -6.8, 2.7), target=(0.02, 0.05, 0.86), lens=108, aperture=3.2)
    arch(0.05, 1.35, 1.8, 2.15, "#e7c3a8")
    plinth((-0.5, 0.25, 0), (0.55, 0.62), CREAM, round_=True)
    plinth((0.55, 0.12, 0), (0.9, 0.8, 0.34), SAND)
    vase((-0.5, 0.25, 0.62), TEAL, h=0.9, r=0.31)
    folded((0.55, 0.14, 0.34), [WHITE, TEAL, SAND], w=0.72, d=0.56, layer=0.12, rot=math.radians(8))
    cup((0.45, 0.1, 0.7), CREAM)
    bowl((-0.4, -0.74, 0), "#efe9df")
    soap((0.32, -0.68, 0), "#d9c29b", rot=math.radians(18))


SCENES = {
    "hero": hero,
    "hero-wide": hero_wide,
    "kitchen": category_kitchen,
    "textiles": category_textiles,
    "beauty": category_beauty,
    "hardware": category_hardware,
    "furniture": category_furniture,
    "footwear": category_footwear,
    "general": category_general,
    "wholesale": wholesale,
    "offers": offers,
}

for name, build in SCENES.items():
    if ONLY and name not in ONLY:
        continue
    build()
    bpy.context.scene.render.filepath = f"{OUT}/{name}.png"
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED {name} (denoise={bpy.context.scene.cycles.use_denoising})", flush=True)
