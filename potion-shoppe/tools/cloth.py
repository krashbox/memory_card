"""Builds the cloth and leather detail with Material Maker (https://github.com/RodZill4/material-maker, MIT).

  python tools/cloth.py write                 writes the three materials to tools/materials/*.ptex; open them in Material Maker to change them
  <material maker> --export-material --size 512 -o OUT tools/materials/*.ptex
  python tools/cloth.py pack OUT              packs them into src/character/cloth.png (red wool, green leather, blue cotton)

Each one repeats without a seam and averages to mid grey, so it adds detail without changing a colour.
"""
import json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent; DIR = ROOT / 'tools/materials'
NODES = {
    'wool': ([('weave', 'diagonal_weave', {'size': 20}), ('fibre', 'noise_anisotropic', {'scale_x': 24, 'scale_y': 120, 'smoothness': 1, 'interpolation': 1}), ('fuzz', 'blend', {'blend_type': 0, 'amount': .30}),
              ('felt', 'fbm2', {'noise': 2, 'scale_x': 9, 'scale_y': 9, 'folds': 0, 'iterations': 3, 'persistence': .5, 'offset': 0}), ('out', 'blend', {'blend_type': 0, 'amount': .30})],
             [('fibre', 0, 'fuzz', 0), ('weave', 0, 'fuzz', 1), ('felt', 0, 'out', 0), ('fuzz', 0, 'out', 1)]),
    'leather': ([('cells', 'voronoi', {'scale_x': 26, 'scale_y': 26, 'stretch_x': 1, 'stretch_y': 1, 'intensity': .9, 'randomness': .85}), ('creases', 'voronoi', {'scale_x': 9, 'scale_y': 9, 'stretch_x': 1, 'stretch_y': .7, 'intensity': 1.1, 'randomness': 1}),
                 ('both', 'blend', {'blend_type': 0, 'amount': .35}), ('wear', 'perlin', {'scale_x': 6, 'scale_y': 6, 'iterations': 3, 'persistence': .5}), ('out', 'blend', {'blend_type': 0, 'amount': .22})],
                [('creases', 1, 'both', 0), ('cells', 1, 'both', 1), ('wear', 0, 'out', 0), ('both', 0, 'out', 1)]),
    'cotton': ([('weave', 'weave', {'columns': 36, 'rows': 36, 'width': .86}), ('slub', 'noise_anisotropic', {'scale_x': 10, 'scale_y': 128, 'smoothness': 1, 'interpolation': 1}), ('out', 'blend', {'blend_type': 0, 'amount': .42})],
               [('slub', 0, 'out', 0), ('weave', 0, 'out', 1)]),
}


def write():
    DIR.mkdir(exist_ok=True)
    for name, (nodes, links) in NODES.items():
        mat = {'name': 'Material', 'type': 'material', 'node_position': {'x': 900, 'y': 0}, 'parameters': {'albedo_color': {'a': 1, 'b': 1, 'g': 1, 'r': 1, 'type': 'Color'}, 'ao_light_affect': 1, 'depth_scale': 1, 'emission_energy': 1, 'metallic': 0, 'normal_scale': 1, 'resolution': 1, 'roughness': 1, 'size': 10, 'subsurf_scatter_strength': 0}}
        d = {'type': 'graph', 'name': name, 'label': 'Graph', 'node_position': {'x': 0, 'y': 0}, 'parameters': {}, 'nodes': [mat] + [{'name': n, 'type': t, 'node_position': {'x': 220 * i, 'y': 90 * (i % 3)}, 'parameters': p} for i, (n, t, p) in enumerate(nodes)],
             'connections': [{'from': a, 'from_port': p, 'to': b, 'to_port': q} for a, p, b, q in links] + [{'from': 'out', 'from_port': 0, 'to': 'Material', 'to_port': 0}]}
        (DIR / f'{name}.ptex').write_text(json.dumps(d, indent=1) + '\n')


def pack(src):
    import numpy as np
    from PIL import Image
    ch = []
    for name in NODES:
        x = np.asarray(Image.open(pathlib.Path(src) / f'{name}_albedo.png').convert('L').resize((256, 256), Image.BOX), np.float64); lo, hi = np.percentile(x, [2, 98]); x = np.clip((x - lo) / (hi - lo), 0, 1); ch.append(np.clip(x - x.mean() + .5, 0, 1))
    Image.fromarray((np.stack(ch, -1) * 255).round().astype('uint8')).save(ROOT / 'src/character/cloth.png', optimize=True)


write() if sys.argv[1] == 'write' else pack(sys.argv[2])
