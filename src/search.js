// Topic retrieval and stance evidence are deliberately separate. A subject word
// such as “人性” may suggest a debate without stating a position in it.
export function fold(value) {
  return value.normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function normalize(value) {
  return fold(value)
    .replace(/无意识/gu, '潜意识')
    .replace(/不得不|不能不/gu, '必须')
    .replace(/并非没有|不是没有/gu, '有')
    .replace(/不但|不仅仅|不仅|不光/gu, '不只')
    .replace(/绝非|并非|并不是|并不|并无/gu, '不')
    .replace(/没法|无法/gu, '不能')
    .replace(/来源于|来自于|源于|起源于/gu, '来自')
    .replace(/完全取决于|全都取决于/gu, '全由')
    .replace(/一切|所有的|任何的/gu, '所有')
    .replace(/仍然|依旧|依然/gu, '仍')
    .replace(/其他人|别人|他者/gu, '他人')
    .replace(/作出选择|做出选择/gu, '选择')
    .replace(/行动的动机|行为的动机/gu, '动机')
    .replace(/知道|清楚|看清/gu, '了解')
    .replace(/与生俱来|生来|生而/gu, '天生')
    .replace(/必须要|需要|应当|应该/gu, '要')
    .replace(/仅仅|光靠|只靠/gu, '只')
    .replace(/后果/gu, '结果')
    .replace(/能够|可以/gu, '能')
    .replace(/没有/gu, '不有')
    .replace(/不(?!同|断|安|满|公平|平等)/gu, '¬')
    .replace(/[^\p{L}\p{N}¬]/gu, '');
}

function signature(value) {
  const marked = normalize(value);
  let flat = '';
  const denials = [];
  for (const ch of marked) {
    if (ch === '¬') denials.push(flat.length);
    else flat += ch;
  }
  const grams = new Set();
  for (let i = 1; i < flat.length; i++) grams.add(flat.slice(i - 1, i + 1));
  return { marked, flat, denials, grams };
}

export function makeIndex(catalog, debates) {
  const postings = new Map();
  const rows = [];
  const relations = new Map();
  const titles = new Map();
  const wholeClaims = new Map();
  function add(text, type, item, side = null) {
    const row = { ...signature(text), type, item, side };
    if (row.flat.length < 2) return;
    rows.push(row);
    for (const gram of row.grams) {
      if (!postings.has(gram)) postings.set(gram, []);
      postings.get(gram).push(row);
    }
  }
  function addTitles(item, type, labels) {
    const found = new Set();
    for (const label of labels.filter(Boolean)) {
      const key = titleKey(label);
      if (!key || found.has(key)) continue;
      found.add(key);
      if (!titles.has(key)) titles.set(key, []);
      titles.get(key).push({ kind: type, item });
      add(label, type, item);
    }
  }
  for (const topic of debates) {
    relations.set(
      topic.id,
      topic.positions.map((position) =>
        (position.patterns ?? []).map((groups) => {
          const parts = groups.map((group) => '(?:' + group.split('|').map(normalize).join('|') + ')');
          return new RegExp(parts.join('[^¬]{0,15}?'), 'u');
        }),
      ),
    );
    for (const [side, pos] of topic.positions.entries()) {
      for (const phrase of [pos.claim, ...pos.phrases]) add(phrase, 'stance', topic, side);
    }
    for (const word of [...topic.terms, topic.question]) add(word, 'topic', topic);
  }
  for (const p of catalog.people) {
    const surnames = [p.name, p.latin].map((name) => name.split(/[·\s]/u).at(-1));
    addTitles(p, 'person', [
      p.name,
      p.latin,
      ...p.aliases,
      ...surnames.filter((name) => name.length >= 2),
    ]);
  }
  for (const b of catalog.books) addTitles(b, 'book', [b.title, b.original, ...(b.aliases ?? [])]);
  for (const v of catalog.views) {
    add(v.claim, 'claim', v);
    wholeClaims.set(claimKey(v.claim), v);
    addTitles(v, 'view', [v.title, v.original, ...(v.aliases ?? [])]);
  }
  const weights = new Map(
    [...postings].map(([gram, list]) => [gram, 1 + Math.log((rows.length + 1) / (list.length + 1))]),
  );
  const weight = (g) => weights.get(g) ?? 6;
  for (const row of rows) row.weight = [...row.grams].reduce((n, gram) => n + weight(gram), 0);
  return { postings, weight, relations, titles, wholeClaims };
}

const titleKey = (value) => fold(value).replace(/[^\p{L}\p{N}]/gu, '');
const claimKey = (value) => fold(value.trim()).replace(/[。.]$/u, '');

// Let a named author disambiguate even a short title such as “移情”.
// Keep short words out of unrestricted substring matches in ordinary prose.
function namedEntries(value, titles) {
  const key = titleKey(value);
  if (titles.has(key)) return titles.get(key);
  const term = key
    .replace(/^(?:请问|请介绍一下|介绍一下|什么是|如何理解|怎么理解)+/u, '')
    .replace(/(?:是什么意思|是什么|指什么|的含义)$/u, '');
  if (titles.has(term)) return titles.get(term);
  for (let i = 2; i < Math.min(60, term.length); i++) {
    const names = titles.get(term.slice(0, i));
    if (!names?.some((m) => m.kind === 'person')) continue;
    const label = term.slice(i).replace(/^的/u, '');
    const matches = titles
      .get(label)
      ?.filter(({ item }) =>
        names.some(
          ({ kind, item: p }) => kind === 'person' && (p.id === item.author || p.id === item.coauthor),
        ),
      );
    if (matches?.length) return matches;
  }
}

const rejectPrefix =
  /^(?:对此[，, ]*)?(?:(?:我|我们)(?:不赞成|不同意|不赞同|不认同|不认为|不相信|反对|否认)|(?:我|我们)?(?:并不|并非|绝不)(?:认同|同意|赞同|认为|相信)|不能说)\s*[：:“「『"]*/u;
const rejectSuffix =
  /[，,\s]*(?:(?:但|但我|但是|可是|然而|不过)[，,\s]*)?(?:我|我们)?(?:并不|不)(?:赞成|同意|赞同|认同)(?:这一?种?说法|这一?看法|这个观点|这种观点)?[。！!]?$/u;
const reportPrefix = /^(?:有人(?:说|认为|主张)|书里(?:说|写道)|文章(?:说|提到)|据说)[：:“「『",，\s]*/u;

function describe(text) {
  let value = text.trim();
  let reverse = false;
  let reported = false;
  if (rejectSuffix.test(value)) {
    value = value.replace(rejectSuffix, '');
    reverse = true;
  }
  if (rejectPrefix.test(value)) {
    value = value.replace(rejectPrefix, '');
    reverse = !reverse;
  }
  if (reportPrefix.test(value)) {
    value = value.replace(reportPrefix, '');
    reported = true;
  }
  value = value.replace(/^(?:我|我们)(?:认为|觉得|相信|主张|同意|赞成|赞同|认同)\s*/u, '');
  const question =
    /[?？]|(?:吗|呢)[。！!”」]?$/u.test(value) ||
    /^(?:请问|为何|为什么|如何|怎样|什么是|能否|是否)/u.test(value) ||
    /是不是|该不该|会不会|能不能|究竟[^，。]{0,12}(?:还是|有多)/u.test(value);
  return { text, value, reverse, reported, question };
}

export function splitPassage(passage) {
  const out = [];
  for (const [sentence] of passage.matchAll(/[^。！？!?；;\n\r]+[。！？!?；;]?/gu)) {
    const tail = rejectSuffix.test(sentence.trim());
    const parts = tail
      ? [sentence]
      : sentence.split(
          /(?:[，,]\s*|(?<=。))(?=(?:但是|不过|然而|可是|但我|而我|但仅|但只|但人|但知识|但环境|但这))/u,
        );
    for (const part of parts) {
      const text = part.trim();
      if (!text) continue;
      // Overlap keeps a claim searchable when a long passage lacks punctuation.
      for (let i = 0; i < text.length; i += 160) {
        const slice = text.slice(i, i + 200);
        const seg = describe(slice.replace(/^(?:但是|不过|然而|可是|但|而)(?=我)/u, ''));
        out.push({ ...seg, text: slice });
        if (i + 200 >= text.length) break;
      }
    }
  }
  return out;
}

function lexicalHit(query, row, overlap, qWeight) {
  const start = query.flat.indexOf(row.flat);
  if (start >= 0) {
    const lo = start < 4 ? 0 : start;
    const hi = start + row.flat.length;
    const parity = query.denials.filter((pos) => pos >= lo && pos <= hi).length % 2;
    const exact = query.flat === row.flat;
    return {
      score: (exact ? 1.4 : 1.05) + Math.min(24, row.flat.length) / 100,
      flip: parity !== row.denials.length % 2,
      literal: true,
    };
  }
  const cover = overlap / row.weight;
  const dice = (2 * overlap) / (qWeight + row.weight);
  return {
    score: 0.47 * cover + 0.53 * dice,
    flip: query.denials.length % 2 !== row.denials.length % 2,
    literal: false,
  };
}

export function rankFragment(segment, index) {
  const query = signature(segment.value);
  const exact = index.wholeClaims.get(claimKey(segment.value));
  if (exact) return { kind: 'view', item: exact, reverse: segment.reverse, score: 2, segment };
  const named = namedEntries(segment.value, index.titles);
  const resources = named && {
    kind: 'resources',
    items: segment.value.includes('《')
      ? [...named].sort((a, b) => Number(b.kind === 'book') - Number(a.kind === 'book'))
      : named,
    segment,
  };
  if (query.flat.length < 2) return resources ?? null;
  const overlaps = new Map();
  let qWeight = 0;
  for (const gram of query.grams) {
    const w = index.weight(gram);
    qWeight += w;
    for (const row of index.postings.get(gram) ?? []) {
      overlaps.set(row, (overlaps.get(row) ?? 0) + w);
    }
  }
  const topics = new Map();
  const related = new Map();
  let direct = null;
  for (const [row, weight] of overlaps) {
    const hit = lexicalHit(query, row, weight, qWeight);
    if (row.type === 'stance' || row.type === 'topic') {
      let topic = topics.get(row.item.id);
      if (!topic) {
        topic = { item: row.item, scores: [0, 0], names: 0, relevance: 0 };
        topics.set(row.item.id, topic);
      }
      if (row.type === 'topic') {
        if (hit.literal) {
          topic.names++;
          topic.relevance = Math.max(
            topic.relevance,
            query.flat === row.flat ? 0.93 : 0.49 + Math.min(8, row.flat.length) / 100,
          );
        }
      } else {
        const side = hit.flip !== segment.reverse ? 1 - row.side : row.side;
        const score = hit.score - (hit.flip && !hit.literal ? 0.12 : 0);
        topic.scores[side] = Math.max(topic.scores[side], score);
      }
    } else {
      if (row.type === 'claim' && !segment.question && (hit.literal || hit.score >= 0.86)) {
        if (!direct || direct.score < hit.score)
          direct = {
            kind: 'view',
            item: row.item,
            reverse: hit.flip !== segment.reverse,
            score: hit.score,
          };
      }
      if (!hit.literal && (row.type !== 'claim' || hit.score < 0.59)) continue;
      if (
        row.type !== 'claim' &&
        row.flat.length <= 2 &&
        query.flat.length > 2 &&
        !segment.question &&
        !segment.value.includes('《') &&
        row.type !== 'person'
      )
        continue;
      const kind = row.type === 'claim' ? 'view' : row.type;
      const key = kind + '/' + row.item.id;
      const score = hit.score + (query.flat === row.flat ? 0.24 : 0);
      if (!related.has(key) || related.get(key).score < score)
        related.set(key, { kind, item: row.item, score });
    }
  }
  const candidates = [];
  for (const t of topics.values()) {
    for (const [side, patterns] of index.relations.get(t.item.id).entries()) {
      for (const pattern of patterns) {
        const match = pattern.exec(query.marked);
        if (!match) continue;
        const before = query.marked.slice(0, match.index);
        const denied = /¬(?:是|会|能|应该|完全)*$/u.test(before);
        const direction = denied !== segment.reverse ? 1 - side : side;
        t.scores[direction] = Math.max(t.scores[direction], 1.29 + Math.min(match[0].length, 22) / 300);
      }
    }
    const side = t.scores[1] > t.scores[0] ? 1 : 0;
    const best = t.scores[side];
    const margin = best - t.scores[1 - side];
    const certain = (best >= 0.79 || (t.names && best >= 0.6)) && margin >= (best > 1 ? 0.018 : 0.09);
    const topicMatch = t.relevance + Math.min(0.11, Math.max(0, t.names - 1) * 0.055);
    const relevance = Math.max(best, topicMatch, segment.question && t.names ? 0.62 : 0);
    if (!certain && relevance < 0.56) continue;
    candidates.push({
      kind: 'topic',
      item: t.item,
      side: certain && !segment.question ? side : null,
      score: relevance,
    });
  }
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  const readingList = [...related.values()].sort((a, b) => b.score - a.score).slice(0, 5);
  // A shared keyword such as “人性” can name a whole dispute as well as several readings.
  const sharedSubject =
    named?.length > 1 && top?.item.terms.some((term) => titleKey(term) === titleKey(segment.value));
  if (resources && !sharedSubject && (!top || top.score < 1.25)) return resources;
  if (direct && (!top || direct.score > top.score + 0.06)) return { ...direct, segment };
  // A bare author or title is a catalog lookup, not a proposed thesis.
  if (!sharedSubject && readingList[0]?.score >= 1.6 && (!top || top.score < 1.25))
    return { kind: 'resources', items: readingList, segment };
  if (top) {
    if (candidates[1] && top.score < 1 && top.score - candidates[1].score < 0.065) top.side = null;
    return {
      ...top,
      resources,
      alternatives: candidates.slice(1, 3).filter((c) => c.score >= Math.max(0.6, top.score - 0.2)),
      segment,
    };
  }
  if (readingList.length) return { kind: 'resources', items: readingList, segment };
  return null;
}

export async function findReadings(passage, index, isCurrent = () => true) {
  const hits = [],
    cache = new Map(),
    seen = new Set();
  // A title or a complete catalog claim may contain internal punctuation.
  const parts = passage.split(/[\r\n]+/u).flatMap((line) => {
    const text = line.trim();
    if (index.wholeClaims.has(claimKey(text)) || namedEntries(text, index.titles))
      return [describe(text)];
    return splitPassage(line);
  });
  for (const [i, part] of parts.entries()) {
    if (i && i % 25 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    if (!isCurrent()) return null;
    if (seen.has(part.text)) continue;
    seen.add(part.text);
    const key = [part.value, part.reverse, part.question].join('\u001f');
    if (!cache.has(key)) cache.set(key, rankFragment(part, index));
    const hit = cache.get(key);
    if (hit) hits.push({ ...hit, segment: part });
  }
  return { hits, distinct: seen.size };
}

function argText(value) {
  return value.replace(/[\r\n]+/g, ' ').replace(/[\\[\]<>#*_~]/g, '\\$&');
}

export function exportArgdown(thesis, support, oppose, lookup) {
  const lines = ['[待议主张]: ' + argText(thesis)];
  for (const [sign, lane] of [
    ['+', support],
    ['-', oppose],
  ]) {
    for (const edge of lane) {
      const view = lookup.views.get(edge.view);
      const author = lookup.people.get(view.author);
      const book = lookup.books.get(view.book);
      const source =
        (book ? '《' + book.title + '》' : '') + (view.passage || (!book ? author.start : ''));
      const label = [author.name, view.title, edge.part, sign === '+' ? '赞同' : '质疑'].join(' · ');
      lines.push(
        '  ' +
          sign +
          ' <' +
          argText(label) +
          '>: ' +
          argText(edge.why + ' 参读' + source.replace(/。$/u, '') + '。'),
      );
    }
  }
  return lines.join('\n') + '\n';
}
