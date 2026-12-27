// A view may participate on only one side of the debate. Prefer the first
// position that uses the view, keeping the question's published order.
export function comparison(topic, view) {
  const side = topic.positions.findIndex(
    (p) => p.support.some((e) => e.view === view) || p.oppose.some((e) => e.view === view),
  );
  if (side < 0) return null;
  const position = topic.positions[side];
  const support = position.support.find((e) => e.view === view);
  const own = support ?? position.oppose.find((e) => e.view === view);
  const responses = support ? position.oppose : position.support;
  return {
    href: '#/topic/' + topic.id + '/' + side + '/' + view,
    position,
    own,
    role: own.part === '适用范围' ? '补充与限定' : (support ? '支持' : '质疑') + own.part,
    response:
      responses.find((e) => e.view !== view && e.part !== '适用范围') ??
      responses.find((e) => e.view !== view),
  };
}
