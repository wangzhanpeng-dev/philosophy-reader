import extra from '../data/source-terms.json' with { type: 'json' };
import glossary from '../data/corpus-zh.json' with { type: 'json' };

// Glosses help readers locate English words. None of these pairs are
// machine translations of a passage, or evidence about an author's position.
const cn = new Map(),
  en = new Map();
const clean = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const sourceWords = (s) => s.match(/[\p{Script=Latin}\p{N}]+/gu) ?? [];
const registry = [];
function add(zh, english, aliases = '', prompt = '') {
  const variants = english.split('|');
  const chinese = [zh, ...aliases.split('|').filter(Boolean)];
  const item = { zh, variants, chinese, prompt };
  registry.push(item);
  for (const word of chinese) if (!cn.has(word)) cn.set(word, item);
  for (const word of variants) if (!en.has(clean(word))) en.set(clean(word), item);
}
for (const row of extra) add(...row);
for (const [word, label] of Object.entries(glossary.topics)) add(label, word);
const skip = new Set(
  'about after also and any are because can could define does explain for from has have her here how him into its like may meaning might not one our shall should some than that the their them there these they this those was what when where whether which who why will with without would you your'.split(
    ' ',
  ),
);
const entry = (s) => ({ zh: '', variants: [s], chinese: [], prompt: '' });
const longest = (a, b) => b.word.length - a.word.length || a.start - b.start;
function select(text, entries, latin = false) {
  const candidates = [];
  for (const [word, item] of entries) {
    if (!latin && word.length === 1 && text !== word) continue;
    const start = latin ? (' ' + text + ' ').indexOf(' ' + word + ' ') : text.indexOf(word);
    if (start >= 0) candidates.push({ word, start, end: start + word.length, item });
  }
  const result = [];
  for (const m of candidates.sort(longest)) {
    if (!result.some((n) => n.end > m.start && n.start < m.end)) result.push(m);
  }
  return result;
}
export const termCount = new Set(registry.map((x) => x.zh)).size;
export function termLabel(text) {
  return en.get(clean(text))?.zh || '';
}

export function sourceTerms(query) {
  const text = clean(query);
  if (!text) return [];
  const latin = sourceWords(text).join(' ');
  const matched = [...select(text, cn), ...(latin ? select(latin, en, true) : [])];
  const out = [...new Set(matched.sort(longest).map((m) => m.item))];
  // Only use literal, bounded Latin tokens from the query. Never interpret
  // user input as a pattern. Words already covered by a phrase are skipped.
  if (latin && out.length < 6) {
    const used = new Set(
      out.flatMap((o) => o.variants.flatMap((v) => sourceWords(v.toLowerCase()))),
    );
    for (const word of new Set(latin.split(' '))) {
      if (word.length < 3 || word.length > 36 || skip.has(word) || used.has(word)) continue;
      out.push(entry(word));
      if (out.length >= 6) break;
    }
  }
  return out.slice(0, 6);
}

// Index words are unordered. Never combine two of them into a phrase.
// Match whole Latin words, with hyphens or typographic apostrophes allowed.
function spans(text, terms) {
  const words = [...text.matchAll(/[\p{Script=Latin}\p{N}]+/gu)];
  const normalized = words.map((m) => m[0].toLowerCase());
  const matches = [];
  for (const term of terms) {
    for (const v of term.variants) {
      const parts = sourceWords(v.toLowerCase());
      if (!parts.length) continue;
      for (let i = 0; i <= words.length - parts.length; i++) {
        if (!parts.every((w, k) => w === normalized[i + k])) continue;
        const start = words[i].index,
          last = words[i + parts.length - 1],
          end = last.index + last[0].length;
        const sample = text.slice(start, end);
        if (!/^[\p{Script=Latin}\p{N}\s‐‑‒–—‘’'()\-]+$/u.test(sample)) continue;
        matches.push({ start, end, term, sample });
      }
    }
  }
  const same = [];
  for (const m of matches.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (!same.length || same.at(-1).end <= m.start) same.push(m);
  }
  return same;
}
export function highlight(text, terms, h) {
  if (!terms.length || !text) return h(text);
  let html = '',
    pos = 0;
  for (const { start, end, term, sample } of spans(text, terms)) {
    html +=
      h(text.slice(pos, start)) +
      '<mark' +
      (term.zh ? ' title="' + h(term.zh) + '"' : '') +
      '>' +
      h(sample) +
      '</mark>';
    pos = end;
  }
  return html + h(text.slice(pos));
}
export function readingEvidence(row, excerpt, terms) {
  const hits = [];
  const seen = new Set();
  function match(field, text) {
    for (const { term, sample } of spans(text, terms)) {
      if (seen.has(term)) continue;
      seen.add(term);
      hits.push({ field, sample, zh: term.zh, prompt: term.prompt });
    }
  }
  if (excerpt) match('摘录', excerpt);
  for (const part of row.parts) match('章节', part);
  match('标题', row.doc.title);
  match('作者', row.doc.author);
  for (const token of row.terms) match('索引词', token);
  return hits;
}

// The visible page numbers are document-local segment positions, distinct
// from both the upstream text block range and the global corpus row.
export function neighbor(index, origin, offset) {
  if (!Number.isInteger(origin) || origin < 0 || !Number.isInteger(offset)) return null;
  const d = index.docAt(origin);
  const row = origin + offset;
  if (!d || row < d.start || row >= d.start + d.size) return null;
  const p = index.passage(row);
  return p?.doc === d ? p : null;
}

export function titleSignals(terms) {
  const labels = terms.slice(0, 3).filter((t) => t.zh);
  const titles = new Set(labels.flatMap((t) => t.variants.map(clean)));
  return { titles, expansion: labels.map((t) => t.variants[0]).join(' ') };
}
