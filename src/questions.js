// Pairs illuminate different assumptions. Co-occurrence does not prove inconsistency.
const comparisons = [
  ['embodiment', 'sacrifice', '如果生理机制可以解释心动，冒险救人的理由也能由同一机制解释吗？'],
  ['evolution', 'sacrifice', '一种行为对繁衍的影响，能说明救人者在当下想保护谁吗？'],
  ['possession', 'boundaries', '对伴侣的珍视在什么情况下会变成对他人选择的控制？'],
  ['partnership', 'knowing-love', '衡量伴侣条件时，怎样区分自己的需要和对方真实的愿望？'],
  ['knowing-love', 'self-happiness', '自知即使是爱人的必要条件，也足以保证幸福吗？'],
  ['interpretation', 'sincerity', '同一句话可以有不同理解。哪些后续行动能帮助你判断承诺的分量？'],
  ['traits', 'analogy', '从一次表现推断稳定品格，与把一种偏好推到另一种对象上，分别需要多少证据？'],
  ['lasting-love', 'embodiment', '把心动的强度当作爱的尺度，会忽略哪些在激情退去后持续的行为？'],
  ['satisfaction', 'desire', '得到了仍不满足，可能是因为目标来自他人的期待吗？'],
  ['satisfaction', 'happiness', '愿望达成的快乐很短，能否据此判断这一生过得不好？'],
  ['authority', 'recognition', '受压力而服从的人，是否既不真心赞成又仍须为行动负责？'],
  ['freedom', 'will', '意愿有其原因，与人仍能选择回应方式，是否一定矛盾？'],
  ['ethics', 'honesty', '如果说谎短期能保护一个人，评估后果时还要计入长期的信任损失吗？'],
  ['effort', 'luck', '如果机遇不可控，评价一个人的努力与成就时应当区分什么？'],
  ['care', 'altruism', '照顾亲近的人让自己感到满足，是否就排除了关心对方本身的可能？'],
];
export function comparisonsFor(ids) {
  const topics = new Set(ids);
  return comparisons.filter(([a, b]) => topics.has(a) && topics.has(b));
}
