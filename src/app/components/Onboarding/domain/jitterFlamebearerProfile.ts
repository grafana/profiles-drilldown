import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

type JitterOptions = {
  // Multiplier applied to every self value, derived from the selected time range vs. the
  // profile's original capture window. A value of 1 keeps the original magnitudes.
  scale: number;
  // Maximum relative perturbation applied per node, e.g. 0.2 jitters each self value by ±20%.
  jitter: number;
  // Injectable randomness, defaults to Math.random. Must return a value in [0, 1).
  random?: () => number;
};

type TreeNode = {
  x: number;
  total: number;
  self: number;
  nameIndex: number;
  children: TreeNode[];
};

const ITEM_OFFSET = 4; // single (non-diff) flamebearer: [offset, total, self, nameIndex]

function decodeLevels(levels: number[][]): TreeNode[][] {
  const nodesByLevel: TreeNode[][] = [];

  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    const nodes: TreeNode[] = [];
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

function linkParents(nodesByLevel: TreeNode[][]): void {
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

function jitterSelf(nodesByLevel: TreeNode[][], { scale, jitter, random }: Required<JitterOptions>): void {
  for (const level of nodesByLevel) {
    for (const node of level) {
      const factor = scale * (1 + (random() * 2 - 1) * jitter);
      node.self = Math.max(0, Math.round(node.self * factor));
    }
  }
}

function recomputeTotals(nodesByLevel: TreeNode[][]): void {
  for (let i = nodesByLevel.length - 1; i >= 0; i--) {
    for (const node of nodesByLevel[i]) {
      node.total = node.self + node.children.reduce((sum, child) => sum + child.total, 0);
    }
  }
}

function relayout(nodesByLevel: TreeNode[][]): void {
  let rootCursor = 0;

  const placeChildren = (node: TreeNode) => {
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

function encodeLevels(nodesByLevel: TreeNode[][]): { levels: number[][]; maxSelf: number } {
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

/**
 * Scales and jitters a flamebearer profile while preserving the tree invariants the flame graph
 * renderer relies on. Each node's self value is scaled (to mimic a longer or shorter capture
 * window) and perturbed, then totals, offsets and numTicks are recomputed from the rebuilt tree.
 */
export function jitterFlamebearerProfile(profile: FlamebearerProfile, options: JitterOptions): FlamebearerProfile {
  const { scale, jitter, random = Math.random } = options;
  const { levels, names } = profile.flamebearer;

  if (!levels.length) {
    return profile;
  }

  const nodesByLevel = decodeLevels(levels);
  linkParents(nodesByLevel);
  jitterSelf(nodesByLevel, { scale, jitter, random });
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
