import { buildRelatedIndex, relatedViews } from './related.js';
import { evidenceCheck, reasoningFor } from './reasoning.js';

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
    .replace(/只不过是|不外乎|无非就是|不过是|说到底就是|纯粹是/gu, '只是')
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
  const triggers = new Map();
  const vocabulary = new Map();
  const titles = new Map();
  const wholeClaims = new Map();
  const wholePositions = new Map();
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
    const clues = new Set(topic.terms);
    relations.set(
      topic.id,
      topic.positions.map((position) =>
        (position.patterns ?? []).map((groups) => {
          const choices = groups.map((group) => group.split('|'));
          for (const word of choices.flat()) if (word.length >= 2) clues.add(word);
          const normalized = choices.map((group) => group.map(normalize));
          // The vocabulary of a relation may be absent from the authored claims.
          // Index one required group so those paraphrases can trigger it too.
          const keys = normalized.find((group) =>
            group.every((term) => term.replaceAll('¬', '').length >= 2),
          );
          for (const term of keys ?? []) {
            const key = term.replaceAll('¬', '').slice(0, 2);
            if (!triggers.has(key)) triggers.set(key, new Set());
            triggers.get(key).add(topic);
          }
          const parts = normalized.map((group) => '(?:' + group.join('|') + ')');
          return {
            pattern: new RegExp(parts.join('[^¬]{0,15}?'), 'u'),
            groups: normalized,
          };
        }),
      ),
    );
    vocabulary.set(
      topic.id,
      [...clues].sort((a, b) => b.length - a.length),
    );
    for (const [side, pos] of topic.positions.entries()) {
      for (const phrase of [pos.claim, ...pos.phrases]) {
        add(phrase, 'stance', topic, side);
        wholePositions.set(titleKey(phrase), topic.id);
      }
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
    [...postings].map(([gram, list]) => [
      gram,
      1 + Math.log((rows.length + 1) / (list.length + 1)),
    ]),
  );
  const weight = (g) => weights.get(g) ?? 6;
  for (const row of rows) row.weight = [...row.grams].reduce((n, gram) => n + weight(gram), 0);
  return {
    postings,
    weight,
    relations,
    triggers,
    vocabulary,
    titles,
    wholeClaims,
    wholePositions,
    related: buildRelatedIndex(catalog.views),
  };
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
          ({ kind, item: p }) =>
            kind === 'person' && (p.id === item.author || p.id === item.coauthor),
        ),
      );
    if (matches?.length) return matches;
  }
}

const rejectPrefix =
  /^(?:对此[，, ]*)?(?:(?:我|我们)(?:不赞成|不同意|不赞同|不认同|不认可|不认为|不觉得|不相信|反对|否认)|(?:我|我们)?(?:并不|并非|绝不)(?:认同|认可|同意|赞同|赞成|认为|觉得|相信)|不能说)\s*[：:“「『"]*/u;
const rejectSuffix =
  /[，,\s]*(?:(?:但|但我|但是|可是|然而|不过)[，,\s]*)?(?:我|我们)?(?:却)?(?:(?:并不|不)(?:赞成|同意|赞同|认同|认可|这么认为|这样认为|这么想)|反对)(?:这一?种?说法|这[一个种]?看法|这个观点|这种观点)?[。！!]?$/u;
const reportedOpinion =
  /(?:有的?人|一些人|有些人|不少人|他们|有人却|他|她|一方|另一方)(?:说|认为|主张|觉得|相信|以为)|书里(?:说|写道)|文章(?:说|提到)|据说/u;
const reportPrefix = new RegExp('^(?:' + reportedOpinion.source + ')[：:“「『",，\\s]*', 'u');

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
  if (
    reportedOpinion.test(value) ||
    /《[^》]+》[^。！？]{0,20}(?:表达|认为|说过|说到|提到|写道|提出|主张|指出)/u.test(value)
  )
    reported = true;
  value = value.replace(/^(?:我|我们)(?:认为|觉得|相信|主张|同意|赞成|赞同|认同)\s*/u, '');
  const question =
    /[?？]|(?:吗|呢)[。！!”」]?$/u.test(value) ||
    /^(?:请问|为何|为什么|如何|怎样|什么是|能否|是否|(?:要|需要|应当|应该|得)?(?:留意|看看|注意|考察|判断|想想|核实).{0,32}是否)/u.test(
      value,
    ) ||
    /是不是|该不该|会不会|(?<![功本性技才可])能不能|究竟[^，。]{0,12}(?:还是|有多)/u.test(value);
  return { text, value, reverse, reported, question };
}

export function splitPassage(passage) {
  const out = [];
  for (const [sentence] of passage.matchAll(/[^。！？!?；;\n\r]+[。！？!?；;]?/gu)) {
    const tail = rejectSuffix.test(sentence.trim());
    const parts = tail
      ? [sentence]
      : sentence.split(
          /[，,]\s*(?=(?:但是|不过|然而|可是|但我|而我|但仅|但只|但人|但知识|但环境|但这|另一方面|而在我看来|与此相反|(?:另一些人|有人|我|我们|他|她)(?:却|则|也)?(?:不|并不)?(?:认为|觉得|主张|相信|同意|赞成)))|(?<!\d)\.(?=\s)|(?<=\S)\s+(?=(?:[1-9][.、)）]|第[一二三四五六七八九]|[一二三四五六七八九]是))/u,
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
  function includeTopic(item) {
    if (!topics.has(item.id)) topics.set(item.id, { item, scores: [0, 0], names: 0, relevance: 0 });
    return topics.get(item.id);
  }
  for (const gram of query.grams)
    for (const topic of index.triggers.get(gram) ?? []) includeTopic(topic);
  const related = new Map();
  let direct = null;
  for (const [row, weight] of overlaps) {
    const hit = lexicalHit(query, row, weight, qWeight);
    if (row.type === 'stance' || row.type === 'topic') {
      const topic = includeTopic(row.item);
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
      for (const { pattern, groups } of patterns) {
        const match = pattern.exec(query.marked);
        if (!match) {
          // A variation in word order can identify an issue, but supplies no
          // reliable evidence for the direction of the author's argument.
          if (
            t.relevance < 0.56 &&
            groups.length >= 3 &&
            groups.every((group) =>
              group.some((term) => term.length >= 2 && query.marked.includes(term)),
            )
          )
            t.relevance = 0.58;
          continue;
        }
        const before = query.marked.slice(0, match.index);
        const denied =
          /¬(?:是|会|能|应该|完全|所有|每个|每种|的|认为|赞成|认可|代表|意味着|一定|可以)*$/u.test(
            before,
          );
        const direction = denied !== segment.reverse ? 1 - side : side;
        t.scores[direction] = Math.max(
          t.scores[direction],
          1.29 + Math.min(match[0].length, 22) / 300,
        );
      }
    }
    const side = t.scores[1] > t.scores[0] ? 1 : 0;
    const best = t.scores[side];
    const margin = best - t.scores[1 - side];
    const certain =
      (best >= 0.79 || (t.names && best >= 0.6)) && margin >= (best > 1 ? 0.018 : 0.09);
    const topicMatch = t.relevance + Math.min(0.11, Math.max(0, t.names - 1) * 0.055);
    const relevance = Math.max(best, topicMatch, segment.question && t.names ? 0.62 : 0);
    if (!certain && relevance < 0.56) continue;
    candidates.push({
      kind: 'topic',
      item: t.item,
      side: certain && !segment.question ? side : null,
      score: relevance,
      certain,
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
      parallel: candidates.slice(1).filter((c) => c.certain && c.score >= 1),
      alternatives: candidates.slice(1, 3).filter((c) => c.score >= Math.max(0.6, top.score - 0.2)),
      segment,
    };
  }
  if (readingList.length) return { kind: 'resources', items: readingList, segment };
  return null;
}

// A sentence may contain several claims. Try small overlapping windows as well
// as the entire sentence so a premise and its conclusion can stay together.
function* clauseWindows(text) {
  const numbered = /(?:^|[，,：:\s])1(?:是|[、.)）])/u.test(text);
  const boundary = /[，,：:]+|\s+(?=[2-9](?![\d.]))/gu;
  const chunks = [];
  let start = 0;
  for (const m of text.matchAll(boundary)) {
    if (!numbered && !m[0].trim()) continue;
    if (m.index > start) chunks.push([start, m.index]);
    start = m.index + m[0].length;
  }
  if (start < text.length) chunks.push([start, text.length]);
  for (let i = 0; i < chunks.length; i++) {
    for (let j = i; j < Math.min(i + 3, chunks.length); j++) {
      const value = text.slice(chunks[i][0], chunks[j][1]).trim();
      if (value.length >= 4 && value.length < text.length) {
        yield { text: value, offset: text.indexOf(value, chunks[i][0]), single: i === j };
      }
    }
  }
}

function mentionedBooks(text, index) {
  const books = new Map();
  for (const [, title] of text.matchAll(/《([^《》\r\n]{1,100})》/gu)) {
    for (const entry of index.titles.get(titleKey(title)) ?? [])
      if (entry.kind === 'book') books.set(entry.item.id, entry.item);
  }
  return [...books.values()];
}

function evidence(segment, hit, index) {
  const words = hit.kind === 'topic' ? index.vocabulary.get(hit.item.id) : hit.items?.[0]?.clues;
  if (!words) return segment;
  const text = segment.text.toLowerCase();
  const clues = [];
  for (const word of words) {
    if (text.includes(word.toLowerCase()) && !clues.some((clue) => clue.includes(word)))
      clues.push(word);
  }
  return { ...segment, clues, books: mentionedBooks(segment.text, index) };
}

// Keep context for claims split over a sentence boundary, but never connect
// unrelated paragraphs, infer an answer to a question, or invert a quotation.
function bridge(previous, part, passage) {
  if (
    !previous ||
    previous.question ||
    previous.reverse ||
    previous.reported ||
    part.reverse ||
    part.question ||
    part.reported ||
    previous.end > part.start ||
    part.end - previous.start > 180
  )
    return null;
  const gap = passage.slice(previous.end, part.start);
  if (
    /(?:\r?\n)[ \t]*(?:\r?\n)|[；;]/u.test(gap) ||
    /[；;]$/u.test(previous.text) ||
    !/^(?:这|那|其|他|她|它|也|而|但|可是|可他|可她|然而|只是|只不过|无非|归根|说到底|本质|因为|原来|所以|于是|其实|换句话说|因此|结果|从此|仍|还|就|又|总|却|更|才|也就是说|可见|对此|反而|到头来|我觉得|我认为|在我看来)/u.test(
      part.text,
    )
  )
    return null;
  return {
    ...describe(passage.slice(previous.start, part.end)),
    start: previous.start,
    end: part.end,
  };
}

function* passageSegments(passage, index) {
  for (const line of passage.matchAll(/[^\r\n]+/gu)) {
    const text = line[0].trim();
    const exact = index.wholeClaims.has(claimKey(text)) || namedEntries(text, index.titles);
    let offset = 0;
    for (const part of exact ? [describe(text)] : splitPassage(line[0])) {
      const local = line[0].indexOf(part.text, offset);
      const start = line.index + local;
      yield { ...part, start, end: start + part.text.length, exact: !!exact };
      offset = local + Math.max(1, part.text.length - (part.text.length === 200 ? 40 : 0));
    }
  }
}

function readSegment(part, lookup, index) {
  const hit = lookup(part);
  if (part.exact || hit?.kind === 'view') return hit ? [{ ...hit, segment: part }] : [];
  // A full curated paraphrase can also match a broader pattern within it.
  // Keep that pattern as a reading option, not a second independent claim.
  const whole = index.wholePositions.get(titleKey(part.value));
  const found = new Map();
  // A pair of opposing speakers may share a sentence. Use only strong,
  // non-overlapping clauses here. Sliding windows can cover both voices.
  const voices = new Map();
  const independent =
    !whole && !part.question && !/^(?:假如|假设|如果|倘若|要是|假定|设想|是否)/u.test(part.value);
  function collect(segment, result, full, single = false) {
    if (result?.kind !== 'topic') return;
    for (const candidate of [result, ...(result.parallel ?? [])]) {
      if (whole && whole !== candidate.item.id) continue;
      if (!full && (!candidate.certain || candidate.score < 0.95)) continue;
      if (
        independent &&
        single &&
        candidate.certain &&
        candidate.score >= 1 &&
        candidate.side != null &&
        !segment.question
      ) {
        const id = candidate.item.id;
        if (!voices.has(id)) voices.set(id, new Map());
        const sides = voices.get(id);
        if (!sides.has(candidate.side))
          sides.set(candidate.side, { alternatives: [], ...candidate, sources: [] });
        sides.get(candidate.side).sources.push(segment);
      }
      const old = found.get(candidate.item.id);
      if (old?.certain) {
        if (candidate.certain && (old.side === candidate.side || segment.question))
          old.sources.push(segment);
        continue;
      }
      found.set(candidate.item.id, {
        alternatives: [],
        ...candidate,
        sources: [segment],
      });
    }
  }
  collect(part, hit, true);
  // A prefix or suffix rejecting a quoted sentence governs the whole sentence.
  if (!part.reverse && !rejectSuffix.test(part.text)) {
    for (const { text, offset, single } of clauseWindows(part.text)) {
      const slice = describe(text);
      slice.start = part.start + offset;
      slice.end = slice.start + text.length;
      slice.question ||= part.question;
      if (!/^(?:而|但)?我(?:们)?(?:说|认为|主张)/u.test(text)) slice.reported ||= part.reported;
      collect(slice, lookup(slice), false, single);
    }
  }
  if (found.size) {
    const candidates = [...found.values()].flatMap((m) => {
      const sides = voices.get(m.item.id);
      return sides?.size === 2 ? [...sides.values()] : [m];
    });
    // Prefer the actual statement over coincidental subject words nearby.
    const hits = candidates.some((h) => h.certain)
      ? candidates.filter((h) => h.certain)
      : candidates;
    for (const m of hits) {
      // A single argument benefits from its premise and consequence. With
      // several arguments, retain every independent span for the same one.
      const sources =
        hits.length === 1
          ? [part]
          : m.sources.filter(
              (a, i, all) =>
                !all.some(
                  (b, j) =>
                    a.start <= b.start &&
                    a.end >= b.end &&
                    (a.start !== b.start || a.end !== b.end || j < i),
                ),
            );
      m.evidence = sources.map((s) => evidence(s, m, index));
      m.segment = m.evidence[0];
      if (m.segment.question) m.side = null;
      // The named work may precede a shorter quotation by a colon.
      if (part.reported && !m.segment.books.length && part.text.includes('《')) {
        m.segment.books = mentionedBooks(part.text, index);
      }
      delete m.sources;
      m.alternatives = m.alternatives.filter((a) => !found.has(a.item.id));
    }
    const at = (m) =>
      m.segment.start -
      part.start +
      Math.min(
        m.segment.text.length,
        ...m.segment.clues.map((c) => m.segment.text.toLowerCase().indexOf(c.toLowerCase())),
      );
    return hits.sort((a, b) => at(a) - at(b));
  }
  return hit ? [{ ...hit, segment: part }] : [];
}

export async function findReadings(passage, index, isCurrent = () => true) {
  const hits = [],
    facts = [],
    seen = new Map(),
    places = [];
  const grouped = new Map(),
    suggestions = new Map();
  let previous = null,
    i = 0;
  for (const part of passageSegments(passage, index)) {
    if (++i % 16 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    if (!isCurrent()) return null;
    const prior = previous;
    previous = part;
    const first = seen.get(part.text);
    const place = {
      start: part.start,
      end: part.end,
      origin: first?.start ?? part.start,
      fact: first?.fact,
    };
    places.push(place);
    if (first) continue;
    seen.set(part.text, place);
    const check = evidenceCheck(part.text);
    if (check) {
      place.fact = facts.length;
      facts.push(part.text);
    }
    // Bounded to this sentence, even when reading a book-length passage.
    const cache = new Map();
    const lookup = (segment) => {
      const key = [segment.value, segment.question, segment.reverse].join('\u001f');
      if (!cache.has(key)) cache.set(key, rankFragment(segment, index));
      return cache.get(key);
    };
    let matches = readSegment(part, lookup, index);
    if (check)
      matches = matches.filter((m) => (m.kind === 'topic' ? m.certain : m.kind === 'view'));
    if (!part.exact && !check && !matches.some((m) => m.kind === 'view' || m.certain)) {
      const pair = bridge(prior, part, passage);
      const joined = pair && lookup(pair);
      if (
        joined?.kind === 'topic' &&
        joined.certain &&
        joined.score > 1 &&
        !grouped.has(joined.item.id + '/' + joined.side)
      ) {
        matches = [{ ...joined, segment: evidence(pair, joined, index), connected: true }];
      }
    }
    // Detect reasoning outside the debate catalogue too. Never turn an
    // inference pattern into supposed support for the user's conclusion.
    if (!matches.length && !part.exact && !part.question && !check) {
      const reasoning = reasoningFor(part.text);
      if (reasoning)
        matches.push({
          kind: 'argument',
          reasoning,
          segment: { ...part, clues: reasoning.clues, books: mentionedBooks(part.text, index) },
        });
    }
    for (const m of matches) {
      if (m.kind !== 'topic') {
        hits.push(m);
        continue;
      }
      const key = m.item.id + '/' + m.side;
      const existing = grouped.get(key);
      m.evidence ??= [m.segment];
      if (check && m.evidence.some((span) => evidenceCheck(span.text))) m.check = check;
      if (!m.segment.question && !m.segment.reverse) m.reasoning = reasoningFor(m.segment.text);
      if (existing) {
        existing.check ??= m.check;
        for (const span of m.evidence)
          if (!existing.evidence.some((e) => e.text === span.text)) existing.evidence.push(span);
      } else {
        hits.push(m);
        grouped.set(key, m);
      }
    }
    if (
      !check &&
      matches.every((h) => h.kind === 'argument' || (h.kind === 'topic' && !h.certain))
    ) {
      for (const entry of relatedViews(part.text, index.related)) {
        const old = suggestions.get(entry.item.id);
        if (!old || old.score < entry.score)
          suggestions.set(entry.item.id, { ...entry, segment: part });
      }
    }
  }
  // Weak mentions of a topic already covered add context, not a second stance.
  const results = hits.filter((m) => {
    if (m.kind !== 'topic' || m.side !== null || m.segment.question) return true;
    const firm = [0, 1].map((side) => grouped.get(m.item.id + '/' + side)).filter(Boolean);
    if (firm.length !== 1) return true;
    firm[0].evidence.push(...m.evidence);
    return false;
  });
  if (suggestions.size) {
    const items = [...suggestions.values()].sort((a, b) => b.score - a.score).slice(0, 4);
    if (!results.length) {
      const segment = evidence(items[0].segment, { items }, index);
      results.push({ kind: 'resources', items, segment, related: true });
    } else {
      return { hits: results, distinct: seen.size, facts, places, related: items };
    }
  }
  return { hits: results, distinct: seen.size, facts, places, related: [] };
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
      const label = [author.name, view.title, edge.part, sign === '+' ? '赞同' : '质疑'].join(
        ' · ',
      );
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
