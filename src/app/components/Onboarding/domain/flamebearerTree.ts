import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

export type FlameNode = {
  x: number;
  total: number;
  self: number;
  nameIndex: number;
  children: FlameNode[];
};

const ITEM_OFFSET = 4; // single (non-diff) flamebearer: [offset, total, self, nameIndex]

function decodeLevels(levels: number[][]): FlameNode[][] {
  const nodesByLevel: FlameNode[][] = [];

  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    const nodes: FlameNode[] = [];
    let cursor = 0;

    for (let j = 0; j < level.length; j += ITEM_OFFSET) {
      const x = cursor + level[j];
      const total = level[j + 1];
      nodes.push({ x, total, self: level[j + 2], nameIndex: level[j + 3], children: [] });
      cursor = x + total;
    }

    nodesByLevel.push(nodes);
  }

  return nodesByLevel;
}

function linkParents(nodesByLevel: FlameNode[][]): void {
  for (let i = 1; i < nodesByLevel.length; i++) {
    const parents = nodesByLevel[i - 1];
    let p = 0;

    for (const child of nodesByLevel[i]) {
      while (p < parents.length && parents[p].x + parents[p].total <= child.x) {
        p++;
      }
      parents[p]?.children.push(child);
    }
  }
}

function recomputeTotals(nodesByLevel: FlameNode[][]): void {
  for (let i = nodesByLevel.length - 1; i >= 0; i--) {
    for (const node of nodesByLevel[i]) {
      node.total = node.self + node.children.reduce((sum, child) => sum + child.total, 0);
    }
  }
}

function relayout(nodesByLevel: FlameNode[][]): void {
  let rootCursor = 0;

  const placeChildren = (node: FlameNode) => {
    let cursor = node.x;
    for (const child of node.children) {
      child.x = cursor;
      cursor += child.total;
      placeChildren(child);
    }
  };

  for (const root of nodesByLevel[0] ?? []) {
    root.x = rootCursor;
    rootCursor += root.total;
    placeChildren(root);
  }
}

function encodeLevels(nodesByLevel: FlameNode[][]): { levels: number[][]; maxSelf: number } {
  let maxSelf = 0;

  const levels = nodesByLevel.map((nodes) => {
    const sorted = [...nodes].sort((a, b) => a.x - b.x);
    const encoded: number[] = [];
    let cursor = 0;

    for (const node of sorted) {
      encoded.push(node.x - cursor, node.total, node.self, node.nameIndex);
      cursor = node.x + node.total;
      maxSelf = Math.max(maxSelf, node.self);
    }

    return encoded;
  });

  return { levels, maxSelf };
}

export function forEachNode(nodesByLevel: FlameNode[][], fn: (node: FlameNode) => void): void {
  for (const level of nodesByLevel) {
    for (const node of level) {
      fn(node);
    }
  }
}

/**
 * Decodes a flamebearer into a tree, runs the given mutation over its nodes (adjusting `self`
 * and/or the tree shape), then recomputes totals, offsets, numTicks and maxSelf so the result is a
 * valid flamebearer. When the transform runs, each node's `total` still holds the original decoded
 * value, so transforms can reason about subtree sizes before recomputation.
 */
export function transformFlamebearer(
  profile: FlamebearerProfile,
  transform: (nodesByLevel: FlameNode[][], names: string[]) => void
): FlamebearerProfile {
  const { levels, names } = profile.flamebearer;

  if (!levels.length) {
    return profile;
  }

  const nodesByLevel = decodeLevels(levels);
  linkParents(nodesByLevel);
  transform(nodesByLevel, names);
  recomputeTotals(nodesByLevel);
  relayout(nodesByLevel);

  const { levels: nextLevels, maxSelf } = encodeLevels(nodesByLevel);
  const numTicks = (nodesByLevel[0] ?? []).reduce((sum, root) => sum + root.total, 0);

  return {
    ...profile,
    flamebearer: {
      ...profile.flamebearer,
      names,
      levels: nextLevels,
      numTicks,
      maxSelf,
    },
  };
}
