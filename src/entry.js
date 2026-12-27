import { fold, splitPassage } from './search.js';

const key = (text) => fold(text).replace(/[^\p{L}\p{N}]/gu, '');
function entries(text, index) {
  return index.titles.get(key(text)) ?? [];
}

// A question mark inside a work title is part of that work's name.
export function isPassage(text) {
  const plain = text.replace(/《[^《》\r\n]+》/gu, '书名');
  return (
    plain.length > 1200 ||
    splitPassage(plain).length > 1 ||
    (plain.length > 76 && /[，,：:]/u.test(plain))
  );
}
export function destination(input, index) {
  const text = input.trim();
  const quoted = /^《[^《》]+》$/u.test(text);
  const hits = entries(text, index);
  const authors = hits.filter((x) => x.kind === 'person');
  const books = hits.filter((x) => x.kind === 'book');
  if (!quoted && authors.length === 1) return '#/thinker/' + authors[0].item.id;
  if (books.length === 1 && (quoted || !hits.some((x) => x.kind === 'view')))
    return '#/book/' + books[0].item.id;
  if (quoted || books.length || authors.length) return '#/corpus';
  if (isPassage(text)) return '#/compare';
  const first = splitPassage(text)[0];
  if (first?.question || hits.length || (text.length <= 10 && !/[，。！；]/u.test(text)))
    return '#/corpus';
  return '#/compare';
}
