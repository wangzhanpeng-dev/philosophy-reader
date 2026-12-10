(() => {
  "use strict";

  const form = document.getElementById("compare-form");
  if (!form) return;

  const input = document.getElementById("compare-input");
  const status = document.getElementById("compare-status");
  const results = document.getElementById("compare-results");
  const picker = document.getElementById("compare-picker");
  const select = document.getElementById("compare-segment");
  const detail = document.getElementById("compare-detail");
  const examples = form.querySelector(".compare-examples");
  const clear = form.querySelector(".compare-clear");
  const topics = JSON.parse(document.getElementById("compare-data").content.textContent);
  let catalog;
  let index;
  let matches = [];
  let generation = 0;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  // Keep source excerpts verbatim. Only the search form of a sentence is folded.
  // The denial marker stays attached to its position, including inside a matched phrase.
  function normalize(text) {
    return text.normalize("NFKC").toLowerCase()
      .replace(/(?:不能不|不得不|不可能不)/gu, "必须")
      .replace(/不但|不仅仅|不仅/gu, "")
      .replace(/无意识/gu, "潜意识")
      .replace(/并非没有|并不是没有/gu, "有")
      .replace(/(?:我|我们)?(?:绝不|并不|不)(?:认为|同意|认可|赞同|相信|认同|主张|觉得)|(?:我|我们)(?:反对|否认)|不能说/gu, "¬")
      .replace(/(?:我|我们)(?:认为|觉得|相信|主张|同意|赞同)/gu, "")
      .replace(/并不是|并非|绝非/gu, "¬")
      .replace(/不一定|未必/gu, "¬一定")
      .replace(/没有|毫无/gu, "¬有")
      .replace(/无法|不能够|不能/gu, "¬能")
      .replace(/无关/gu, "¬有关")
      .replace(/并不|绝不|从不|不(?!同|断|平等|公平|安|幸)/gu, "¬")
      .replace(/来源于|来自于|源自|源于|出自|起源于/gu, "来自")
      .replace(/依然|仍然|依旧|仍旧|照样/gu, "仍")
      .replace(/能够|可以/gu, "能")
      .replace(/作出选择|做出选择/gu, "选择")
      .replace(/感性经验|亲身经验/gu, "经验")
      .replace(/他者|其他人|别人/gu, "他人")
      .replace(/制约|约束|束缚/gu, "限制")
      .replace(/结果|后果/gu, "后果")
      .replace(/评判|判定/gu, "判断")
      .replace(/必然|肯定会/gu, "一定")
      .replace(/独自|仅仅|仅凭/gu, "只")
      .replace(/看清|清楚|明白/gu, "了解")
      .replace(/所追求的|想得到的/gu, "想要的")
      .replace(/并且/gu, "")
      .replace(/[^\p{L}\p{N}¬]/gu, "");
  }

  function signature(text) {
    const marked = normalize(text);
    let flat = "";
    const denials = [];
    for (const char of marked) {
      if (char === "¬") denials.push(flat.length);
      else flat += char;
    }
    const grams = new Set();
    for (let i = 1; i < flat.length; i++) grams.add(flat.slice(i - 1, i + 1));
    return { marked, flat, denials, grams, weight: 0 };
  }

  function readCatalog() {
    const views = new Map();
    for (const sheet of document.querySelectorAll(".person-sheet")) {
      const person = sheet.querySelector("h2").textContent.trim();
      const personId = sheet.id.slice("person-".length);
      const books = [...sheet.querySelectorAll(".profile-book")].map(book => ({
        id: book.id, title: book.querySelector("h4").textContent.trim().slice(1, -1)
      }));
      for (const node of sheet.querySelectorAll(".concept")) {
        const id = node.id;
        const ref = personId + "/" + id.slice(("concept-" + personId + "-").length);
        const passage = node.querySelector(".passage").textContent.replace(/^原著线索\s*/u, "").trim();
        const context = [...node.querySelectorAll(".concept-body > p:not(.concept-claim, .passage)")]
          .map(p => p.textContent.replace(/^继续追问\s*/u, "").trim());
        views.set(ref, {
          id, ref, person, title: node.querySelector("summary span").textContent.trim(),
          claim: node.querySelector(".concept-claim").textContent.trim(), passage, context,
          book: books.find(book => passage.includes(book.title))
        });
      }
    }
    return views;
  }

  function buildIndex() {
    const postings = new Map();
    const rows = [];
    function addRow(text, key, side, type) {
      const sig = signature(text);
      if (sig.flat.length < 2) return;
      const row = { ...sig, key, side, type };
      rows.push(row);
      for (const gram of sig.grams) {
        if (!postings.has(gram)) postings.set(gram, []);
        postings.get(gram).push(row);
      }
    }
    for (const topic of topics) {
      topic.searchTerms = [...new Set(topic.terms.map(term => signature(term).flat))].sort((a, b) => b.length - a.length);
      topic.positions.forEach((position, side) => {
        position.relations = (position.cues || []).map(groups => {
          const parts = groups.map(group => "(?:" + group.split("|").map(normalize).join("|") + ")");
          return new RegExp(parts.join("[^¬]{0,18}?"), "u");
        });
        for (const phrase of [position.claim, ...position.phrases]) addRow(phrase, topic, side, "topic");
      });
    }
    for (const view of catalog.values()) {
      addRow(view.title, view, null, "title");
      addRow(view.person, view, null, "author");
      for (const sentence of view.claim.split(/[。！？；]/u)) {
        if (sentence.trim()) addRow(sentence, view, 0, "claim");
      }
      for (const line of view.context) {
        for (const clause of line.split(/[。！？；，]/u)) {
          if (clause.length >= 8) addRow(clause, view, null, "context");
        }
      }
    }
    const weights = new Map();
    for (const [gram, list] of postings) {
      weights.set(gram, 1 + Math.log1p(rows.length / list.length));
    }
    for (const row of rows) {
      for (const gram of row.grams) row.weight += weights.get(gram);
    }
    return { postings, weights };
  }

  function denialParity(positions, start, end) {
    return positions.filter(offset => offset >= start && offset < end).length % 2;
  }

  function evidence(query, row, overlap, sharedGrams) {
    const start = query.flat.indexOf(row.flat);
    const named = row.type === "author" || row.type === "title";
    const explicit = start >= 0 && (row.flat.length >= 3 || (named && row.flat.length >= 2));
    if (!explicit && sharedGrams < 2) return null;
    // An outer denial before a subject applies to the following predicate too.
    // A nearby denial outside the actual matched span is otherwise left out.
    const from = explicit && start > 3 ? start : 0;
    const to = explicit ? start + row.flat.length : query.flat.length;
    const opposite = denialParity(query.denials, from, to) !== row.denials.length % 2;
    if (explicit) {
      return { score: 1 + Math.min(row.flat.length, 24) / 100 - (opposite ? .03 : 0), opposite, explicit };
    }
    const coverage = overlap / row.weight;
    const dice = 2 * overlap / (row.weight + query.weight);
    return { score: .57 * coverage + .43 * dice, opposite, explicit };
  }

  function asksQuestion(text) {
    if (/[?？]|^(?:请问|为什么|为何|如何|怎样|究竟|什么是|我想知道)|[吗呢][。！!]?$/u.test(text)) return true;
    const probe = /是否|能否|可否|有没有|会不会|能不能|该不该|是不是|意味着什么|是什么|从哪里来/u.exec(text);
    if (!probe) return false;
    if (probe.index > 0 && /要看|取决于|得看|在于/u.test(text.slice(probe.index + probe[0].length))) return false;
    return !/思考|判断|知道|考虑|取决于|检验|关心|了解|要看|决定|检视|审视/u.test(text.slice(0, probe.index));
  }

  function* segments(text) {
    // Short overlapping windows keep long, unpunctuated pastes searchable to their end.
    const pieces = text.matchAll(/[^。！？!?；;\n\r]+[。！？!?；;]?/gu);
    const tailRejection = /[，,]?\s*(?:但|不过|然而)?我(?:并不|不)(?:赞同|同意|认同|这么认为)(?:这种|这个|这一)?(?:看法|说法|观点)?[。！!]?$/u;
    const leadingRejection = /^(?:(?:但是|然而|可是|但|不过)[，,\s]*)?(?:我|我们)?(?:并不|不)(?:赞同|同意|认同|认为|相信|觉得|主张)|^(?:我|我们)(?:反对|否认)/u;
    for (const [sentence] of pieces) {
      const rejected = sentence.match(tailRejection);
      const parts = rejected ? [sentence] : sentence.split(/(?=(?:但是|然而|可是|但我|但这|而我(?:认为|觉得)))/u);
      for (const part of parts) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        for (let offset = 0; offset < trimmed.length; offset += 180) {
          const quote = trimmed.slice(offset, offset + 220);
          const assertion = rejected ? quote.replace(tailRejection, "") : quote;
          const searchText = assertion.replace(leadingRejection, "");
          yield { quote, searchText, openQuestion: asksQuestion(trimmed), rejected: Boolean(rejected) !== (searchText !== assertion) };
          if (offset + 220 >= trimmed.length) break;
        }
      }
    }
  }

  function retrieve(segment) {
    const query = signature(segment.searchText);
    if (query.flat.length < 2) return [];
    const shared = new Map();
    for (const gram of query.grams) {
      const weight = index.weights.get(gram) || 6;
      query.weight += weight;
      for (const row of index.postings.get(gram) || []) {
        let item = shared.get(row);
        if (!item) { item = { weight: 0, count: 0 }; shared.set(row, item); }
        item.weight += weight;
        item.count++;
      }
    }
    const topicScores = new Map();
    const direct = [];
    const related = [];
    for (const [row, overlap] of shared) {
      const hit = evidence(query, row, overlap.weight, overlap.count);
      if (!hit || hit.score < .33) continue;
      const opposite = hit.opposite !== segment.rejected;
      if (row.type === "topic") {
        if (!topicScores.has(row.key)) topicScores.set(row.key, [0, 0]);
        const scores = topicScores.get(row.key);
        const side = opposite ? 1 - row.side : row.side;
        // Reversing a loose paraphrase is weaker evidence than matching an explicit denial.
        const score = hit.score - (!hit.explicit && hit.opposite ? .14 : 0);
        scores[side] = Math.max(scores[side], score);
      } else {
        const entry = { kind: "related", view: row.key, quote: segment.quote, score: hit.score };
        if (row.type === "claim" && !segment.openQuestion && (hit.explicit || (hit.score >= .82 && overlap.count >= 5))) {
          direct.push({ ...entry, kind: "concept", side: opposite ? 1 : 0 });
        } else if (hit.explicit || (hit.score >= .44 && overlap.count >= 3)) {
          if (row.type === "author") entry.score = .43;
          else if (segment.searchText.includes(row.key.person)) entry.score += .12;
          related.push(entry);
        }
      }
    }

    const candidates = [];
    for (const topic of topics) {
      const scores = topicScores.get(topic) || [0, 0];
      topic.positions.forEach((position, side) => {
        for (const relation of position.relations) {
          const match = relation.exec(query.marked);
          if (!match) continue;
          const prefix = query.marked.slice(0, match.index);
          const negated = /¬(?:是|能|会|应当|应该|只|完全|一定|都)*$/u.test(prefix);
          const orientation = negated !== segment.rejected ? 1 - side : side;
          scores[orientation] = Math.max(scores[orientation], .99 + Math.min(match[0].length, 18) / 100);
        }
      });
      const side = scores[1] > scores[0] ? 1 : 0;
      const best = scores[side];
      const terms = [];
      for (const term of topic.searchTerms) {
        if (query.flat.includes(term) && !terms.some(longer => longer.includes(term))) terms.push(term);
      }
      const isTopicName = terms.includes(query.flat);
      const certain = best >= .57 && (terms.length || best >= .75) && best - scores[1 - side] >= (best >= 1 ? .02 : .075);
      if (!certain && !isTopicName && !(terms.length && best >= .39) && terms.length < 2) continue;
      const partial = best < .95 && /(?:不能|没有人能|无法|未必).{0,5}完全/u.test(segment.searchText);
      const selected = certain && !segment.openQuestion && !partial ? side : null;
      candidates.push({ kind: "topic", topic, side: selected, quote: segment.quote,
        score: best + Math.min(terms.length, 3) * .025 + (isTopicName ? .45 : 0) });
    }
    candidates.sort((a, b) => b.score - a.score);
    direct.sort((a, b) => b.score - a.score);
    if (direct.length && (!candidates.length || (direct[0].score >= 1 && candidates[0].score < .9))) return [direct[0]];
    if (candidates.length) {
      const first = candidates[0];
      return candidates.filter((entry, i) => i === 0 || (entry.score >= first.score - .06 && entry.score >= .65)).slice(0, 2);
    }
    related.sort((a, b) => b.score - a.score);
    const unique = [...new Map(related.map(entry => [entry.view.ref, entry.view])).values()].slice(0, 3);
    return unique.length ? [{ kind: "related", views: unique, quote: segment.quote, score: related[0].score }] : [];
  }

  async function search(text, ticket) {
    if (!index) { catalog = readCatalog(); index = buildIndex(); }
    const found = new Map();
    let lastYield = performance.now();
    for (const segment of segments(text)) {
      for (const hit of retrieve(segment)) {
        const id = hit.kind === "topic" ? hit.topic.id : hit.kind === "concept" ? hit.view.ref : hit.views[0].ref;
        const key = [hit.kind, id, hit.side].join(":");
        const prior = found.get(key);
        if (!prior || hit.score > prior.score) found.set(key, hit);
      }
      if (performance.now() - lastYield > 24) {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (ticket !== generation) return [];
        lastYield = performance.now();
      }
    }
    return [...found.values()];
  }

  function linkTo(id, label) {
    const link = element("a", label);
    link.href = "#" + id;
    link.setAttribute("data-open-profile", "");
    return link;
  }

  function viewCard(view, reason, qualification) {
    const card = element("article", undefined, "compare-view");
    const heading = element("h5");
    heading.append(linkTo(view.id, view.person + " · " + view.title));
    card.append(heading);
    if (qualification) card.append(element("small", qualification, "compare-qualifier"));
    card.append(element("p", reason));
    const source = element("p", "原著线索 · ", "compare-source");
    if (view.book) source.append(linkTo(view.book.id, view.passage));
    else source.append(view.passage);
    card.append(source);
    return card;
  }

  function renderColumns(container, supporting, challenging) {
    container.replaceChildren();
    for (const [label, list] of [["可能赞同", supporting], ["可能反对或限定", challenging]]) {
      const side = element("section", undefined, "compare-side");
      side.append(element("h4", label));
      for (const [ref, reason, qualification] of list) side.append(viewCard(catalog.get(ref), reason, qualification));
      if (!list.length) side.append(element("p", "读本中暂未找到能直接支撑这一侧的论证。", "compare-note"));
      container.append(side);
    }
  }

  function renderMatch(hit) {
    detail.replaceChildren(element("p", "原文片段", "compare-label"), element("blockquote", hit.quote));
    if (hit.kind === "related") {
      detail.append(element("h3", "可继续查阅的观点"), element("p", "这些观点与原文主题相近。可以打开原著线索，核对双方的理由。", "compare-note"));
      for (const view of hit.views) detail.append(viewCard(view, view.claim));
      return;
    }
    const columns = element("div", undefined, "compare-columns");
    if (hit.kind === "concept") {
      detail.append(element("h3", hit.view.title), columns);
      const row = [[hit.view.ref, hit.view.claim]];
      renderColumns(columns, hit.side === 0 ? row : [], hit.side === 1 ? row : []);
      return;
    }
    detail.append(element("h3", hit.topic.question));
    const choices = element("fieldset", undefined, "compare-positions");
    choices.append(element("legend", hit.side === null ? "选一个主张，查看可以怎样支持或质疑它。" : "当前对读的主张，可切换"));
    const controls = hit.topic.positions.map(position => element("button", position.claim));
    function choose(side) {
      hit.side = side;
      controls.forEach((button, i) => button.setAttribute("aria-pressed", String(i === side)));
      if (side === null) { columns.replaceChildren(); columns.hidden = true; return; }
      columns.hidden = false;
      const position = hit.topic.positions[side];
      renderColumns(columns, position.supporting, position.challenging);
    }
    controls.forEach((button, i) => {
      button.type = "button";
      button.addEventListener("click", () => choose(i));
      choices.append(button);
    });
    detail.append(choices, columns);
    choose(hit.side);
  }

  function clearResults() {
    generation++;
    matches = [];
    results.hidden = true;
    select.replaceChildren();
    detail.replaceChildren();
    status.textContent = "";
    input.removeAttribute("aria-invalid");
    form.removeAttribute("aria-busy");
    clear.hidden = !input.value;
    examples.hidden = Boolean(input.value.trim());
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    clearResults();
    const text = input.value.trim();
    if (!text) {
      input.setAttribute("aria-invalid", "true");
      status.textContent = "请先输入或粘贴一段文字。";
      input.focus();
      return;
    }
    const ticket = generation;
    form.setAttribute("aria-busy", "true");
    status.textContent = "正在检索读本中的观点…";
    const hits = await search(text, ticket);
    if (ticket !== generation) return;
    form.removeAttribute("aria-busy");
    matches = hits;
    if (!hits.length) {
      status.textContent = "读本中暂未找到足够贴近的观点。可以保留文中的一个判断，再写一句你这样想的理由。";
      return;
    }
    const ranked = hits.filter(hit => hit.kind !== "related");
    status.textContent = ranked.length ? "找到 " + ranked.length + " 项对读。" : "找到了相关观点，暂时无法确定赞同或反对的方向。";
    for (const [i, hit] of hits.entries()) {
      const name = hit.topic?.question || hit.view?.title || hit.views[0].title;
      const quote = hit.quote.length > 26 ? hit.quote.slice(0, 26) + "…" : hit.quote;
      const option = element("option", name + " · " + quote);
      option.value = String(i);
      select.append(option);
    }
    picker.hidden = hits.length === 1;
    const first = Math.max(0, hits.findIndex(hit => hit.kind !== "related"));
    select.value = String(first);
    renderMatch(hits[first]);
    results.hidden = false;
  });
  select.addEventListener("change", () => renderMatch(matches[Number(select.value)]));
  input.addEventListener("input", clearResults);
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("reset", () => {
    input.value = "";
    clearResults();
    input.focus();
  });
  examples.addEventListener("click", event => {
    const example = event.target.closest("[data-example]");
    if (!example) return;
    input.value = example.dataset.example;
    input.focus();
    form.requestSubmit();
  });
  form.hidden = false;
  clearResults();
})();
