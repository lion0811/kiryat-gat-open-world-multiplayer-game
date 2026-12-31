"""Blender (bpy) script: Microsoft Rocketbox FBX (MIT) -> compact web GLBs.
usage: python convert_people.py avatar <srcdir> <out.glb> | anims <dir> <out.glb> <m|f>"""
import bpy, sys, glob, os, re
import numpy as np
mode,src,out=sys.argv[1:4]
bpy.ops.wm.read_factory_settings(use_empty=True)
def tex(path,size,alpha=None):
    im=bpy.data.images.load(path); im.scale(size,size); return im
if mode=='avatar':
    f=[p for p in glob.glob(src+'/*.fbx')][0]
    bpy.ops.import_scene.fbx(filepath=f)
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
    for o in list(bpy.data.objects):
        if o.type=='EMPTY': bpy.data.objects.remove(o)
    keep=lambda n: not re.search(r'Eye|Jaw|Lip|Tongue|Mouth|Masseter|Caninus|Cheek|Nose|Finger\d[12]$',n)
    for me in [o for o in bpy.data.objects if o.type=='MESH']:
        bones=arm.data.bones
        for vg in list(me.vertex_groups):
            if vg.name in bones and not keep(vg.name):
                b=bones[vg.name]
                while not keep(b.name): b=b.parent
                t=me.vertex_groups.get(b.name) or me.vertex_groups.new(name=b.name); i=vg.index
                for v in me.data.vertices:
                    for g in v.groups:
                        if g.group==i and g.weight>0: t.add([v.index],g.weight,'ADD'); break
                me.vertex_groups.remove(vg)
        md=me.modifiers.new('d','DECIMATE'); md.ratio=.62; md.use_collapse_triangulate=True
        bpy.context.view_layer.objects.active=me
        bpy.ops.object.modifier_move_to_index(modifier='d',index=0); bpy.ops.object.modifier_apply(modifier='d')
        for m in me.data.materials:
            nt=m.node_tree; nt.nodes.clear(); o=nt.nodes.new('ShaderNodeOutputMaterial'); p=nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(p.outputs[0],o.inputs[0])
            p.inputs['Metallic'].default_value=0; p.inputs['Roughness'].default_value=.78
            part=re.search(r'(body|head|opacity)',m.name).group(1)
            c=glob.glob(src+f'/*_{part}_color.tga')
            if not c: print('missing',part,src); continue
            t=nt.nodes.new('ShaderNodeTexImage'); t.image=tex(c[0],1024 if part=='body' else 512); nt.links.new(t.outputs[0],p.inputs['Base Color'])
            m.name=part
            if part=='opacity': nt.links.new(t.outputs[1],p.inputs['Alpha'])
            n=glob.glob(src+f'/*_{part}_normal.tga')
            if n and part=='body':
                t=nt.nodes.new('ShaderNodeTexImage'); t.image=tex(n[0],512); t.image.colorspace_settings.name='Non-Color'
                nm=nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0],nm.inputs[1]); nt.links.new(nm.outputs[0],p.inputs['Normal'])
    bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
    for b in list(arm.data.edit_bones):
        if not keep(b.name): arm.data.edit_bones.remove(b)
    bpy.ops.object.mode_set(mode='OBJECT')
    if arm.animation_data: arm.animation_data_clear()
    bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_image_format='WEBP',export_image_quality=82,export_animations=False,export_yup=True)
else:
    first=None
    for f in sorted(glob.glob(src+'/'+sys.argv[4]+'_*.fbx')):
        before=set(bpy.data.objects); acts=set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=f,anim_offset=0)
        new=[o for o in bpy.data.objects if o not in before]
        arm=[o for o in new if o.type=='ARMATURE'][0]; act=arm.animation_data.action
        name=os.path.basename(f)[2:-4]; act.name=name
        if first is None: first=arm; arm.name='Bip01'
        slot=arm.animation_data.action_slot
        tr=first.animation_data_create().nla_tracks.new(); tr.name=name
        st=tr.strips.new(name,1,act); st.name=name; st.action_frame_end=min(act.frame_range[1],210)
        try: st.action_slot=act.slots[0]
        except Exception as e: print(e)
        print(name,act.frame_range[:])
        for o in new:
            if o is not first: bpy.data.objects.remove(o)
    first.animation_data.action=None
    bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_animation_mode='NLA_TRACKS',export_frame_step=2,export_optimize_animation_size=True,export_yup=True)
