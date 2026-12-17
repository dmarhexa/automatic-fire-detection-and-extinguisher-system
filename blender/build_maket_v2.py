import bpy, math, random, os
from mathutils import Vector
random.seed(6)
D=os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene.collection
def mat(n,c,r=.6,met=0,em=None,es=1,a=1,tex=None):
    m=bpy.data.materials.new('M_'+n); m.use_nodes=True
    b=m.node_tree.nodes['Principled BSDF']
    lin=lambda h:[((int(h[i:i+2],16)/255)/1.055+.0521)**2.4 for i in (0,2,4)]+[1]
    b.inputs['Base Color'].default_value=lin(c); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=met
    if em: b.inputs['Emission Color'].default_value=lin(em); b.inputs['Emission Strength'].default_value=es
    if a<1: b.inputs['Alpha'].default_value=a
    if tex:
        t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(D+'/textures/'+tex)
        m.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
    return m
white=mat('white','D8D5CC'); ply=mat('ply','C9A77C',tex='plywood.jpg'); dark=mat('edge','5A3D25')
red=mat('red','B5161A',em='C81E1E',es=.7); black=mat('black','151515',.4); metal=mat('metal','B8B8B8',.3,.9)
pcb=mat('pcb','1466A8',.4); led=mat('led','30FF70',em='30FF70',es=3); blue=mat('blue','1236D0',em='1236D0',es=.8)
hose=mat('hose','DCE6EA',.1,a=.35); floor=mat('floor','E8A0A0')
greens=[mat('leaf%d'%i,c,.5) for i,c in enumerate(['2F6B22','478A2C','65A33A'])]
stones=[mat('stone%d'%i,c,.8) for i,c in enumerate(['D6CCB8','BBB09B','E2DACA'])]
def mesh(n,v,f,m,part=None,parent=None,uv=False):
    d=bpy.data.meshes.new(n); d.from_pydata(v,[],f); d.materials.append(m)
    u=d.uv_layers.new()
    for p in d.polygons:
        ax=max(range(3),key=lambda i:abs(p.normal[i])); i,j=[k for k in range(3) if k!=ax]
        for li in p.loop_indices:
            co=d.vertices[d.loops[li].vertex_index].co; u.data[li].uv=(co[i],co[j])
    o=bpy.data.objects.new(n,d); S.objects.link(o)
    if part: o['part']=part
    if parent: o.parent=parent
    return o
def box(n,x,y,z,w,d,h,m,**k):
    v=[(x+a*w/2,y+b*d/2,z+c*h) for a in(-1,1) for b in(-1,1) for c in(0,1)]
    f=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    return mesh(n,v,f,m,**k)
def cyl(n,p,q,r,m,part=None,seg=20):
    p,q=Vector(p),Vector(q); a=(q-p).normalized(); s=a.orthogonal().normalized(); t=a.cross(s)
    ring=[s*math.cos(i/seg*math.tau)*r+t*math.sin(i/seg*math.tau)*r for i in range(seg)]
    v=[p+c for c in ring]+[q+c for c in ring]
    f=[(i,(i+1)%seg,(i+1)%seg+seg,i+seg) for i in range(seg)]+[tuple(range(seg))[::-1],tuple(range(seg,2*seg))]
    return mesh(n,v,f,m,part)
def empty(n,loc):
    o=bpy.data.objects.new(n,None); o.location=loc; S.objects.link(o); return o
def bush(x,y,z,rx,ry,rz,n):
    for g,m in enumerate(greens):
        v=[];f=[]
        for _ in range(n//3):
            while True:
                p=Vector([random.uniform(-1,1) for i in range(3)])
                if p.length<=1 and p.z>-.4: break
            c=Vector((x+p.x*rx,y+p.y*ry,z+(p.z+.4)*rz))
            a=Vector([random.gauss(0,1) for i in range(3)]).normalized(); b=a.orthogonal().normalized()
            k=len(v)
            v+=[c+a*.1*math.cos(i*math.tau/7)+b*.065*math.sin(i*math.tau/7) for i in range(7)]
            f.append(tuple(range(k,k+7)))
        mesh('bush',v,f,m)
def pebbles(x0,x1,y0,y1,z,n):
    for m in stones:
        v=[];f=[]
        for _ in range(n//3):
            c=Vector((random.uniform(x0,x1),random.uniform(y0,y1),z+.04)); r=random.uniform(.05,.11); k=len(v)
            v+=[c+Vector(q)*r for q in [(1,0,0),(.5,.8,0),(-.6,.7,0),(-1,0,0),(-.5,-.8,0),(.6,-.7,0),(0,0,.6),(0,0,-.5)]]
            for i in range(6): f+=[(k+i,k+(i+1)%6,k+6),(k+(i+1)%6,k+i,k+7)]
        mesh('gravel',v,f,m)
def fence(x0,y0,x1,y1,z):
    a,b=Vector((x0,y0,z)),Vector((x1,y1,z)); d=b-a; n=max(2,round(d.length/.34))
    for i in range(n+1):
        c=a+d*i/n; w=.09; t=.025
        u=d.normalized(); q=Vector((-u.y,u.x,0))
        v=[c+u*sx+q*sy+Vector((0,0,h)) for sy in(-t,t) for sx,h in [(-w,0),(w,0),(w,.36),(0,.48),(-w,.36)]]
        mesh('picket',v,[(0,1,2,3,4),(9,8,7,6,5)]+[(j,j+5,(j+1)%5+5,(j+1)%5) for j in range(5)],white)
    for h in(.1,.27): cyl('rail',a+Vector((0,0,h)),b+Vector((0,0,h)),.028,white,seg=6)
# alas, teras menyatu (belakang tertutup rapat), lubang air, tangga
box('base',0,0,0,5.6,4,.12,white)
box('back',.15,.7,.12,4.7,1.8,.7,white)
left=box('terraceL',-1.3,-.475,.12,1.8,.55,.7,white); box('terraceR',1.45,-.75,.12,2.1,1.1,.7,white)
steel=mat('steel','C9CDD0',.25,.9); water=mat('pool','4E9FC4',.2)
BX,BY=-1.35,.12
hole=cyl('hole',(BX,BY,.45),(BX,BY,1.2),.63,steel,seg=48); hole.hide_render=True
for o in [o for o in S.objects if o.name in('back','terraceL')]:
    md=o.modifiers.new('h','BOOLEAN'); md.object=hole; md.solver='EXACT'
    bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier='h')
bpy.data.objects.remove(hole)
ring=[(BX+math.cos(i/48*math.tau)*r,BY+math.sin(i/48*math.tau)*r,h) for r,h in [(.6,.46),(.6,.87),(.67,.87),(.67,.79)] for i in range(48)]
mesh('basin',ring,[(j*48+i,j*48+(i+1)%48,(j+1)*48+(i+1)%48,(j+1)*48+i) for j in range(3) for i in range(48)],steel)
cyl('basin_floor',(BX,BY,.44),(BX,BY,.47),.615,steel,seg=48)
cyl('water',(BX,BY,.66),(BX,BY,.68),.595,water,seg=48)
for i in range(2): box('step',.07+i*.22,-1.025,.12,.22,.55,.7*(i+1)/3,white)
box('landing',0,-.475,.12,.8,.55,.7,white)
for q in [(-2.2,-.75,-.45,-.75),(-2.2,-.75,-2.2,1.6),(-2.2,1.6,2.5,1.6),(2.5,-1.3,2.5,1.6),(.42,-1.3,2.5,-1.3)]: fence(*q,.82)
pebbles(-.85,-.48,-1.4,-.85,.12,75)
# rumah
hx,hy,z=1.15,.75,.82
walls=empty('grp_walls',(0,0,0)); roof=empty('grp_roof',(0,0,0))
def gable(y,n):
    v=[(hx-.65,y,z),(hx+.65,y,z),(hx+.65,y,z+.85),(hx,y,z+1.4),(hx-.65,y,z+.85)]
    mesh(n,v,[(0,1,2,3,4)],ply,parent=walls)
cx=hx-.2
arch=[(cx+.3*math.cos(i*math.pi/12),hy-.45,z+.6+.3*math.sin(i*math.pi/12)) for i in range(12,-1,-1)]
mesh('wall_front',[(hx-.65,hy-.45,z),(cx-.3,hy-.45,z)]+arch+[(cx+.3,hy-.45,z),(hx+.65,hy-.45,z),(hx+.65,hy-.45,z+.85),(hx,hy-.45,z+1.4),(hx-.65,hy-.45,z+.85)],
  [tuple(range(20))],ply,parent=walls)
gable(hy+.45,'wall_back')
for sx in(-.65,.65): box('wall_side',hx+sx,hy,z,.04,.9,.85,ply,parent=walls)
for s in(-1,1):
    v=[(hx,hy-.56,z+1.45),(hx+s*.79,hy-.56,z+.77),(hx+s*.79,hy+.56,z+.77),(hx,hy+.56,z+1.45)]
    mesh('roof',v+[(a,b,c+.06) for a,b,c in v],[(0,1,2,3),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],ply,parent=roof)
    cyl('trim',v[0],v[1],.022,dark,seg=6)
for sx in(-1,1):
    cyl('slot',(hx+sx*.3,hy-.3,z+1.24),(hx+sx*.3,hy+.0,z+1.24),.022,black,seg=6)
fy=hy-.462
box('floor_in',hx,hy,z,1.26,.88,.015,ply)
for dx in(-.08,.08):
    for dz in(-.11,.11): box('window',hx+.36+dx,fy,z+.5+dz-.09,.12,.01,.18,dark)
# komponen
cyl('part_buzzer',(hx+.36,fy,z+.52),(hx+.36,fy-.13,z+.52),.11,black,'buzzer')
cyl('buzzer_hole',(hx+.36,fy-.13,z+.52),(hx+.36,fy-.14,z+.52),.025,metal,'buzzer')
my=hy-.2
box('mq2_post',cx,my+.05,z,.07,.05,.25,dark,part='gas')
box('mq2_pcb',cx,my,z+.22,.36,.04,.32,pcb,part='gas')
cyl('part_gas',(cx,my,z+.39),(cx,my-.17,z+.39),.13,metal,'gas')
tx,ty=-.6,.75
cyl('tower',(tx,ty,.12),(tx,ty,3.0),.15,white)
box('part_flame',tx+.02,ty-.18,1.9,.48,.05,.2,pcb,part='flame')
box('flame_led',tx-.08,ty-.22,1.97,.06,.03,.06,led,part='flame')
cyl('flame_eye',(tx+.26,ty-.2,2.0),(tx+.4,ty-.2,2.0),.035,black,'flame')
for i,c in enumerate(['E07820','D8C020','C03020']):
    w=mat('wire%d'%i,c); zz=1.94+i*.06; wx=tx-.26-i*.04
    pts=[(tx-.21,ty-.18,zz),(wx,ty-.18,zz),(wx,ty-.18,.82)]
    for p,q in zip(pts,pts[1:]): cyl('wire',p,q,.013,w,'flame',8)
box('wire_clip',tx-.23,ty-.18,1.35,.2,.045,.05,white,part='flame')
cyl('nozzle',(tx,ty,3.02),(tx+1.6,ty,3.02),.035,black,'pump'); cyl('tip',(tx+1.5,ty,3.02),(tx+1.68,ty,3.02),.055,black,'pump')
P=[Vector(p) for p in [(BX+.2,BY,.75),(-2.3,.0,3.0),(-1.5,.75,3.6),(tx,ty,3.05)]]
B=[sum((P[i]*math.comb(3,i)*(1-t)**(3-i)*t**i for i in range(4)),Vector()) for t in [j/24 for j in range(25)]]
for p,q in zip(B,B[1:]): cyl('hose',p,q,.05,hose,'pump',10)
cyl('part_pump',(BX-.25,BY-.05,.72),(BX+.15,BY,.72),.14,white,'pump'); cyl('pump_out',(BX+.12,BY,.72),(BX+.2,BY,.86),.05,white,'pump')
ly=-1.3
box('lcd_frame',1.45,ly-.02,.17,1.5,.05,.5,black,part='lcd'); box('lcd_glow',1.45,ly-.05,.2,1.38,.02,.44,blue,part='lcd')
s=mesh('LCD_Screen',[(.82,ly-.065,.24),(2.08,ly-.065,.24),(2.08,ly-.065,.6),(.82,ly-.065,.6)],[(0,1,2,3)],blue,'lcd')
for l,u in zip(s.data.uv_layers[0].data,[(0,0),(1,0),(1,1),(0,1)]): l.uv=u
# tanaman
pot=mat('pot','E6E3DA',.35); soil=mat('soil','4A3524',.9)
cyl('vas',(-1.45,-1.45,.12),(-1.45,-1.45,.52),.34,pot,seg=40)
cyl('vas_bibir',(-1.45,-1.45,.47),(-1.45,-1.45,.55),.39,pot,seg=40)
cyl('vas_tanah',(-1.45,-1.45,.54),(-1.45,-1.45,.565),.34,soil,seg=40)
for b in [(-1.45,-1.45,.47,.45,.42,.42,750),(.75,-1.62,.12,.5,.28,.3,300),(1.35,-1.65,.12,.3,.22,.2,120),(2.7,-.2,.12,.28,.55,.7,400),
 (2.5,-1.65,.12,.22,.2,.18,90),(-1.9,.95,.82,.3,.3,.35,210),(-.45,.3,.82,.33,.3,.35,270),(-.15,.55,.82,.4,.35,.42,360),
 (.75,-.75,.82,.34,.3,.32,240),(2.2,-.2,.82,.32,.32,.35,240),(tx,ty,2.93,.28,.25,.25,180)]: bush(*b)
for n,l in dict(anchor_gas=(cx,my-.2,z+.39),anchor_flame=(tx,ty-.2,2.0),anchor_buzzer=(hx+.36,fy-.15,z+.52),anchor_lcd=(1.45,ly-.08,.42),
  anchor_pump=(BX,BY,.85),fx_fire=(tx+.75,ty-.5,1.6),fx_smoke_in=(cx,fy-.1,z+.6),fx_smoke_out=(hx,hy,z+1.55),fx_water=(tx+1.7,ty,3.02),fx_alarm=(hx+.36,fy-.2,z+.52)).items(): empty(n,l)
bpy.ops.wm.save_as_mainfile(filepath=D+'/smart-fire-maket.blend')
bpy.ops.export_scene.gltf(filepath=D+'/../assets/models/maket.glb',export_format='GLB',export_extras=True)
if os.environ.get('SHOT'):
    c=bpy.data.cameras.new('c'); c.lens=60; o=bpy.data.objects.new('c',c); S.objects.link(o)
    o.location=(-5.2,-8.2,6.4); o.rotation_euler=(math.radians(58),0,math.radians(-32)); sc=bpy.context.scene; sc.camera=o
    L=bpy.data.lights.new('s','SUN'); L.energy=3; l=bpy.data.objects.new('s',L); l.rotation_euler=(.7,.3,0); S.objects.link(l)
    sc.world=bpy.data.worlds.new('w'); sc.world.color=(.12,.12,.13)
    sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.render.resolution_x=900; sc.render.resolution_y=600; sc.render.filepath='/home/claude/shot.png'
    bpy.ops.render.render(write_still=True)
