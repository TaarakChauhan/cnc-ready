"""Build stylized CNC Ready art in Blender; export a compact offline game pack."""
from pathlib import Path
import base64, json, struct, math, sys
import bpy

ROOT = Path(__file__).resolve().parent.parent
PALETTE = {
  'ivory': (0xd4e3e7,.16,.34), 'indigo': (0x294458,.29,.39),
  'navy': (0x142b3a,.12,.44), 'black': (0x17232b,.04,.56),
  'steel': (0x8096a5,.76,.30), 'silver': (0xcddbe5,.72,.30),
  'darkSteel': (0x3f5766,.58,.40), 'gold': (0xeeb34e,.31,.37),
  'blue': (0x397792,.32,.40), 'turquoise': (0x77efdc,.25,.29),
  'pale': (0xe9fbff,.06,.42), 'rubber': (0x232f33,0,.69),
  'red': (0xe66a50,.12,.39), 'green': (0x57ac82,.21,.43),
  'wood': (0xa8805e,.09,.57),
}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
collections={}; materials={}; pieces={}
def vec(x,y,z): return (x,-z,y)  # game Y-up to Blender Z-up
def linear(v): return v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4
for key,(hexcol,metal,rough) in PALETTE.items():
    mat=bpy.data.materials.new(key); mat.use_nodes=True
    rgba=tuple(linear(((hexcol>>shift)&255)/255) for shift in (16,8,0))+(1,)
    mat.diffuse_color=rgba; mat.metallic=metal; mat.roughness=rough
    bs=mat.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=rgba
    bs.inputs['Metallic'].default_value=metal; bs.inputs['Roughness'].default_value=rough
    if key in ('turquoise','pale'):
        bs.inputs['Emission Color'].default_value=rgba
        bs.inputs['Emission Strength'].default_value=.45 if key=='pale' else .23
    materials[key]=mat

def group(obj, role, color, name):
    if role not in collections:
        c=bpy.data.collections.new(role)
        scene.collection.children.link(c); collections[role]=c
    for c in list(obj.users_collection): c.objects.unlink(obj)
    collections[role].objects.link(obj)
    obj.name=name; obj.data.materials.clear(); obj.data.materials.append(materials[color])
    pieces.setdefault(role,[]).append((obj,color))
    return obj

def bevel(obj,w,seg=2):
    if not w: return
    mod=obj.modifiers.new('Machined edge highlight','BEVEL')
    mod.width=w; mod.segments=seg
    mod.limit_method='ANGLE'; mod.harden_normals=True
    normal=obj.modifiers.new('Face-weighted normals','WEIGHTED_NORMAL')
    normal.keep_sharp=True; normal.weight=50

def box(role,color,name,x,y,z,w,h,d,edge=.018):
    bpy.ops.mesh.primitive_cube_add(size=1,location=vec(x,y,z))
    ob=bpy.context.object; ob.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bevel(ob,edge)
    return group(ob,role,color,name)

def cyl(role,color,name,x,y,z,r,h,n=16,axis='y',edge=.009):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=h,location=vec(x,y,z))
    ob=bpy.context.object
    if axis=='z': ob.rotation_euler.x=math.pi/2
    if axis=='x': ob.rotation_euler.y=math.pi/2
    for poly in ob.data.polygons:
        if len(poly.vertices)==4: poly.use_smooth=True
    bevel(ob,edge,1)
    return group(ob,role,color,name)

def label(role,color,name,body,x,y,z,size):
    curve=bpy.data.curves.new(name,'FONT');curve.body=body;curve.size=size
    curve.align_x='CENTER';curve.align_y='CENTER';curve.resolution_u=2
    ob=bpy.data.objects.new(name,curve); scene.collection.objects.link(ob)
    ob.location=vec(x,y,z);ob.rotation_euler.x=math.pi/2
    bpy.context.view_layer.objects.active=ob
    bpy.ops.object.select_all(action='DESELECT');ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    return group(bpy.context.object,role,color,name)

b=box; c=cyl
# VMC enclosure: dark cast base, petrol-blue doors, ivory powder coat, amber identifiers.
r='millShell'
b(r,'rubber','Oil-resistant plinth',0,.11,0,2.26,.19,1.70,.038)
b(r,'indigo','Coolant cabinet',0,.38,.01,2.12,.40,1.58,.042)
b(r,'navy','Toe recess',0,.232,.807,2.03,.095,.05,.014)
b(r,'gold','Safety rail',0,.629,.828,2.09,.061,.069,.010)
b(r,'darkSteel','Splash wall',0,1.15,-.705,2.12,1.33,.19)
b(r,'steel','Machine bed',-.08,.75,.13,1.59,.126,1.05,.022)
for i in range(5):
    b(r,'navy','T-slot '+str(i),-.08,.815,-.15+i*.139,1.44,.008,.028,.002)
for side in (-1,1):
    x=1.021*side
    b(r,'ivory','Sealed side housing',x,1.142,-.022,.206,1.26,1.57,.044)
    b(r,'indigo','Service panel',side*1.127,1.082,-.16,.036,.75,.98,.016)
    b(r,'navy','Service panel inset',side*1.147,1.095,-.14,.017,.625,.82,.009)
    for i in range(7):
        b(r,'darkSteel','Side cooling louver',side*1.157,1.275-i*.053,-.165,.022,.022,.64,.008)
    for y in (.74,1.47):
        for z in (-.575,.295):
            c(r,'steel','Service bolt',side*1.159,y,z,.018,.01,8,'x',.001)
b(r,'indigo','Stepped mast',-.03,1.223,-.517,.52,.94,.22,.03)
b(r,'black','Spindle guide',-.03,1.233,-.385,.33,.78,.052,.02)
for x in (-.157,.095): b(r,'steel','Linear guide rail',x,1.24,-.351,.037,.70,.02,.003)
b(r,'ivory','Roof cowling',0,1.786,-.045,2.27,.176,1.62,.045)
b(r,'indigo','Roof spine',-.14,1.882,-.18,1.60,.048,1.12,.013)
b(r,'navy','Front fascia',-.185,1.72,.819,1.58,.185,.082,.025)
b(r,'gold','Fascia model block',-.77,1.718,.868,.315,.102,.016,.009)
label(r,'navy','Model number','01',-.77,1.719,.88,.067)
label(r,'pale','Mill branding','CNC READY',-.155,1.718,.871,.096)
b(r,'pale','Task light',-.226,1.616,.525,1.19,.047,.03,.007)
b(r,'navy','Drive side fairing',.78,1.214,.768,.459,.891,.254,.051)
b(r,'darkSteel','Pendant frame',.842,1.335,.943,.364,.518,.121,.029)
b(r,'black','Screen gasket',.842,1.423,1.01,.269,.211,.032,.013)
b(r,'turquoise','Operator LCD',.842,1.433,1.03,.232,.159,.015,.008)
for i in range(3):
    b(r,'indigo','Screen telemetry',.832,1.471-i*.033,1.04,.176-i*.023,.009,.007,.001)
for row in range(2):
    for ix in range(4):
        b(r,'gold' if ix==3 else 'ivory','Keypad button',.746+ix*.063,1.276-row*.039,1.014,.040,.022,.022,.003)
c(r,'red','Emergency stop cap',.921,1.097,1.006,.052,.048,16,'z')
c(r,'gold','Emergency stop collar',.921,1.097,.982,.068,.024,16,'z')
for x in (-.741,.384):
    b(r,'black','Cabinet door',x,.431,.823,.706,.258,.048,.015)
    b(r,'indigo','Inset panel',x,.434,.853,.652,.213,.019,.011)
    b(r,'steel','Door pull',x,.482,.879,.220,.041,.052,.014)
for i in range(7):
    b(r,'navy','Lower intake slot',-.932+i*.055,.377,.865,.031,.047,.014,.005)
c(r,'navy','Beacon base',.91,1.925,-.70,.105,.101,16)
c(r,'steel','Beacon mast',.91,1.989,-.70,.049,.09,12)

# Valve-style sliding guard. Use independent geometry so the existing game state drives it.
r='millDoor'
for x in (-.747,.747): b(r,'indigo','Guard upright',x,0,0,.084,.830,.074,.018)
for y in (-.383,.383): b(r,'indigo','Guard rail',0,y,0,1.53,.104,.077,.020)
for y in (-.333,.334): b(r,'steel','Window reveal',0,y,.014,1.414,.018,.044,.004)
for dy in (-.126,.126):
    b(r,'steel','Grab handle mount',.585,dy,.067,.081,.068,.099,.016)
b(r,'gold','Sliding-door grab handle',.585,0,.116,.061,.30,.06,.013)
b(r,'gold','Window ID strip',-.523,-.263,.035,.275,.066,.022,.007)
label(r,'navy','Window ID label','VMC',-.523,-.263,.05,.044)

r='millHead'
b(r,'ivory','Moving spindle carriage',0,.022,0,.665,.215,.44,.028)
b(r,'indigo','Spindle mounting plate',0,-.104,0,.58,.067,.33,.016)
b(r,'gold','Carriage serial stripe',0,.020,.230,.43,.044,.026,.007)
c(r,'steel','Spindle nose cap',0,-.149,.012,.132,.08,24)
r='millTool'
c(r,'darkSteel','Tool collar',0,-.196,.012,.083,.120,20)
c(r,'silver','Carbide shaft',0,-.292,.012,.052,.142,20)
c(r,'gold','Cutter tip',0,-.374,.012,.044,.073,14)
for i in range(3):
    a=i*math.tau/3
    tooth=b(r,'silver','Cutter flute marker',math.cos(a)*.031,-.37,.012+math.sin(a)*.031,.032,.065,.024,.004)
    tooth.rotation_euler.z=-a
r='millJaw'
b(r,'darkSteel','Tool vise body',0,-.019,0,.153,.154,.506,.015)
b(r,'steel','Hardened jaw',0,.05,0,.160,.061,.495,.009)
for z in (-.16,0,.16): c(r,'black','Recessed bolt',0,.084,z,.024,.012,10,edge=.001)
r='millVise'
b(r,'navy','Vise base plate',0,-.012,0,1.045,.064,.647,.016)
for z in (-.264,.264): b(r,'steel','Vise guide slot',0,.024,z,.918,.018,.045,.003)

r='stock'
b(r,'silver','Aluminum billet',0,.089,0,.172,.164,.431,.014)
for z in (-.137,.126):
    b(r,'steel','Saw cut gloss band',0,.172,z,.140,.002,.021,.0007)

# Single closed angle-bracket mesh, with actual through holes.
r='bracket'
outline=[(0,0),(26,0),(26,10),(10,10),(10,26),(0,26)]
xy=[((x-13)/65,(y-13)/65) for x,y in outline]
verts=[vec(x,h,z) for h in (.018,.100) for x,z in xy]
n=len(xy)
faces=[list(range(n-1,-1,-1)), list(range(n,2*n))]
faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
# Recalculate after converting the mirrored footprint.
mesh=bpy.data.meshes.new('Bracket blank'); mesh.from_pydata(verts,[],faces);mesh.update()
part=bpy.data.objects.new('Two-hole angle bracket',mesh);scene.collection.objects.link(part)
bpy.context.view_layer.objects.active=part; bpy.ops.object.select_all(action='DESELECT');part.select_set(True)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
for x,z in [(5,19),(19,5)]:
    bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=2/65,depth=.39,location=vec((x-13)/65,.055,(z-13)/65))
    drill=bpy.context.object;mod=part.modifiers.new('Mounting through hole','BOOLEAN')
    mod.operation='DIFFERENCE';mod.object=drill
    bpy.context.view_layer.objects.active=part
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(drill,do_unlink=True)
bevel(part,.008,2)
group(part,r,'silver','Finished aluminum bracket')

r='rack'
b(r,'indigo','Pallet skids',0,.093,0,1.44,.16,.96,.022)
for x in (-.63,.63):
    for z in (-.38,.38):
        b(r,'blue','Rack upright',x,.85,z,.092,1.57,.09,.014)
        b(r,'steel','Anchor plate',x,.162,z,.18,.036,.16,.005)
    for y in (.445,.853,1.265): b(r,'darkSteel','Rack cross brace',x,y,0,.081,.088,.83,.011)
for y in (.419,.830,1.242):
    b(r,'darkSteel','Shelf deck',0,y,0,1.27,.064,.85,.008)
    b(r,'gold','Shelf edge',0,y,.431,1.36,.082,.041,.008)
    for x in (-.43,-.144,.144,.43):
        b(r,'silver','Rack billet',x,y+.091,-.043,.205,.106,.485,.013)
        b(r,'steel','Rack billet groove',x,y+.144,-.018,.169,.002,.028,.001)
b(r,'navy','Raw stock nameplate',0,1.526,.418,.735,.164,.051,.016)
label(r,'pale','Rack text','AL / STOCK',0,1.530,.45,.086)

r='tray'
b(r,'green','Pickup tray base',0,.084,0,.88,.094,.59,.023)
for x in (-.418,.418): b(r,'darkSteel','Tray rim',x,.131,0,.044,.087,.556,.009)
b(r,'darkSteel','Rear tray rim',0,.138,-.271,.845,.084,.053,.010)
for x in (-.35,.35): b(r,'gold','Sight stripe',x,.135,.034,.026,.008,.408,.003)

r='counter'
b(r,'navy','Order desk plinth',0,.079,0,5.09,.144,.83,.028)
b(r,'indigo','Order desk cabinet',0,.467,0,5.05,.735,.81,.048)
b(r,'wood','Rounded service countertop',0,.955,0,5.17,.133,.919,.042)
b(r,'gold','Front counter trim',0,.848,-.410,4.96,.040,.038,.007)
for x in (-1.69,0,1.69):
    b(r,'blue','Cabinet insert',x,.478,-.414,1.524,.595,.055,.022)
    b(r,'steel','Cabinet pull',x,.651,-.458,.42,.046,.068,.011)
b(r,'indigo','Order terminal',1.49,1.184,-.006,.445,.286,.334,.028)
b(r,'black','Terminal bezel',1.49,1.212,-.177,.361,.197,.042,.011)
b(r,'turquoise','Terminal screen',1.49,1.224,-.204,.294,.132,.016,.007)
c(r,'gold','Service bell',-1.73,1.067,-.177,.116,.09,20)
for x in (-.79,.21): b(r,'darkSteel','Orders mat edge',x,1.031,.115,.034,.019,.315,.003)

def pack():
    dep=bpy.context.evaluated_depsgraph_get(); out={}
    for role, source in pieces.items():
        mats={}
        for ob,color in source:
            ev=ob.evaluated_get(dep); geo=ev.to_mesh()
            geo.calc_loop_triangles()
            coord,normal,index,dedupe=mats.setdefault(color,([],[],[],{}))
            world=ev.matrix_world
            basis=world.to_3x3().inverted_safe().transposed()
            for tri in geo.loop_triangles:
                for v,il in zip(tri.vertices,tri.loops):
                    p=world @ geo.vertices[v].co
                    n=(basis @ geo.corner_normals[il].vector).normalized()
                    xyz=tuple(round(u*10000) for u in (p.x,p.z,-p.y))
                    nor=tuple(round(127*u) for u in (n.x,n.z,-n.y))
                    key=xyz+nor
                    i=dedupe.get(key)
                    if i is None:
                        i=len(dedupe);dedupe[key]=i
                        coord.extend(xyz);normal.extend(nor)
                    index.append(i)
            ev.to_mesh_clear()
        encode=lambda kind,x: base64.b64encode(struct.pack('<'+str(len(x))+kind,*x)).decode()
        out[role]=[[m,encode('h',xyz),encode('b',n),encode('H',i)] for m,(xyz,n,i,_) in mats.items()]
        print(f'{role:12s} {sum(len(rec[2])//3 for rec in mats.values()):6d} triangles, {len(mats)} materials')
    generated=ROOT/'src/render/generated/workshop.js'
    generated.write_text('// Generated from art/build_assets.py by Blender. Do not edit by hand.\n' +
      'export const palette = '+json.dumps(PALETTE,separators=(',',':'))+';\n'+
      'export const workshop = '+json.dumps(out,separators=(',',':'))+';\n')

pack()
# The editable source opens as a gallery. The game pack above uses local coordinates.
def pose(role,xyz):
    if role not in collections: return
    pivot=bpy.data.objects.new(role+' pivot',None); collections[role].objects.link(pivot)
    pivot.empty_display_type='PLAIN_AXES';pivot.empty_display_size=.07
    for obj,color in pieces[role]: obj.parent=pivot
    pivot.location=vec(*xyz)
for role,xyz in {
    'millShell':(0,0,0),'millDoor':(-.22,1.209,.86),'millHead':(0,1.45,.15),
    'millTool':(0,1.45,.15),'millVise':(0,.80,.23),
    'stock':(-.39,.13,1.78),'bracket':(.73,.13,1.78),'tray':(.73,0,1.78),
    'rack':(-2.27,0,-.3),'counter':(1.73,0,3.4)
}.items():pose(role,xyz)
# Two live clamp positions assemble in the editable model as well.
pose('millJaw',(-.32,.877,.23))
pivot=bpy.data.objects.new('Right vise jaw pivot',None); collections['millJaw'].objects.link(pivot)
pivot.location=vec(.32,.877,.23)
for ob,color in pieces['millJaw']:
    dup=ob.copy(); dup.data=ob.data; collections['millJaw'].objects.link(dup);dup.parent=pivot
bpy.ops.object.select_all(action='DESELECT')
scene.unit_settings.system='METRIC'
scene['purpose']='Editable art for CNC Ready. Game play, collisions, and moving part states are implemented separately.'
from mathutils import Vector
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.shading.color_type='MATERIAL'
            space.region_3d.view_location=vec(.35,.75,.72)
            space.region_3d.view_distance=8.6
            space.region_3d.view_rotation=Vector((-5.2,7.7,-5.7)).to_track_quat('-Z','Y')
            space.overlay.show_floor=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/CNC Ready - Workshop Models.blend'))
