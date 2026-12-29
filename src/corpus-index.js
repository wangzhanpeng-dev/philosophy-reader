import { sourceTerms, titleSignals } from './source-terms.js';
import { uncompress } from './corpus-encoder.js';

export const count = 145574;
export const snapshot = '6205b1fe0719';
export const providers = {
  sep: '斯坦福哲学百科',
  iep: '互联网哲学百科',
  wikipedia: '维基百科',
  standard_ebooks: 'Standard Ebooks',
  gutenberg: '古登堡计划',
  wikisource: '维基文库',
};
const dims = 768;
const width = dims / 8;
const stride = 14;
const normalize = (s) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const english = (s) => new Set(s.toLowerCase().match(/[a-z]{3,28}/g) ?? []);

export async function unpackIndex(bytes) {
  const bits = bytes.subarray(0, count * width);
  const data = await uncompress(bytes.subarray(bits.length));
  const header = new DataView(data.buffer);
  const end = 4 + header.getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(data.subarray(4, end)));
  const table = new DataView(data.buffer, end, count * stride);
  const keywords = new DataView(data.buffer, end + table.byteLength, count * 20);
  const anchors = new Int8Array(data.buffer, end + table.byteLength + keywords.byteLength);
  if (meta.docs.length !== 6586 || anchors.length !== meta.keys.length * dims)
    throw new Error('语料版本不匹配，请刷新后重试。');
  const vectors = new Map(),
    concepts = [];
  for (const [i, entry] of meta.keys.entries()) {
    const key = Array.isArray(entry) ? entry[0] : entry;
    if (Array.isArray(entry)) concepts.push(entry);
    vectors.set(key, anchors.subarray(i * dims, (i + 1) * dims));
  }
  let start = 0;
  const docs = meta.docs.map(([id, title, author, source, url, size, translator], number) => {
    const doc = {
      id,
      title,
      author,
      source,
      url,
      size,
      translator,
      number,
      start,
      search: normalize(title + ' ' + author),
    };
    start += size;
    return doc;
  });
  const docAt = (row) => docs[table.getUint16(row * stride, true)];
  const dictionary = new Map(meta.words.map((word, i) => [word, i + 1]));
  function passage(row) {
    const doc = docAt(row);
    const pos = row * stride;
    const [parts, href] = meta.sections[table.getUint32(pos + 10, true)];
    const terms = [];
    for (let j = 0; j < 10; j++) {
      const term = keywords.getUint16(row * 20 + 2 * j, true);
      if (term) terms.push(meta.words[term - 1]);
    }
    // Only published headings and URLs are used to locate restricted entries.
    // A text fragment lets supporting browsers scroll to the heading itself.
    const section = parts.at(-1);
    const url =
      href ||
      doc.url + (section ? '#:~:text=' + encodeURIComponent(section).replaceAll('-', '%2D') : '');
    return {
      row,
      doc,
      url,
      parts,
      terms,
      first: table.getUint16(pos + 2, true),
      last: table.getUint16(pos + 4, true),
      offset: table.getUint32(pos + 6, true),
      stop: row + 1 < count ? table.getUint32(pos + stride + 6, true) : 328427105,
    };
  }
  function like(row) {
    return Float32Array.from({ length: dims }, (_, k) =>
      bits[row * width + (k >> 3)] & (1 << (k & 7)) ? 1 : -1,
    );
  }
  return { bits, table, keywords, docs, dictionary, vectors, concepts, docAt, passage, like };
}

// Project a quick query onto *query* embeddings in the same space as the
// upstream passage vectors. BGE cosine is only used to select anchor texts.
export function quickQuery(index, query, reader, catalog, debates) {
  const text = normalize(query);
  if (!text) return { hints: [] };
  const options = new Map();
  let topics = [];
  function add(id, label, weight, keyword = '') {
    if (index.vectors.has(id) && weight > (options.get(id)?.weight ?? 0))
      options.set(id, { id, label, weight, keyword });
  }
  for (const [id, label, terms] of index.concepts) {
    const keyword = terms.find((t) => /^[a-z]/.test(t)) || '';
    for (const term of terms) {
      if (text === term) add(id, label, 1.7, keyword);
      else if (
        /[a-z]/.test(term) ? (' ' + text + ' ').includes(' ' + term + ' ') : text.includes(term)
      )
        add(id, label, Math.min(1.26, 0.6 + term.length * 0.15), keyword);
    }
  }
  for (const p of catalog.people) {
    if (
      [p.name, p.latin, ...(p.aliases ?? [])].some(
        (s) => s.length > 1 && normalize(s) && text.includes(normalize(s)),
      )
    )
      add('p:' + p.id, p.name, text === normalize(p.name) ? 1.6 : 0.91, p.latin);
  }
  for (const book of catalog.books) {
    if ([book.title, book.original].some((s) => s && normalize(s) === text))
      add('b:' + book.id, book.title, 1.7, book.original);
  }
  for (const v of catalog.views) {
    if (
      [v.title, v.original, v.claim, ...(v.aliases ?? [])].some((s) => s && normalize(s) === text)
    )
      add('v:' + v.id, v.title, 1.55, v.original);
  }
  for (const t of debates) {
    if (normalize(t.question) === text) add('t:' + t.id, t.question, 1.7);
    t.positions.forEach((p, i) => {
      if (normalize(p.claim) === text) add('t:' + t.id + ':' + i, p.claim, 1.7);
    });
  }
  if (/\p{Script=Han}/u.test(text)) {
    const local = reader.explore(query);
    topics = local.topics;
    for (const { item: t, score, side } of local.topics)
      if (score >= 0.48 && local.terms.length)
        add(
          't:' + t.id + (side == null ? '' : ':' + side),
          side == null ? t.question : t.positions[side].claim,
          score,
        );
    for (const { item: v, score } of local.views)
      if (score >= 0.46 && local.terms.length) add('v:' + v.id, v.title, score * 0.93);
  }
  const ordered = [...options.values()].sort((a, b) => b.weight - a.weight);
  const best = ordered[0]?.weight;
  const selected = ordered.filter((o) => o.weight >= best * 0.76).slice(0, 3);
  const glosses = sourceTerms(query);
  // A precise Chinese concept sometimes has only a vague semantic anchor.
  // Use the actual indexed work to seed retrieval in that case. Keep fully
  // matched books, propositions and longer natural-language queries intact.
  const requested = text
    .replace(/^(?:请问|请解释|怎样理解|如何理解|什么是|什么叫|介绍一下)\s*/u, '')
    .replace(/(?:是什么|是什么意思|的定义|的含义)$/u, '')
    .trim();
  const direct = glosses.find((x) => x.chinese.includes(requested));
  if (direct && !(best >= 1.4)) {
    const titles = titleSignals([direct]).titles;
    if (index.docs.some((doc) => titles.has(normalize(doc.title)) && doc.size)) {
      return {
        glosses: [direct],
        hints: [direct.zh],
        topics: [],
        keyword: direct.variants[0],
        direct: true,
      };
    }
  }
  const vector = new Float32Array(dims);
  for (const { id, weight } of selected) {
    const anchor = index.vectors.get(id);
    const scale = weight ** 4 / Math.hypot(...anchor);
    for (let k = 0; k < dims; k++) vector[k] += anchor[k] * scale;
  }
  return {
    vector: selected.length ? vector : undefined,
    hints: selected.map((o) => o.label),
    glosses,
    topics,
    keyword: selected.find((o) => o.keyword)?.keyword,
  };
}

// Each byte packs signs for eight consecutive dimensions, low bit first.
// One lookup for every group of eight replaces eight floating point multiplies.
function lookup(vector) {
  const table = new Float32Array(width * 256);
  const scale = 1 / (Math.hypot(...vector) * Math.sqrt(dims));
  for (let i = 0; i < width; i++) {
    let base = i * 256;
    for (let b = 0; b < 8; b++) table[base] -= vector[i * 8 + b] * scale;
    for (let b = 0; b < 8; b++) {
      const delta = 2 * vector[i * 8 + b] * scale;
      const step = 1 << b;
      for (let k = 0; k < step; k++) table[base + step + k] = table[base + k] + delta;
    }
  }
  return table;
}

// English queries without an anchor use the titles and the per-passage term
// index to choose seed passages. Expand these through their stored vectors.
function lexical(index, query, titles) {
  const terms = [...english(query)].filter((w) => index.dictionary.has(w));
  if (!terms.length && !titles.size) return null;
  const weights = new Float32Array(65536);
  for (const word of terms) {
    const id = index.dictionary.get(word);
    weights[id] = Math.min(1, Math.log2(id + 1) / 10);
  }
  const scores = new Float32Array(count);
  let best = 0;
  for (const doc of index.docs) {
    const words = english(doc.title);
    let bonus = titles.has(normalize(doc.title)) ? 1 : 0;
    for (const term of terms)
      if (words.has(term)) bonus += weights[index.dictionary.get(term)] * 0.66;
    for (let i = doc.start; i < doc.start + doc.size; i++) {
      let score = bonus;
      for (let k = i * 20; k < i * 20 + 20; k += 2)
        score += weights[index.keywords.getUint16(k, true)];
      scores[i] = score;
      if (score > best) best = score;
    }
  }
  if (!best) return null;
  return scores.map((v) => v / best);
}

function expand(index, scores) {
  const top = [];
  for (let row = 0; row < count; row++) {
    if (scores[row] < 0.65 || (top.length === 10 && scores[row] <= scores[top[9]])) continue;
    top.push(row);
    top.sort((a, b) => scores[b] - scores[a]);
    if (top.length > 10) top.pop();
  }
  const vector = new Float32Array(dims);
  for (const i of top) {
    const seed = index.like(i);
    for (let k = 0; k < dims; k++) vector[k] += seed[k] * scores[i];
  }
  return vector;
}

export function rankCorpus(
  index,
  {
    query = '',
    keyword = '',
    vector,
    source = '',
    document = -1,
    exclude = -1,
    limit = 120,
    glosses,
  } = {},
) {
  // A direct title gloss can rescue a query that lacks its own vector,
  // e.g. 公民不服从 used to inherit the unrelated 服从 anchor.
  const { titles, expansion } = titleSignals(glosses ?? sourceTerms(query));
  const words = lexical(index, query + ' ' + keyword + ' ' + expansion, titles);
  const q = vector ?? (words && expand(index, words));
  if (!q || !Math.hypot(...q)) return [];
  const bank = lookup(q);
  const { bits, table } = index;
  const scores = new Float32Array(count);
  const order = [];
  for (const doc of index.docs) {
    if (
      (source && doc.source !== source) ||
      (document >= 0 && doc.number !== document) ||
      doc.number === exclude
    )
      continue;
    const titleBonus = titles.size && titles.has(normalize(doc.title)) ? 0.16 : 0;
    for (let i = doc.start; i < doc.start + doc.size; i++) {
      let score = 0;
      for (let j = 0, p = i * width; j < width; j++) score += bank[(j << 8) + bits[p + j]];
      scores[i] = score + titleBonus + (words ? words[i] * (vector ? 0.055 : 0.17) : 0);
      order.push(i);
    }
  }
  order.sort((a, b) => scores[b] - scores[a] || a - b);
  const groups = new Map();
  const rows = [],
    rest = [];
  for (const row of order) {
    const key = table.getUint16(row * stride, true);
    const current = groups.get(key) ?? [];
    if (current.length >= limit) continue;
    const first = table.getUint16(row * stride + 2, true),
      last = table.getUint16(row * stride + 4, true);
    if (current.some(([start, end]) => start <= last && first <= end)) continue;
    // Prefer a variety of sources on the first page.
    if (!current.length || document >= 0 || rows.length >= 8) rows.push(row);
    else rest.push(row);
    current.push([first, last]);
    groups.set(key, current);
    if (rows.length >= limit || (rows.length >= 8 && rest.length + rows.length >= limit)) break;
  }
  const first = rows.slice(0, 8);
  return first
    .concat(
      rows
        .slice(8)
        .concat(rest)
        .sort((a, b) => scores[b] - scores[a]),
    )
    .slice(0, limit)
    .map(index.passage);
}
