// These patterns describe the logical move in the input, independently of
// the topic index. References concern the method, not the user's conclusion.
const moves = [
  {
    id: 'necessary',
    label: '必要条件',
    marker:
      /(?:只有|唯有|必须先|先(?=[^，,。]{2,30}[，,]?\s*才))[^。！？；]{2,50}?才(?:能|会|有|可|算|得|是|懂|真正)|.{3,30}[，,]\s*才能.{2,}/u,
    question: '少了这个条件，结果就一定不会出现吗？',
    test: '找一个还没满足前一条件，后一件事却已经发生的例子。这样的例子能检验“必须先做到”是否说得太满。',
    views: ['aristotle-v1', 'popper-v1'],
  },
  {
    id: 'sufficient',
    label: '充分条件',
    marker:
      /只要.{2,55}?就(?:能|会|可以|有|是|足以|一定)|(?:[，,]\s*|就)(?:必然会|肯定能|一定能|一定会)|就足以(?:说明|证明|保证)|必然带来/u,
    question: '做到了这一点，就足以保证结果吗？',
    test: '设想前面的条件已经满足，却还有其他因素阻止结果出现。把“有帮助”改成“一定能”，需要额外的根据。',
    views: ['aristotle-v1', 'popper-v1'],
  },
  {
    id: 'generalization',
    label: '由个别推到一般',
    marker:
      /(?:的人|这类人|这种人|这类事|者)[，,\s]*(?:通常|往往|大多|总是|一定|必然|全都|一般都|都会|都不)|(?:凡是|每一个|所有|任何)[^。；]{2,36}(?:都必然|都应该|都不会|都能|都是|都应当|都在|无一例外)/u,
    question: '观察到的例子能代表多大范围？',
    test: '分别找符合和不符合这一判断的例子。若说“往往如此”，还需要一个可比较的样本，不能只统计印象深刻的几次。',
    views: ['induction', 'peirce-v4'],
  },
  {
    id: 'explanation',
    label: '从迹象推断',
    marker:
      /(?:往往|通常|这就|这也|必然)?意味着|由此可见|这(?:就|也)?(?:说明|表明|足以证明|证明了)|据此(?:判断|推断)|可见他|可见她|由此推断/u,
    question: '同一个迹象，还有哪些解释？',
    test: '列出至少一种也能解释眼前现象的原因，再问怎样观察才能区分这两种解释。提出一个合理猜想是检验的起点。',
    views: ['peirce-v3', 'mill-b1-reading'],
  },
  {
    id: 'cause',
    label: '因果推断',
    marker:
      /(?:导致|造成|引起|使得|决定了|根源在于|原因在于|必然引发|之所以|更容易受到).{2,45}|(?:受到|容易受).{1,28}影响|(?:因此|所以|因而)(?:通常|必然|一定|总是|大多|人们|我们应该|就能|就会|可以推断)|(?:能|会|可以|有助于)(?:避免|预防|减少|降低|促进|提高|改善)/u,
    question: '两件事一起出现，就能说明前者是原因吗？',
    test: '可以找两个其他条件相近、只有所说因素不同的情形作比较。还要考虑是否有第三个因素同时改变了两件事。',
    views: ['mill-b1-reading', 'hume-v2'],
  },
  {
    id: 'definition',
    label: '界定本质',
    marker:
      /本质上(?:就|也|只|无非)?是|本质(?:就是|在于)|归根结底(?:就|只)?是|说到底(?:只|就)?是|无非就是|不过是一个/u,
    question: '这个解释适用于所有重要的情形吗？',
    test: '先看这一定义最能解释的例子，再找一个仍被人们用同一个词描述、却缺少所说特征的例子。',
    views: ['family', 'wittgenstein-v3'],
  },
  {
    id: 'value',
    label: '价值判断',
    marker:
      /(?:不应该|应当|理应|有义务|不应当|必须尊重|最重要的是|比.{1,12}更重要|才算正当|值得所有人|不可或缺|至关重要|很重要)/u,
    question: '这项要求保护了什么，又让谁承担了代价？',
    test: '试着说出从事实到“应当如此”所依赖的价值，再考虑受到影响的人能否用同一理由提出异议。',
    views: ['hume-v4', 'habermas-v3'],
  },
];

export function reasoningFor(text) {
  const move = moves.find((m) => m.marker.test(text));
  if (!move) return null;
  const clues =
    text.match(
      /只有|唯有|才能|只要|就会|就能|一定能|一定会|意味着|往往|通常|大多数|本质上|归根结底|应当|应该|很重要|导致|因此|所以|受到|影响|避免|减少|说明|表明|引起|造成/gu,
    ) ?? [];
  return { ...move, clues: [...new Set(clues)] };
}

const measurement =
  /(?:\d+(?:\.\d+)?\s*(?:%|％|成|倍|年|个月|周|天|小时|分钟|毫克)|百分之[一二三四五六七八九十百\d]+)/u;
const statistic =
  /平均|持续|含量|浓度|研究|调查|统计|实验|比例|概率|寿命|数据|高峰|周期|占比|显示|表明|%|％|百分之/u;

// Keep assertions that need evidence apart from philosophical readings.
// This flags an evidential gap, without asserting a scientific verdict.
export function evidenceCheck(text) {
  if (/平均|均值/u.test(text) && /大多|多数|绝大部分|绝大多数|过半|大部分|普遍|几乎都/u.test(text)) {
    const separate = /多巴胺|激素|荷尔蒙|分泌/u.test(text) && /恋爱|爱情|关系|婚姻|分手/u.test(text);
    return {
      label: '平均数与多数',
      note:
        '平均值不能说明多数个体集中在哪个时间点，还要看分布和样本。' +
        (separate
          ? '生理指标的变化和一段关系是否结束是两件事，需要分别测量。'
          : '请同时核对前后两项结论衡量的是否为同一件事。'),
    };
  }
  if (
    /(?:男女|女性|男性|男生|女生|男人|女人|年轻人|老年人|成年[人男女]|青少年|儿童|老人|小孩|某类人|这一群体)/u.test(
      text,
    ) &&
    /更容易|更可能|更易|更难|更倾向|天生就|天生比|普遍更|通常比|较差|较弱|更擅长|不擅长|更聪明|更理性|更感性|容易受到/u.test(
      text,
    )
  ) {
    return {
      label: '群体差异',
      note:
        '需要说明与谁比较、比较哪种行为，以及样本和其他影响因素。' +
        (/生理|激素|排卵|荷尔蒙|月经|内分泌/u.test(text)
          ? '身体状态可能参与判断，不能据此断定某个性别更易受影响，也不能由生理周期推断个人的决定。'
          : '群体的平均差异不能直接预测具体个人的选择。'),
    };
  }
  if (measurement.test(text) && statistic.test(text)) {
    return {
      label: '数字与时长',
      note: '请核对原始研究、样本和测量方式。哲学论证无法验证具体的数字或时长。',
    };
  }
  return null;
}
