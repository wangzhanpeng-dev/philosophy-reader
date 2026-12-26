import { fold } from './search.js';
import { relatedViews } from './related.js';

// These phrases identify a subject only. In particular, "自由意志" by itself
// does not imply either side of the debate over causal determinism.
const cues = [
  ['possession', /^爱$|^爱情$/u],
  ['lasting-love', /^爱$|^爱情$/u],
  ['longing', /^欲望$/u],
  ['desire', /^欲望$/u],
  ['freewill', /自由意志|因果决定|相容论|freewill/u],
  ['teach-virtue', /(?:美德|德性|品德).{0,6}(?:传授|教|学会)|德育/u],
  [
    'wealth',
    /(?:有钱|财富|赚钱|挣钱|收入).{0,14}(?:更多|越想|还想|贪|够用|够了|足够)|越有钱|钱生钱/u,
  ],
  ['recognition', /(?:虐待|暴力|胁迫|伤害|压迫|惩罚).{0,14}(?:忠诚|忠心|顺从|服从|认同)|^忠诚$/u],
  ['knowing-love', /(?:了解|认识|理解)(?:自我|自己).{0,10}爱/u],
  ['devotion', /为爱牺牲|(?:付出|牺牲).{0,8}(?:爱得|越爱|爱有多深)/u],
  ['possession', /爱.{0,8}占有|占有.{0,8}爱|控制欲/u],
  ['embodiment', /(?:爱情|恋爱|心动).{0,15}(?:激素|本能|多巴胺|化学|荷尔蒙)/u],
  ['partnership', /^婚姻$|婚姻.{0,10}(?:物质|计算|权衡|交易|金钱)/u],
  ['guilt', /内疚|负罪感|愧疚/u],
  ['jealousy', /吃醋|嫉妒/u],
  ['meaning', /(?:人生|生命|活着).{0,4}意义/u],
];
const commonQueries = new Map([
  ['人性本善', 'mencius-v1'],
  ['人性本恶', 'artifice'],
  ['爱', 'fromm-practice'],
  ['爱情', 'fromm-beginning'],
  ['欲望', 'epicurus-study-1'],
]);
const clean = (value) => fold(value).replace(/[^\p{L}\p{N}]/gu, '');
const simplify = (value) =>
  clean(value)
    .replace(
      /^(?:哲学家们?|请问|请谈谈|请介绍一下|介绍一下|什么是|如何理解|如何看待|怎样理解|我想了解|能否介绍)+/u,
      '',
    )
    .replace(/(?:是什么意思|是什么|的含义|指什么|有哪些观点|的主要观点|的观点)$/u, '');
const byScore = (a, b) => b.score - a.score;

export function createChineseSearch(index, catalog, debates, explore) {
  const book = new Map(catalog.books.map((b) => [b.id, b]));
  const topics = new Map(debates.map((t) => [t.id, t]));
  const exactTexts = new Set(catalog.views.flatMap((v) => [clean(v.title), clean(v.claim)]));
  const prompts = new Map();
  for (const item of debates) {
    prompts.set(clean(item.question), { item });
    item.positions.forEach((p, side) => {
      for (const text of [p.claim, ...p.phrases]) prompts.set(clean(text), { item, side });
    });
  }
  let items;
  function getItems() {
    items ??= catalog.views.map((v) => ({
      item: v,
      labels: [v.title, v.original, ...(v.aliases ?? [])]
        .filter(Boolean)
        .map(clean)
        .filter(Boolean),
      claim: clean(v.claim),
      text: clean(v.reason + ' ' + (v.passage ?? '')),
    }));
    return items;
  }

  // A complete work or name is a scope, even if a word in it also has an
  // everyday meaning ("爱的艺术" vs "艺术"). Keep the remaining subject.
  function scope(raw) {
    const entries = (term, kind) =>
      (index.titles.get(term) ?? []).filter((x) => x.kind === kind).map((x) => x.item);
    const quoted = raw.match(/《([^《》]+)》/u);
    // A quotation inside a known claim can refer to a different work with the
    // same name (e.g. Zeno's Republic and Plato's Republic).
    if (quoted && quoted[0] !== raw && exactTexts.has(clean(raw)))
      return { term: clean(raw), works: [] };
    let works = quoted ? entries(clean(quoted[1]), 'book') : [];
    const subject = works.length ? raw.replace(quoted[0], '') : raw;
    const full = clean(subject);
    let term = index.titles.has(full) || exactTexts.has(full) ? full : simplify(subject);
    // “柏拉图式的爱” is a complete topic, “柏拉图的爱” is an author query.
    // Use explicit book brackets to disambiguate shared titles and concepts.
    if (!works.length) {
      if (exactTexts.has(term)) return { term, works };
      const person = entries(term, 'person')[0];
      if (person) return { author: person, works, term: '' };
      works = entries(term, 'book');
      if (works.length) return { works, term: '' };
    }
    function prefix(kind, author) {
      for (let n = Math.min(term.length, 90); n >= 2; n--) {
        if (kind === 'book' && n < 3 && n < term.length) break;
        const hits = entries(term.slice(0, n), kind).filter(
          (b) => !author || b.author === author.id || b.coauthor === author.id,
        );
        if (hits.length) {
          term = term
            .slice(n)
            .replace(/^(?:的|在|对|关于|如何看待|如何理解|怎样看待|谈论|谈|说的)+/u, '');
          return hits;
        }
      }
      return [];
    }
    const author = prefix('person')[0];
    if (!works.length && !exactTexts.has(term)) works = prefix('book', author);
    if (works.length) {
      if (author) {
        const byAuthor = works.filter((b) => b.author === author.id || b.coauthor === author.id);
        if (byAuthor.length) works = byAuthor;
      }
      term = term.replace(/^(?:中|里|一书|的)+/u, '');
    }
    if (
      (works.length || author) &&
      /^(?:主要|核心)?(?:哲学)?(?:观点|主张|思想|理论|著作|讲了什么|有哪些|怎么看|说了什么)?$/u.test(
        term,
      )
    )
      term = '';
    return { author, works, term };
  }

  function questions(text, response, exact) {
    const pool = new Map();
    function add(item, score, side) {
      if (item && score > (pool.get(item.id)?.score ?? 0)) pool.set(item.id, { item, score, side });
    }
    const prompt = prompts.get(text);
    if (prompt) add(prompt.item, 1.5, prompt.side);
    for (const [id, re] of cues) if (re.test(text)) add(topics.get(id), 1.25);
    if (!exact) {
      for (const { item, score } of response.topics)
        if (score >= 0.54 && score >= (response.topics[0]?.score ?? 0) * 0.75) add(item, score);
    }
    return [...pool.values()].sort(byScore).slice(0, 3);
  }

  return function chinese(input) {
    const query = input.trim();
    const { author, works, term } = scope(query);
    const work = works.length === 1 ? works[0] : undefined;
    const scoped = !!(works.length || author);
    const empty = { views: [], topics: [], sources: [], terms: [], author, work, works };
    if (!term && !scoped) return empty;
    const rows = getItems().filter(
      ({ item: v }) =>
        (!works.length || works.some((b) => b.id === v.book)) &&
        (!author || v.author === author.id || book.get(v.book)?.coauthor === author.id),
    );
    if (!term)
      return { ...empty, views: rows.map(({ item }) => ({ item, score: 1, kind: 'scope' })) };
    const exact = rows.filter((r) => r.claim === term || r.labels.includes(term));
    const response = explore(
      term === '爱' ? '爱情' : scoped || term !== clean(query) ? term : query,
      32,
    );
    const near = questions(term, response, exact.length > 0);
    const semantic = new Map(response.views.map((r) => [r.item.id, r.score]));
    const preferred = commonQueries.get(term);
    const related = new Map(
      relatedViews(scoped ? term : query, index.related).map((v) => [v.item.id, v.score]),
    );
    const cited = new Map();
    near.forEach(({ item: t, score }, i) => {
      for (const side of t.positions) {
        for (const e of [...side.support, ...side.oppose]) {
          const weight = ((e.part === '适用范围' ? 0.7 : 1) * Math.min(score, 1)) / (1 + i * 0.65);
          cited.set(e.view, Math.max(weight, cited.get(e.view) ?? 0));
        }
      }
    });
    const hits = [];
    for (const row of rows) {
      const { item: v, labels, claim, text } = row;
      const sim = semantic.get(v.id) ?? 0;
      const topic = cited.get(v.id) ?? 0;
      const literal = term.length >= 2 && labels.some((x) => x.includes(term));
      const inClaim = term.length >= 2 && claim.includes(term);
      const mention = labels.some((x) => x.length >= 3 && term.includes(x));
      const inNotes = term.length >= 2 && text.includes(term);
      const lexical = related.get(v.id) ?? 0;
      let score = 0,
        kind = 'near';
      if (v.id === preferred || term === clean(v.title)) {
        score = 12;
        kind = 'exact';
      } else if (exact.includes(row)) {
        score = 10;
        kind = 'exact';
      } else if (literal || mention) {
        score = 3.4;
        kind = 'title';
      } else if (inClaim) {
        score = 1.9;
        kind = 'claim';
      } else if (inNotes) {
        score = 0.75;
        kind = 'notes';
      }
      // A related debate helps rank cited views, but cannot make a related
      // author into a supporter or opponent of the user's sentence.
      if (!score && !topic && !lexical && sim < (scoped ? 0.35 : 0.475)) continue;
      if (!score && !topic && !lexical && sim < (response.views[0]?.score ?? 0) * 0.78) continue;
      if (!score && !topic && !lexical && response.terms.length < 2 && sim < 0.55) continue;
      if (!score && topic) kind = 'debate';
      score += sim + topic * 1.6 + Math.min(1, lexical / 22);
      hits.push({ item: v, score, kind });
    }
    hits.sort(byScore);
    const views = hits.filter((h) => h.kind !== 'near' || (!exact.length && h.score >= 0.4));
    const visible = new Set(views.map((x) => x.item.id));
    const matches = near.filter(({ item: t }) =>
      t.positions.some((p) => [...p.support, ...p.oppose].some((e) => visible.has(e.view))),
    );
    return { ...response, author, work, works, views, topics: matches };
  };
}
