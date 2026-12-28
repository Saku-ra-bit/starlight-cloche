import math
import os
import numpy as np
import trimesh

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAD_DIR = os.path.join(ROOT, 'cad_build')
OUT_GLB = os.path.join(ROOT, 'src', 'assets', 'music_box_cad.glb')
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

SCALE = 0.02  # 50 mm in CAD == 1.0 unit in Three.js
KEY_AZIMUTH_DEG = -30.0
KEY_MOUNT_R = 68.5
KEY_MOUNT_Z = -59.5


def cad_to_three_matrix():
    """Scale by 0.02 and rotate -90 deg around X: (x, y, z)_cad -> (x*s, z*s, -y*s)_three."""
    rot = trimesh.transformations.rotation_matrix(-math.pi / 2.0, [1, 0, 0])
    sc = trimesh.transformations.scale_matrix(SCALE)
    return rot @ sc


def compute_horological_uvs(mesh, radial_scale=0.68, cyl_u_repeat=2.0, cyl_v_scale=2.4):
    """
    Generate smooth hybrid cylindrical + planar UV coordinates on CAD STL meshes so
    PBR normalMap, roughnessMap, and brushed anisotropy render authentically (never uniform plastic!).
    """
    verts = mesh.vertices
    v_norms = mesh.vertex_normals
    uv = np.zeros((len(verts), 2), dtype=np.float32)

    is_cap = np.abs(v_norms[:, 1]) >= 0.72
    # Cylindrical projection for turned walls, flutes, balusters & vertical bezels
    ang = np.arctan2(verts[:, 2], verts[:, 0])
    u_cyl = (ang / (2.0 * math.pi) + 0.5) * cyl_u_repeat
    v_cyl = verts[:, 1] * cyl_v_scale

    # Planar projection for horizontal top/bottom watchmaker decks & shelves
    u_cap = verts[:, 0] * radial_scale + 0.5
    v_cap = verts[:, 2] * radial_scale + 0.5

    uv[:, 0] = np.where(is_cap, u_cap, u_cyl)
    uv[:, 1] = np.where(is_cap, v_cap, v_cyl)

    mesh.visual = trimesh.visual.TextureVisuals(uv=uv)
    return mesh


def load_solid(idx):
    path = os.path.join(CAD_DIR, f'music_box_cad_solid_{idx}.stl')
    if not os.path.exists(path):
        raise FileNotFoundError(f'Missing CAD solid STL: {path}')
    mesh = trimesh.load(path, force='mesh')
    if not isinstance(mesh, trimesh.Trimesh):
        mesh = trimesh.util.concatenate(mesh.dump())
    trimesh.repair.fix_winding(mesh)
    trimesh.repair.fix_inversion(mesh)
    trimesh.repair.fix_normals(mesh)
    return mesh


M_THREE = cad_to_three_matrix()

solid_map = {
    0: 'plinth_foot',
    1: 'gallery_colonnade',
    2: 'clockwork_bridge',
    3: 'bezel_crown',
    4: 'stem_rosette',
    5: 'music_comb',
    # 6: winding_key (recentered to local shaft pivot below)
    7: 'crown_finial',
}

scene = trimesh.Scene()
total_tris = 0

for idx, name in solid_map.items():
    m = load_solid(idx)
    m.apply_transform(M_THREE)
    compute_horological_uvs(m)
    scene.add_geometry(m, node_name=name, geom_name=name)
    total_tris += len(m.faces)
    print(f'[pack_glb] {name:20s}: {len(m.faces):6d} tris, UV=OK, bbox_y=[{m.bounds[0][1]:.3f}, {m.bounds[1][1]:.3f}]')

# Solid 6: winding_key -> undo world placement in CAD space so shaft starts at (0,0,0) along +X!
key_rad = math.radians(KEY_AZIMUTH_DEG)
kx = KEY_MOUNT_R * math.cos(key_rad)
ky = KEY_MOUNT_R * math.sin(key_rad)
kz = KEY_MOUNT_Z

key_mesh = load_solid(6)
t_inv = trimesh.transformations.translation_matrix([-kx, -ky, -kz])
r_inv = trimesh.transformations.rotation_matrix(-key_rad, [0, 0, 1])
key_mesh.apply_transform(r_inv @ t_inv)
key_mesh.apply_transform(M_THREE)
compute_horological_uvs(key_mesh, radial_scale=1.6, cyl_u_repeat=1.0, cyl_v_scale=3.0)
scene.add_geometry(key_mesh, node_name='winding_key', geom_name='winding_key')
total_tris += len(key_mesh.faces)
print(f'[pack_glb] {"winding_key":20s}: {len(key_mesh.faces):6d} tris, UV=OK (local shaft pivot +X)')

# Solids 8..10: Merge 3 synthetic ruby pivot jewels
ruby_meshes = []
for r_idx in (8, 9, 10):
    p = os.path.join(CAD_DIR, f'music_box_cad_solid_{r_idx}.stl')
    if os.path.exists(p):
        rm = load_solid(r_idx)
        rm.apply_transform(M_THREE)
        compute_horological_uvs(rm)
        ruby_meshes.append(rm)
if ruby_meshes:
    merged_rubies = trimesh.util.concatenate(ruby_meshes)
    scene.add_geometry(merged_rubies, node_name='ruby_jewels', geom_name='ruby_jewels')
    total_tris += len(merged_rubies.faces)
    print(f'[pack_glb] {"ruby_jewels":20s}: {len(merged_rubies.faces):6d} tris, UV=OK ({len(ruby_meshes)} jewels)')

# Solids 11..16: Merge all 6 watchmaker hex-socket cap screws
screw_meshes = []
idx = 11
while True:
    p = os.path.join(CAD_DIR, f'music_box_cad_solid_{idx}.stl')
    if not os.path.exists(p):
        break
    sm = load_solid(idx)
    sm.apply_transform(M_THREE)
    compute_horological_uvs(sm, radial_scale=2.2)
    screw_meshes.append(sm)
    idx += 1

if screw_meshes:
    merged_screws = trimesh.util.concatenate(screw_meshes)
    scene.add_geometry(merged_screws, node_name='hex_fasteners', geom_name='hex_fasteners')
    total_tris += len(merged_screws.faces)
    print(f'[pack_glb] {"hex_fasteners":20s}: {len(merged_screws.faces):6d} tris, UV=OK ({len(screw_meshes)} screws)')

glb_bytes = scene.export(file_type='glb')
with open(OUT_GLB, 'wb') as f:
    f.write(glb_bytes)

size_kb = len(glb_bytes) / 1024.0
print(f'[pack_glb] OK -> {OUT_GLB} ({size_kb:.1f} KB, {total_tris} total tris, all UV-mapped)')
