// Jina v5 nano retrieval, Q4, original vocabulary. All inference runs locally.
export const weightsUrl =
  'https://huggingface.co/jinaai/jina-embeddings-v5-text-nano-retrieval/resolve/ac5d898c8d382b17167c33e5c8af644a3519b47d/onnx/model_q4.onnx_data';
export const weightsSHA = '6f63e71508c585ac8221f0d6a3c1afd3200ab2952cbd08421e10e9aa1f9e7c46';
export const weightsBytes = 137824256;

export async function uncompress(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// The pinned tokenizer uses ByteLevel after a Unicode Split, with ignore_merges.
// Token IDs are NOT pair ranks. Keep the ordered list of allowed merges.
function tokenizer(vocabulary, pairs) {
  const tokens = new Map(vocabulary.map((word, id) => [word, id]));
  let next = 256;
  const alphabet = Array.from({ length: 256 }, (_, i) =>
    String.fromCharCode((i >= 33 && i <= 126) || (i >= 161 && i <= 172) || i >= 174 ? i : next++),
  );
  const rank = new Map();
  const key = (left, right) => left * 128000 + right;
  for (let i = 0; i < pairs.byteLength; i += 8)
    rank.set(key(pairs.getUint32(i, true), pairs.getUint32(i + 4, true)), i);
  const utf8 = new TextEncoder();
  function piece(word) {
    const symbols = Array.from(utf8.encode(word), (byte) => alphabet[byte]);
    const whole = tokens.get(symbols.join(''));
    if (whole !== undefined) return [whole];
    const ids = symbols.map((s) => tokens.get(s));
    while (ids.length > 1) {
      let best = Infinity,
        at = 0;
      for (let i = 0; i + 1 < ids.length; i++) {
        const r = rank.get(key(ids[i], ids[i + 1]));
        if (r < best) {
          best = r;
          at = i;
        }
      }
      if (best === Infinity) break;
      ids.splice(at, 2, tokens.get(vocabulary[ids[at]] + vocabulary[ids[at + 1]]));
    }
    return ids;
  }
  return (text) => {
    const pieces = ('Query: ' + text).match(
      /'(?:s|t|re|ve|m|ll|d)|[^\r\n\p{L}\p{N}]?\p{L}+|\p{N}{1,3}| ?[^\s\p{L}\p{N}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+/giu,
    );
    return [...pieces.flatMap(piece), 128001];
  };
}

export async function unpackEncoder(bytes) {
  const raw = await uncompress(bytes);
  const head = new DataView(raw.buffer);
  const g = 12 + head.getUint32(0, true);
  const v = g + head.getUint32(4, true);
  const end = v + head.getUint32(8, true);
  return {
    graph: raw.slice(12, g),
    tokenize: tokenizer(
      JSON.parse(new TextDecoder().decode(raw.subarray(g, v))),
      new DataView(raw.buffer, v, end - v),
    ),
    wasm: raw.slice(end),
  };
}

export async function makeEncoder(bytes, weights) {
  const ort = await import('onnxruntime-web/wasm');
  const { graph, tokenize, wasm } = await unpackEncoder(bytes);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = wasm;
  const session = await ort.InferenceSession.create(graph, {
    executionProviders: ['wasm'],
    externalData: [{ path: 'model_q4.onnx_data', data: weights }],
  });
  return async (text) => {
    const ids = tokenize(text);
    // Keep the attention matrix bounded on mobile; never silently clip a query.
    if (ids.length > 512) throw new Error('原句超过 512 个词元，请选取一两句话再试。');
    const shape = [1, ids.length];
    const result = await session.run(
      {
        input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), shape),
        attention_mask: new ort.Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape),
      },
      ['last_hidden_state'],
    );
    const vector = result.last_hidden_state.data.slice(-768);
    const norm = Math.hypot(...vector);
    return vector.map((x) => x / norm);
  };
}
