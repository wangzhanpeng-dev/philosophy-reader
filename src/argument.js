import { evidenceCheck, reasoningFor } from './reasoning.js';

// Keep offsets into the untouched input. Punctuation inside titles, quotations,
// brackets, decimal numbers and time ranges is not a clause boundary.
function* clauses(text) {
  const pairs = {
    '“': '”',
    '「': '」',
    '『': '』',
    '《': '》',
    '（': '）',
    '(': ')',
    '"': '"',
    '【': '】',
  };
  let start = 0,
    stack = [],
    paragraph = 0,
    sentence = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i],
      newline = c === '\n' || c === '\r';
    const numbered =
      c === ' ' &&
      /^[2-9](?![0-9])/u.test(text.slice(i + 1, i + 3)) &&
      /(?:^|[，,：: ])1(?:是|[.、)）])/u.test(text.slice(Math.max(0, i - 200), i));
    if (!newline && i !== text.length && !numbered) {
      if (c === stack.at(-1)) {
        stack.pop();
        continue;
      }
      if (pairs[c]) {
        stack.push(pairs[c]);
        continue;
      }
      if (stack.length || !/[。！？!?，,；;：:.]/u.test(c)) continue;
      if (/[.,:]/.test(c) && /\d/.test(text[i - 1]) && /\d/.test(text[i + 1])) continue;
      if (c === '.' && /[a-z]/i.test(text[i + 1])) continue;
      if (
        /[，,]/.test(c) &&
        /^(?:比如|例如|譬如|再者|此外|其次|首先|总之|所以|因此|然而|最后|但是|同时|我想提醒你的是|另一个现实是)$/u.test(
          text.slice(start, i).trim(),
        )
      )
        continue;
    }
    const end = i + (/[？?!！]/.test(c) ? 1 : 0);
    const raw = text.slice(start, end);
    const s = raw.trim();
    const a = start + raw.length - raw.trimStart().length;
    if (s) {
      // Split an unpunctuated conditional into its two logical roles.
      const sep = s.match(
        /^(?:只要|只有|唯有|因为|由于|如果|若是|虽然|之所以|先).{2,60}?(?=那么|就会|就能|就该|就是|才会|才能|才有|所以|是因为|但是)/u,
      );
      if (sep && s.length > sep[0].length + 2) {
        yield { text: sep[0], start: a, end: a + sep[0].length, sentence, paragraph };
        yield {
          text: s.slice(sep[0].length),
          start: a + sep[0].length,
          end: a + s.length,
          sentence,
          paragraph,
        };
      } else yield { text: s, start: a, end: a + s.length, sentence, paragraph };
    }
    start = i + 1;
    if (newline) {
      paragraph++;
      stack = [];
    }
    if (newline || /[。！？!?；;.]/u.test(c)) sentence++;
  }
}

const names = {
  premise: '前提',
  conclusion: '结论',
  objection: '反驳',
  example: '举例',
  concession: '让步',
  question: '提问',
  attribution: '转述',
  definition: '定义',
  evidence: '经验判断',
  claim: '主张',
  description: '叙述',
  condition: '条件',
  qualification: '限定',
  contrast: '对照',
  alternative: '解释',
};
const labels = {
  support: '支持',
  challenge: '质疑',
  example: '举例说明',
  condition: '设定条件',
  qualify: '限制范围',
  report: '引述',
  contrast: '转折',
  explain: '尝试解释',
  elaborate: '展开说明',
};
const conditional =
  /^(?:当.{2,25}(?:时|后|少|失)|只要|只有|唯有|如果|假如|若是|除非|一旦|先.{2,16}$)/u;
const cause = /^(?:因为|是因为|原因(?:在于|是)|由于|鉴于|既然|基于|毕竟|之所以)/u;
const therefore =
  /^(?:所以|因此|故而|于是|故[而此]?|由此|因而|这(?:就|也|正)?(?:意味着|说明|表明|证明)|从而|可见|据此|总之|一定能|一定会|就想|便开始|便[扔去把]|确实可以|往往也|也就是说|由此看来|往往意味着|意味着|那么|便会|才能|才会|就一定|就必然)/u;
const challenge =
  /^(?:却|可是|然而|但(?!凡)|反过来|不过|我却|反之|相反|与此相反|事实上却|我(?:并)?不(?:认同|同意|赞成)|我反对|问题在于)/u;
const isQuestion =
  /(?:[?？]|吗$|呢$|是否|难道|是不是|有没有|应不应该|能不能|会不会|该不该|究竟|为什么|^(?:如何|怎样)|为何|怎么办|谁来决定)/u;
function classify(s, check) {
  if (
    /^(?:据说|据.+记载|(?:有的?人|有些人|他们|另一些人|他|她)(?:却|则)?(?:说|主张|觉得|认为|相信)|[“「『"]|.{0,36}《.{1,24}》.{0,25}(?:写|说|表达|提出|指出|主张|认为))/u.test(
      s,
    )
  )
    return 'attribution';
  if (isQuestion.test(s)) return 'question';
  if (/^却/u.test(s)) return 'contrast';
  if (challenge.test(s)) return 'objection';
  if (/^(?:比如|譬如|例如|比方说|举例|拿.+来说)/u.test(s)) return 'example';
  if (/^(?:虽然|尽管|即使|就算|诚然|固然|哪怕)/u.test(s)) return 'concession';
  if (/^(?:但仅限|仅限|前提是|除非|未必|至少|需要注意|要留意|在.+条件下)/u.test(s))
    return 'qualification';
  if (conditional.test(s)) return 'condition';
  if (cause.test(s)) return 'premise';
  if (therefore.test(s)) return 'conclusion';
  if (check) return 'evidence';
  if (/(?:本质(?:上|就)?是|归根结底|无非|不过是|所谓|指的是|定义为|叫作|就是)/u.test(s))
    return 'definition';
  if (
    /(?:应该|应当|必须|值得|可以|意味|说明|重要|导致|往往|肯定|认为|一定|从来|总是|决定|都|只能|才能|就是|只有|不够|需要|不等于|是|能够|不可能|不必|有权|注定|必然|更好|都是|取决于|代表|根源|无法|能否|应该)/u.test(
      s,
    )
  )
    return 'claim';
  return 'description';
}

const assumptions = {
  necessary: '要推出“只有这样才行”，还得排除其他实现途径。有没有绕开这个条件的例子？',
  sufficient: '这个推论假定前面的条件单独就够了。哪些其他因素仍有可能阻止结果出现？',
  explanation: '这个迹象得能区分不同的原因。换一种解释，同样的现象还会出现吗？',
  generalization: '这组例子要能代表被讨论的群体。没有被观察到的人会改变结论吗？',
  definition: '这一特征被当成了共同本质。有没有符合日常用法却缺少它的例子？',
  cause: '这一步可能排除了其他共同原因。在其他条件不变的对照中，结果还一样吗？',
  value: '从描述到行动建议，还需要一条关于“什么值得优先保护”的原则。',
};
function review(pair, move, check) {
  if (check) return check.note;
  if (/(?:多巴胺|荷尔蒙|激素|生理)/u.test(pair) && /(?:爱|感情|关系|恋人|分手)/u.test(pair))
    return '这一步是否把生理反应当成了爱的全部标准？如果激情减弱，持续的关心与行动还有什么意义？';
  if (/(?:服从|听话|顺从|照做|照办)/u.test(pair) && /(?:认[可同]|同意|忠诚|支持|赞成)/u.test(pair))
    return '这里可能假定外在的服从足以证明内心的认同。若拒绝会受罚，同样的行为还说明什么？';
  if (
    /(?:应该|应当|有义务|必须)/u.test(pair) &&
    /(?:所以|因此|就应该|就应当|故而|可见)/u.test(pair)
  )
    return '从现状到“应当如此”还差一条价值原则。把这条原则同时用在立场相反的人身上，你还能接受吗？';
  if (
    !['necessary', 'sufficient'].includes(move?.id) &&
    /(?:所有|肯定|必然|一定|永远|从来)/u.test(pair) &&
    /(?:一次|前几|上次|几次|过去|以前|昨天|至今|见过)/u.test(pair)
  )
    return '这一步假定已观察的情况足以覆盖所有情况。换一个时间、对象或环境，结论还成立吗？';
  if (move) return assumptions[move.id];
  if (/(?:因此|所以|意味着|可见|这说明|因为)/u.test(pair))
    return '试着设想前提仍然为真而结论为假的情形。还缺什么条件才能排除这种可能？';
  if (/(?:如果|只要|只有|若是|一旦)/u.test(pair))
    return '这个条件是必不可少，还是已经足够？分别试着去掉它、只保留它，再检查结果。';
  return '';
}
export function mapArgument(passage) {
  const nodes = [],
    edges = [],
    checks = [];
  const sentences = new Map();
  let previous = null,
    enumerating = null,
    alternative = null;
  function connect(from, to, kind) {
    edges.push({ from: from.id, to: to.id, kind, label: labels[kind] });
  }
  for (const part of clauses(passage)) {
    const { text: s, paragraph, sentence } = part;
    if (previous?.paragraph !== paragraph) previous = null;
    let role = classify(s, evidenceCheck(s));
    const same = previous && previous.sentence === sentence;
    if (!same) {
      enumerating = null;
      alternative = null;
    }
    if (
      same &&
      /^1(?:是|[.、)）])/u.test(s) &&
      /角度|方面|原因|解释|理由|分析|可能/u.test(previous.text)
    )
      enumerating = previous;
    if (enumerating && /^[1-9](?![.0-9])/u.test(s)) role = 'alternative';
    const node = { ...part, id: nodes.length, role };
    if (!sentences.has(sentence)) sentences.set(sentence, []);
    sentences.get(sentence).push(node);
    nodes.push(node);
    if (previous) {
      if (role === 'alternative') {
        connect(node, enumerating, 'explain');
        alternative = node;
      } else if (alternative && same && !['objection', 'conclusion', 'question'].includes(role))
        connect(node, alternative, 'elaborate');
      else if (role === 'contrast') connect(node, previous, 'contrast');
      else if (same && /^之所以/u.test(previous.text) && role === 'premise') {
        previous.role = 'conclusion';
        connect(node, previous, 'support');
      } else if (
        role === 'conclusion' ||
        (same &&
          ['premise', 'condition'].includes(previous.role) &&
          !['objection', 'example', 'attribution', 'premise', 'question'].includes(role))
      ) {
        if (['claim', 'description', 'evidence'].includes(previous.role)) previous.role = 'premise';
        node.role = 'conclusion';
        connect(previous, node, previous.role === 'condition' ? 'condition' : 'support');
      } else if (role === 'premise' && !/^之所以/u.test(s) && (same || /^因为/u.test(s))) {
        if (!['question', 'attribution', 'objection'].includes(previous.role))
          previous.role = 'conclusion';
        connect(node, previous, 'support');
      } else if (role === 'objection' || (role === 'question' && challenge.test(s)))
        connect(node, previous, previous.role === 'concession' ? 'contrast' : 'challenge');
      else if (role === 'example') connect(node, previous, 'example');
      else if (role === 'qualification') connect(node, previous, 'qualify');
      else if (
        same &&
        previous.role === 'attribution' &&
        /[：:]/u.test(passage.slice(previous.end, node.start))
      )
        connect(previous, node, 'report');
      else if (same && previous.role === 'concession') connect(node, previous, 'contrast');
    }
    previous = node;
  }
  function inspect(start, end, refs) {
    const text = passage.slice(start, end);
    const caution = evidenceCheck(text);
    const move = reasoningFor(text);
    if (!caution && refs.some((n) => n.role === 'question')) return;
    if (!caution && refs.every((n) => n.role === 'attribution')) return;
    let note = review(text, move, caution);
    if (!caution && refs.length === 2 && (!move || ['sufficient', 'necessary'].includes(move.id))) {
      const pre = refs.find((r) => r.role === 'premise' || r.role === 'condition');
      const conclusion = refs.find((r) => r.role === 'conclusion');
      if (pre && conclusion && pre.text.length + conclusion.text.length < 110) {
        const a = pre.text.replace(/^(?:只要|只有|唯有|如果|因为|由于|既然|先|是因为|当)/u, '');
        const b = conclusion.text.replace(
          /^(?:所以|因此|那么|就|才|可见|从而|必然|一定|往往)+/u,
          '',
        );
        if (a.length > 1 && b.length > 1) {
          const probe =
            move?.id === 'necessary'
              ? '即便没有「' + a + '」，是否仍然「' + b + '」？'
              : '如果「' + a + '」成立，有没有可能「' + b + '」却不成立？';
          note = probe + (note || '这两步之间还需要怎样的依据？');
        }
      }
    }
    if (!note) return;
    const prior = checks.at(-1);
    if (
      prior &&
      prior.start <= start &&
      prior.end >= end &&
      (prior.note === note || prior.label === move?.label)
    )
      return;
    checks.push({
      start,
      end,
      ids: refs.map((r) => r.id),
      text,
      note,
      kind: caution ? 'evidence' : 'inference',
      label: caution?.label ?? move?.label ?? '隐含前提',
    });
  }
  for (const row of sentences.values()) {
    inspect(row[0].start, row.at(-1).end, row);
    if (row.length > 1 && !evidenceCheck(passage.slice(row[0].start, row.at(-1).end)))
      for (const n of row) if (reasoningFor(n.text)) inspect(n.start, n.end, [n]);
  }
  for (const e of edges) {
    const [a, b] = [nodes[e.from], nodes[e.to]].sort((x, y) => x.start - y.start);
    if (e.kind === 'support' && a.sentence !== b.sentence) inspect(a.start, b.end, [a, b]);
  }
  for (const n of nodes) n.label = names[n.role];
  return { nodes, edges, checks: checks.sort((a, b) => a.start - b.start || b.end - a.end) };
}
