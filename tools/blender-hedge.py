import bpy, math, random
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
random.seed(7)
# hedge volume: displaced box core
bpy.ops.mesh.primitive_cube_add(size=1, location=(0,0,0.42))
core=bpy.context.object; core.scale=(1.05,0.30,0.42)
bpy.ops.object.transform_apply(scale=True)
mat=bpy.data.materials.new('leaf'); mat.use_nodes=True
bsdf=mat.node_tree.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value=(0.05,0.22,0.06,1)
bsdf.inputs['Roughness'].default_value=0.9
core.data.materials.append(mat)
# leaf clusters: instanced icospheres over surface
leaf_mats=[]
for c in [(0.10,0.38,0.10,1),(0.16,0.50,0.14,1),(0.28,0.62,0.20,1)]:
    m=bpy.data.materials.new('leaf'); m.use_nodes=True
    b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=c; b.inputs['Roughness'].default_value=0.85
    leaf_mats.append(m)
for i in range(1400):
    x=random.uniform(-0.52,0.52); y=random.uniform(-0.16,0.16)
    z=0.42+random.uniform(-0.38,0.42)
    if abs(y)<0.13 and z<0.78 and random.random()<0.6: continue
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,
        radius=random.uniform(0.028,0.055), location=(x,y,z))
    o=bpy.context.object
    o.data.materials.append(random.choice(leaf_mats))
# unified lighting: warm sun + cool fill (same as sprites)
bpy.ops.object.light_add(type='SUN', location=(3,-2,5))
sun=bpy.context.object; sun.data.energy=3.2
sun.rotation_euler=(math.radians(50),0,math.radians(35))
sun.data.color=(1.0,0.85,0.65)
bpy.ops.object.light_add(type='SUN', location=(-3,2,4))
fill=bpy.context.object; fill.data.energy=0.7
fill.rotation_euler=(math.radians(60),0,math.radians(-120))
fill.data.color=(0.65,0.75,1.0)
# iso camera
bpy.ops.object.camera_add(location=(4,-4,4))
cam=bpy.context.object
cam.rotation_euler=(math.radians(54.736),0,math.radians(45))
cam.data.type='ORTHO'; cam.data.ortho_scale=2.0
bpy.context.scene.camera=cam
sc=bpy.context.scene
sc.render.engine='CYCLES'; sc.cycles.samples=24
sc.cycles.device='CPU'; sc.render.film_transparent=True
sc.render.resolution_x=512; sc.render.resolution_y=384
sc.render.filepath='/tmp/hedge-iso.png'
bpy.ops.render.render(write_still=True)
print('hedge rendered')
