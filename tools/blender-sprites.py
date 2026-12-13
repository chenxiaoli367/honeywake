# Blender sprite factory for Honeywake's isometric renderer.
# Builds each entity from primitives, lights it like the game scene
# (warm key light upper-left, cool fill), and renders a transparent
# PNG billboard at the game's isometric angle.
# Run: blender -b --python tools/blender-sprites.py
import bpy, math, os
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "game", "sprites")
os.makedirs(OUT, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 256
    scene.render.resolution_y = 256
    scene.render.film_transparent = True
    # Orthographic camera at the isometric angle (45 / 35.264 degrees).
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 2.6
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    d = 10
    cam.location = (d * 0.7071, -d * 0.7071, d * 0.5774)
    direction = Vector((0, 0, 0.35)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    # Warm key light + cool fill, matching the garden palettes.
    for name, loc, energy, color in [
        ("key", (-4, -3, 6), 900, (1.0, 0.88, 0.70)),
        ("fill", (5, -2, 3), 260, (0.65, 0.78, 1.0)),
    ]:
        ld = bpy.data.lights.new(name, "POINT")
        ld.energy = energy
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        scene.collection.objects.link(lo)
    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.07, 0.14, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    scene.world = world

def mat(name, rgb, rough=0.55, metallic=0.0, alpha=1.0, emission=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        m.surface_render_method = "BLENDED"
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1)
        bsdf.inputs["Emission Strength"].default_value = 0.85
    return m

def sphere(loc, scale, material, name="s"):
    bpy.ops.mesh.primitive_uv_sphere_add(location=loc, segments=32, ring_count=20)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return o

def cone(loc, radius, depth, material, rot=(0, 0, 0), name="c"):
    bpy.ops.mesh.primitive_cone_add(location=loc, radius1=radius, depth=depth,
                                    rotation=rot, vertices=24)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return o

def torus(loc, major, minor, material, rot=(0, 0, 0), name="t"):
    bpy.ops.mesh.primitive_torus_add(location=loc, major_radius=major,
                                     minor_radius=minor, rotation=rot,
                                     major_segments=40, minor_segments=14)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return o

def cube(loc, scale, material, rot=(0, 0, 0), name="b"):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.data.materials.append(material)
    bev = o.modifiers.new("bev", "BEVEL")
    bev.width = 0.06
    bev.segments = 3
    return o

def render(name):
    bpy.context.scene.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name)

YELLOW = (0.98, 0.72, 0.16)
DARK = (0.13, 0.11, 0.10)
CREAM = (1.0, 0.93, 0.78)

def bee(body_rgb, stripe_rgb, angry=False):
    reset()
    body = mat("body", body_rgb, 0.42)
    stripe = mat("stripe", stripe_rgb, 0.5)
    cream = mat("cream", CREAM, 0.5)
    wing_m = mat("wing", (0.85, 0.93, 1.0), 0.15, alpha=0.45)
    # Abdomen along +X, head at front.
    sphere((-0.28, 0, 0.55), (0.62, 0.46, 0.46), body, "abdomen")
    for i, x in enumerate([-0.55, -0.22, 0.08]):
        s = sphere((x, 0, 0.55), (0.16, 0.475, 0.475), stripe, f"stripe{i}")
    sphere((0.42, 0, 0.58), (0.34, 0.34, 0.34), cream, "head")
    for side in (-1, 1):
        sphere((0.62, side * 0.16, 0.68), (0.075, 0.075, 0.09),
               mat("eye", (0.05, 0.04, 0.04), 0.25), "eye")
        w = sphere((-0.15, side * 0.34, 1.02), (0.42, 0.20, 0.045), wing_m, "wing")
        w.rotation_euler = (side * 0.55, -0.25, side * 0.35)
        cone((0.55, side * 0.14, 0.98), 0.022, 0.34, stripe,
             rot=(side * 0.5, -0.45, 0), name="antenna")
        sphere((0.66, side * 0.24, 1.13), 3 * (0.055,), mat("tip", YELLOW, 0.4), "tip")
    cone((-0.95, 0, 0.55), 0.10, 0.34, stripe, rot=(0, -math.pi / 2, 0), name="stinger")
    if angry:
        for side in (-1, 1):
            cube((0.66, side * 0.17, 0.82), (0.03, 0.13, 0.035), stripe,
                 rot=(side * -0.7, 0, 0), name="brow")

bee(YELLOW, DARK)
render("bee")
bee((0.96, 0.45, 0.14), DARK, angry=True)
render("warden")

# Hive: stacked golden rings with a dark doorway.
reset()
gold = mat("gold", (0.95, 0.66, 0.18), 0.45)
gold2 = mat("gold2", (0.88, 0.55, 0.12), 0.5)
for i, (z, r) in enumerate([(0.22, 0.62), (0.48, 0.68), (0.74, 0.60), (0.98, 0.44), (1.16, 0.26)]):
    torus((0, 0, z), r, 0.17, gold if i % 2 else gold2, name=f"ring{i}")
sphere((0.42, -0.42, 0.42), (0.20, 0.20, 0.26), mat("door", (0.16, 0.10, 0.05), 0.7), "door")
render("hive")

# Daisy: white petals, glowing golden heart, green stem leaves.
reset()
petal = mat("petal", (0.98, 0.97, 0.94), 0.5)
heart = mat("heart", (1.0, 0.78, 0.20), 0.4, emission=(1.0, 0.72, 0.18))
leaf = mat("leaf", (0.20, 0.55, 0.28), 0.6)
for k in range(9):
    a = k / 9 * math.tau
    p = sphere((math.cos(a) * 0.48, math.sin(a) * 0.48, 0.62),
               (0.34, 0.17, 0.07), petal, f"petal{k}")
    p.rotation_euler = (0, 0, a)
sphere((0, 0, 0.68), (0.30, 0.30, 0.20), heart, "heart")
cone((0, 0, 0.28), 0.07, 0.62, leaf, name="stem")
for side in (-1, 1):
    lf = sphere((side * 0.30, 0.08, 0.14), (0.34, 0.13, 0.05), leaf, "leaf")
    lf.rotation_euler = (0, side * 0.35, side * 0.5)
render("flower")

# Moon key: golden ring bow, shaft, crescent teeth.
reset()
key_m = mat("key", (1.0, 0.80, 0.28), 0.28, metallic=0.85, emission=(0.9, 0.65, 0.15))
torus((-0.42, 0, 0.78), 0.30, 0.085, key_m, rot=(0, math.pi / 2, 0), name="bow")
bpy.ops.mesh.primitive_cylinder_add(location=(0.18, 0, 0.78), radius=0.075,
                                    depth=0.85, rotation=(0, math.pi / 2, 0), vertices=20)
shaft = bpy.context.object
shaft.data.materials.append(key_m)
bpy.ops.object.shade_smooth()
cube((0.48, 0, 0.60), (0.07, 0.07, 0.20), key_m, name="tooth1")
cube((0.64, 0, 0.65), (0.07, 0.07, 0.15), key_m, name="tooth2")
sphere((-0.42, 0, 0.78), (0.13, 0.13, 0.13),
       mat("gem", (0.62, 0.80, 1.0), 0.2, emission=(0.45, 0.65, 1.0)), "gem")
render("key")

# Vine gate: two posts, arch, crossed vines, golden lock.
reset()
vine = mat("vine", (0.16, 0.42, 0.24), 0.65)
vine2 = mat("vine2", (0.24, 0.56, 0.30), 0.6)
lock_m = mat("lock", (1.0, 0.78, 0.25), 0.3, metallic=0.8, emission=(0.85, 0.6, 0.12))
for side in (-1, 1):
    bpy.ops.mesh.primitive_cylinder_add(location=(side * 0.55, 0, 0.62),
                                        radius=0.13, depth=1.24, vertices=16)
    post = bpy.context.object
    post.data.materials.append(vine)
    bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_cylinder_add(location=(0, 0, 1.28), radius=0.11,
                                    depth=1.34, rotation=(0, math.pi / 2, 0), vertices=16)
arch = bpy.context.object
arch.data.materials.append(vine2)
bpy.ops.object.shade_smooth()
for i, z in enumerate([0.35, 0.68, 1.0]):
    bpy.ops.mesh.primitive_cylinder_add(location=(0, 0, z), radius=0.055,
                                        depth=1.1, rotation=(0, math.pi / 2, 0), vertices=12)
    bar = bpy.context.object
    bar.data.materials.append(vine if i % 2 else vine2)
    bpy.ops.object.shade_smooth()
cube((0, -0.10, 0.68), (0.20, 0.10, 0.24), lock_m, name="lock")
torus((0, -0.10, 0.94), 0.13, 0.04, lock_m, rot=(math.pi / 2, 0, 0), name="shackle")
render("gate")

print("sprites done:", sorted(os.listdir(OUT)))

# Temple hive: marble platform, four Doric columns, pediment, golden dome.
reset()
marble = mat("marble", (0.96, 0.93, 0.87), 0.38)
marble2 = mat("marble2", (0.88, 0.84, 0.76), 0.45)
temple_gold = mat("templegold", (0.85, 0.64, 0.16), 0.32, metallic=0.75,
                  emission=(0.55, 0.38, 0.08))
cube((0, 0, 0.10), (0.78, 0.62, 0.10), marble2, name="platform")
cube((0, 0, 0.24), (0.68, 0.52, 0.06), marble, name="step")
for sx in (-0.52, -0.18, 0.18, 0.52):
    bpy.ops.mesh.primitive_cylinder_add(location=(sx, -0.38, 0.68), radius=0.085,
                                        depth=0.82, vertices=20)
    col = bpy.context.object
    col.data.materials.append(marble)
    bpy.ops.object.shade_smooth()
    cube((sx, -0.38, 1.12), (0.12, 0.12, 0.05), marble2, name="capital")
cube((0, 0.18, 0.68), (0.58, 0.30, 0.42), mat("cella", (0.30, 0.22, 0.14), 0.7), name="cella")
cube((0, -0.05, 1.20), (0.78, 0.58, 0.07), marble, name="architrave")
# Pediment: triangular prism via rotated cube pair approximation.
for side in (-1, 1):
    roof = cube((side * 0.38, -0.05, 1.42), (0.46, 0.58, 0.06), marble2,
                rot=(0, side * 0.52, 0), name="pediment")
sphere((0, -0.05, 1.52), (0.30, 0.30, 0.26), temple_gold, "dome")
sphere((0, -0.05, 1.82), (0.09, 0.09, 0.09), temple_gold, "finial")
sphere((0, -0.42, 0.62), (0.17, 0.08, 0.24),
       mat("glowdoor", (1.0, 0.80, 0.35), 0.4, emission=(1.0, 0.72, 0.22)), "glowdoor")
render("hive")
print("temple hive done")
