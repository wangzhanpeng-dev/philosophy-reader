"""Prepare the web graph, retaining the original multilingual vocabulary and weights.
unpack and rewrite adapted from Gustave Cortal's model.py (MIT, see
data/philosophical-search-LICENSE.txt). Jina graph & vocabulary: CC BY-NC 4.0.
"""
import gzip
import json
import struct
import onnx
from onnx import TensorProto, helper
from corpus_queries import CACHE, ROOT, check_files


def unpack(name, packed, out, nodes):
    """uint8 bytes [..., n] -> float 4-bit values [..., 2n], low nibble first."""
    nodes += [
        helper.make_node('BitwiseAnd', [packed, 'nibble_mask'], [f'{name}_low']),
        helper.make_node('BitShift', [packed, 'nibble_shift'], [f'{name}_high'], direction='RIGHT'),
        helper.make_node('Unsqueeze', [f'{name}_low', 'last_axis'], [f'{name}_low1']),
        helper.make_node('Unsqueeze', [f'{name}_high', 'last_axis'], [f'{name}_high1']),
        helper.make_node('Concat', [f'{name}_low1', f'{name}_high1'], [f'{name}_pairs'], axis=-1),
        helper.make_node('Cast', [f'{name}_pairs'], [f'{name}_float'], to=TensorProto.FLOAT),
        helper.make_node('Reshape', [f'{name}_float', f'{name}_shape'], [out]),
    ]


def rewrite(model):
    """Replaces the GatherBlockQuantized node with standard operators."""
    graph = model.graph
    [node] = [n for n in graph.node if n.op_type == 'GatherBlockQuantized']
    attrs = {a.name: helper.get_attribute_value(a) for a in node.attribute}
    assert attrs == {'bits': 4, 'block_size': 32, 'gather_axis': 0, 'quantize_axis': 1}, attrs
    data, ids, scales, zero_points = node.input
    width = next(i.dims[1] for i in graph.initializer if i.name == data) * 2
    blocks = width // attrs['block_size']
    graph.initializer.extend([
        helper.make_tensor('nibble_mask', TensorProto.UINT8, [], [15]),
        helper.make_tensor('nibble_shift', TensorProto.UINT8, [], [4]),
        helper.make_tensor('last_axis', TensorProto.INT64, [1], [-1]),
        # Reshape's 0 keeps the batch and sequence dimensions.
        helper.make_tensor('values_shape', TensorProto.INT64, [4], [0, 0, blocks, attrs['block_size']]),
        helper.make_tensor('zero_points_shape', TensorProto.INT64, [4], [0, 0, blocks, 1]),
        helper.make_tensor('embedding_shape', TensorProto.INT64, [3], [0, 0, width]),
    ])
    nodes = [
        helper.make_node('Gather', [data, ids], ['row_packed'], axis=0),
        helper.make_node('Gather', [zero_points, ids], ['zero_points_packed'], axis=0),
        helper.make_node('Gather', [scales, ids], ['row_scales'], axis=0),
        helper.make_node('Unsqueeze', ['row_scales', 'last_axis'], ['row_scales1']),
    ]
    unpack('values', 'row_packed', 'row_values', nodes)
    unpack('zero_points', 'zero_points_packed', 'row_zero_points', nodes)
    nodes += [
        helper.make_node('Sub', ['row_values', 'row_zero_points'], ['row_centred']),
        helper.make_node('Mul', ['row_centred', 'row_scales1'], ['row_scaled']),
        helper.make_node('Reshape', ['row_scaled', 'embedding_shape'], [node.output[0]]),
    ]
    # First: the new nodes read only weights and input_ids. (The original file lists its node after the first layer
    # that reads it, which ONNX Runtime accepts but onnx.checker does not.)
    order = nodes + [n for n in graph.node if n is not node]
    del graph.node[:]
    graph.node.extend(order)


def main():
    check_files()
    model = onnx.load(CACHE / 'model_q4.onnx', load_external_data=False)
    rewrite(model)
    graph = model.SerializeToString()
    spec = json.loads((CACHE / 'tokenizer.json').read_bytes())['model']
    assert spec['ignore_merges'] and len(spec['vocab']) == 128000
    # Preserve all allowed BPE pairs, including multiple splits of one token.
    vocab = spec['vocab']
    words = json.dumps(sorted(vocab, key=vocab.get), ensure_ascii=False).encode()
    pairs = b''.join(struct.pack('<II', vocab[left], vocab[right])
                     for left, right in spec['merges'])
    wasm = (ROOT / 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm').read_bytes()
    data = struct.pack('<III', len(graph), len(words), len(pairs)) + graph + words + pairs + wasm
    (ROOT / 'dist/corpus/encoder.bin').write_bytes(gzip.compress(data, compresslevel=9, mtime=0))


if __name__ == '__main__':
    main()
