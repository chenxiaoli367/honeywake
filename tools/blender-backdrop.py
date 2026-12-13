# Blender backdrop factory: photoreal Olympus dawn/night scenes rendered
# with Cycles (real sun, volumetric haze, displaced mountains, cloud
# puffs, distant temples) and used as the isometric renderer's sky.
# Run: blender -b --python tools/blender-backdrop.py
import bpy, math, os, random
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "game", "sprites")
random.seed(7)

def mat(name, rgb, rough=0.8, emission=None, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        m.surface_render_method = "BLENDED"
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1)
        bsdf.inputs["Emission Strength"].default_value = 1.6
    return m

def scene(dawn):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 64
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 976
    sc.render.resolution_y = 800
    # Sky world gradient via nodes.
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    grad = nt.nodes.new("ShaderNodeTexGradient")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    if dawn:
        ramp.color_ramp.elements[0].color = (1.0, 0.62, 0.38, 1)
        ramp.color_ramp.elements[1].color = (0.30, 0.32, 0.68, 1)
    else:
        ramp.color_ramp.elements[0].color = (0.10, 0.16, 0.34, 1)
        ramp.color_ramp.elements[1].color = (0.02, 0.04, 0.12, 1)
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0, 0, math.radians(90))
    nt.links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], grad.inputs["Vector"])
    nt.links.new(grad.outputs["Color"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.25 if dawn else 0.7
    sc.world = world
    # Camera looking at the horizon.
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 32
    cam = bpy.data.objects.new("cam", cam_data)
    cam.location = (0, -26, 4.2)
    cam.rotation_euler = (math.radians(88), 0, 0)
    sc.collection.objects.link(cam)
    sc.camera = cam
    # Sun.
    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 4.2 if dawn else 0.7
    sun_data.color = (1.0, 0.78, 0.55) if dawn else (0.75, 0.85, 1.0)
    sun_data.angle = 0.06
    sun = bpy.data.objects.new("sun", sun_data)
    sun.rotation_euler = (math.radians(58), math.radians(18), math.radians(-32))
    sc.collection.objects.link(sun)
    # Sun/moon disc.
    bpy.ops.mesh.primitive_uv_sphere_add(
        location=(-13, 30, 13 if dawn else 15), segments=24, ring_count=16)
    disc = bpy.context.object
    disc.scale = (2.4, 2.4, 2.4) if dawn else (1.5, 1.5, 1.5)
    disc.data.materials.append(mat(
        "disc", (1, 0.9, 0.7) if dawn else (0.92, 0.95, 1.0),
        emission=(1, 0.82, 0.55) if dawn else (0.85, 0.9, 1.0)))
    # Mountain ranges: displaced cones in two depth layers.
    for layer, (y, hbase, rgb) in enumerate([
            (26, 9, (0.34, 0.30, 0.52) if dawn else (0.10, 0.14, 0.28)),
            (16, 6, (0.28, 0.26, 0.44) if dawn else (0.07, 0.10, 0.22))]):
        for i in range(9):
            x = -30 + i * 7.5 + random.uniform(-1.5, 1.5)
            h = hbase + random.uniform(-2, 3.5)
            bpy.ops.mesh.primitive_cone_add(
                location=(x, y + random.uniform(-2, 2), h / 2 - 2.5),
                radius1=random.uniform(5, 8), depth=h, vertices=7)
            peak = bpy.context.object
            peak.rotation_euler = (0, 0, random.uniform(0, 3))
            peak.data.materials.append(mat(f"peak{layer}", rgb, 0.95))
            disp = peak.modifiers.new("disp", "DISPLACE")
            tex = bpy.data.textures.new(f"noise{layer}{i}", "CLOUDS")
            tex.noise_scale = 1.4
            disp.texture = tex
            disp.strength = 1.1
    # Distant temples on the nearer ridge.
    marble = mat("marble", (0.94, 0.90, 0.82) if dawn else (0.55, 0.60, 0.72), 0.5)
    for tx, tz, s in [(-11, 3.4, 1.0), (9, 4.1, 1.25), (17, 2.8, 0.8)]:
        bpy.ops.mesh.primitive_cube_add(location=(tx, 13, tz))
        base = bpy.context.object
        base.scale = (2.2 * s, 1.2 * s, 0.25 * s)
        base.data.materials.append(marble)
        for cx in (-1.7, -0.6, 0.6, 1.7):
            bpy.ops.mesh.primitive_cylinder_add(
                location=(tx + cx * s, 12.4, tz + 1.1 * s),
                radius=0.22 * s, depth=2.0 * s, vertices=14)
            col = bpy.context.object
            col.data.materials.append(marble)
        bpy.ops.mesh.primitive_cone_add(
            location=(tx, 13, tz + 2.6 * s), radius1=2.6 * s,
            depth=1.1 * s, vertices=4)
        roof = bpy.context.object
        roof.rotation_euler = (0, 0, math.radians(45))
        roof.scale = (1, 0.55, 1)
        roof.data.materials.append(marble)
    # Cloud sea: flattened displaced spheres with soft material.
    cloud_rgb = (1.0, 0.92, 0.86) if dawn else (0.42, 0.50, 0.70)
    cloud_m = mat("cloud", cloud_rgb, 1.0, alpha=0.92)
    for i in range(46):
        x = random.uniform(-26, 26)
        y = random.uniform(-6, 14)
        z = random.uniform(-2.6, -0.6)
        bpy.ops.mesh.primitive_uv_sphere_add(
            location=(x, y, z), segments=20, ring_count=12)
        puff = bpy.context.object
        puff.scale = (random.uniform(2.4, 5.2), random.uniform(1.4, 2.6),
                      random.uniform(0.55, 1.0))
        puff.data.materials.append(cloud_m)
        bpy.ops.object.shade_smooth()
    return sc

for dawn, name in [(True, "backdrop-dawn"), (False, "backdrop-night")]:
    sc = scene(dawn)
    sc.render.filepath = os.path.join(OUT, name + ".jpg")
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 88
    bpy.ops.render.render(write_still=True)
    print("rendered", name)
print("backdrops done")
