import glossary from '../data/corpus-zh.json' with { type: 'json' };
import { termLabel } from './source-terms.js';
import { fold } from './search.js';

const key = (s) => fold(s).replace(/[^\p{L}\p{N}]/gu, '');
const stripped = (s) => s.replace(/\s*\((?:c\.\s*)?\d{3,4}\s*[–—-]\s*\d{0,4}\)$/u, '');
export function localizeSources(index, catalog) {
  const names = new Map(),
    titles = new Map();
  const add = (map, en, zh) => {
    if (en && zh && key(en) !== key(zh)) map.set(key(en), zh);
  };
  for (const p of catalog.people) add(names, p.latin, p.name);
  for (const [en, zh] of Object.entries(glossary.authors)) add(names, en, zh);
  for (const b of catalog.books) add(titles, b.original, b.title);
  for (const [en, zh] of Object.entries({ ...glossary.works, ...glossary.topics }))
    add(titles, en, zh);
  for (const doc of index.docs) {
    const title = key(stripped(doc.title));
    doc.zhTitle = titles.get(title) ?? names.get(title) ?? termLabel(stripped(doc.title));
    doc.zhAuthor = names.get(key(doc.author)) ?? '';
    doc.zhSearch = key(doc.zhTitle + ' ' + doc.zhAuthor);
  }
}

// A passage may be interesting for the same reason as a reading even when
// the authors disagree. Never use a sign-vector score as a stance or a quote.
export function pairChinese(index, rows, views, books) {
  const candidates = views.slice(0, 28).flatMap(({ item }) => {
    const vec = index.vectors.get('v:' + item.id);
    const book = books.get(item.book);
    return vec
      ? [
          {
            item,
            vec,
            title: book?.original && key(book.original),
            denom: Math.hypot(...vec) * Math.sqrt(vec.length),
          },
        ]
      : [];
  });
  const used = new Set();
  const byRow = new Map();
  if (!candidates.length) return byRow;
  // Consider the whole page before placing a reading. Reserve a match to
  // the actual work over a weaker link to an earlier, unrelated author.
  const possible = [];
  for (const row of rows) {
    const passage = index.like(row.row);
    const work = key(row.doc.title);
    for (const { item, vec, title, denom } of candidates) {
      let sum = 0;
      for (let i = 0; i < vec.length; i++) sum += passage[i] * vec[i];
      const similarity = sum / denom;
      const same = title === work;
      if (similarity > (same ? 0.3 : 0.36))
        possible.push({ row: row.row, item, score: similarity + (same ? 0.2 : 0) });
    }
  }
  for (const { row, item } of possible.sort((a, b) => b.score - a.score)) {
    if (used.has(item.id) || byRow.has(row)) continue;
    byRow.set(row, item);
    used.add(item.id);
  }
  return byRow;
}

// Built-in browser Translator only. Never send a query or a passage to a
// third-party service. Ask for the language pack only on a user gesture.
export function excerptTranslator() {
  let pending;
  const cache = new Map();
  const options = { sourceLanguage: 'en', targetLanguage: 'zh' };
  return {
    supported: () => typeof globalThis.Translator?.create === 'function',
    get: (row) => cache.get(row),
    async translate(row, excerpt) {
      if (cache.has(row)) return cache.get(row);
      if (!excerpt) throw new Error('此条目没有可翻译的公开摘录。');
      pending ??= globalThis.Translator.create(options).catch((err) => {
        pending = null;
        throw err;
      });
      const translator = await pending;
      const result = (await translator.translate(excerpt)).trim();
      if (!result) throw new Error();
      if (cache.size >= 120) cache.delete(cache.keys().next().value);
      cache.set(row, result);
      return result;
    },
  };
}
