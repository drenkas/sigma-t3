export const NODE_W = 232;
export const NODE_H = 58;
const PAD = 12;
const INDENT = 28;
const GAP = 10;
const LANE = 14;

type LayoutLink = {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly tree: boolean;
};

/**
 * An indented tree that stays readable in a narrow pane: tree links run down a trunk on the
 * left, and every other link (context transfers) takes its own lane right of the cards.
 */
export function layoutAgentGraph<Link extends LayoutLink>(
  nodeIds: ReadonlyArray<string>,
  links: ReadonlyArray<Link>,
) {
  const ids = new Set(nodeIds);
  const parent = new Map<string, string>();
  for (const link of links)
    if (
      link.tree &&
      ids.has(link.source) &&
      ids.has(link.target) &&
      link.source !== link.target &&
      !parent.has(link.target)
    )
      parent.set(link.target, link.source);
  const children = new Map<string, Array<string>>();
  for (const id of nodeIds) {
    const parentId = parent.get(id);
    if (parentId !== undefined) children.set(parentId, [...(children.get(parentId) ?? []), id]);
  }
  const order: Array<{ id: string; depth: number }> = [];
  const seen = new Set<string>();
  const visit = (id: string, depth: number) => {
    if (seen.has(id)) return;
    seen.add(id);
    order.push({ id, depth });
    for (const child of children.get(id) ?? []) visit(child, depth + 1);
  };
  for (const id of nodeIds) if (!parent.has(id)) visit(id, 0);
  // Nodes only reachable through a cycle still get a row.
  for (const id of nodeIds) visit(id, 0);

  const positions = new Map(
    order.map((item, index) => [
      item.id,
      { x: PAD + item.depth * INDENT, y: PAD + index * (NODE_H + GAP) },
    ]),
  );
  const right = PAD + Math.max(0, ...order.map((item) => item.depth)) * INDENT + NODE_W;
  const paths: Array<{ link: Link; tree: boolean; d: string }> = [];
  let lanes = 0;
  for (const link of links) {
    const a = positions.get(link.source);
    const b = positions.get(link.target);
    if (!a || !b || link.source === link.target) continue;
    if (link.tree && parent.get(link.target) === link.source) {
      const x = a.x + 14;
      const y = b.y + NODE_H / 2;
      paths.push({
        link,
        tree: true,
        d: `M${x} ${a.y + NODE_H} V${y - 8} Q${x} ${y} ${x + 8} ${y} H${b.x}`,
      });
      continue;
    }
    const lane = right + PAD + lanes++ * LANE;
    const sy = a.y + NODE_H / 2 + 6;
    const ty = b.y + NODE_H / 2 - 6;
    const r = Math.min(10, Math.abs(sy - ty) / 2);
    const dir = ty < sy ? -1 : 1;
    paths.push({
      link,
      tree: false,
      d: `M${a.x + NODE_W} ${sy} H${lane - r} Q${lane} ${sy} ${lane} ${sy + dir * r} V${ty - dir * r} Q${lane} ${ty} ${lane - r} ${ty} H${b.x + NODE_W + 3}`,
    });
  }
  return {
    order,
    positions,
    paths,
    width: right + PAD + lanes * LANE + 8,
    height: PAD * 2 + order.length * (NODE_H + GAP) - GAP,
  };
}
