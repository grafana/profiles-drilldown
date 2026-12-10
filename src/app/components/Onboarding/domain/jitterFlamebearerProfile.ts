import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

import { FlameNode, forEachNode, transformFlamebearer } from './flamebearerTree';

type JitterOptions = {
  // Multiplier applied to every self value, derived from the selected time range, workload count
  // and the profile's original capture window. A value of 1 keeps the original magnitudes.
  scale: number;
  // Maximum relative perturbation applied per node, e.g. 0.2 jitters each self value by ±20%.
  jitter: number;
  // Frame names whose subtree leaves represent application "work" and should be biased when scaling.
  workFrames?: Set<string>;
  // Strength of the extra growth applied to work leaves (0 disables the bias).
  workBias?: number;
  // Injectable randomness, defaults to Math.random. Must return a value in [0, 1).
  random?: () => number;
};

// Bounded, bell-shaped factor centered on 1 (range [0.5, 1.5]) from averaging 3 uniforms, so leaf
// boosts vary smoothly and no single frame overtakes the others.
function distributedFactor(random: () => number): number {
  return 0.5 + (random() + random() + random()) / 3;
}

function markWorkNodes(nodesByLevel: FlameNode[][], names: string[], workFrames: Set<string>): WeakSet<FlameNode> {
  const workNodes = new WeakSet<FlameNode>();

  const visit = (node: FlameNode, parentIsWork: boolean) => {
    const isWork = parentIsWork || workFrames.has(names[node.nameIndex]);
    if (isWork) {
      workNodes.add(node);
    }
    for (const child of node.children) {
      visit(child, isWork);
    }
  };

  for (const root of nodesByLevel[0] ?? []) {
    visit(root, false);
  }

  return workNodes;
}

type ScaleParams = {
  scale: number;
  jitter: number;
  workBias: number;
  maxWorkLeafSelf: number;
  workNodes: WeakSet<FlameNode>;
  random: () => number;
};

function nextSelf(node: FlameNode, { scale, jitter, workBias, maxWorkLeafSelf, workNodes, random }: ScaleParams): number {
  const isWorkLeaf = workNodes.has(node) && node.children.length === 0;

  if (isWorkLeaf && workBias > 0 && maxWorkLeafSelf > 0) {
    // Larger leaves grow more (size weight), with a bounded distributed factor for variety.
    const sizeWeight = node.self / maxWorkLeafSelf;
    const boost = 1 + workBias * sizeWeight * distributedFactor(random);
    return Math.max(0, Math.round(node.self * scale * boost));
  }

  return Math.max(0, Math.round(node.self * scale * (1 + (random() * 2 - 1) * jitter)));
}

/**
 * Scales and jitters a flamebearer profile. Base scaling is applied uniformly to every node's self;
 * leaves under a "work" frame receive an additional size-weighted, distributed boost, so growth
 * concentrates on the leaves of working frames (not interior self) and biases the frames that are
 * already larger.
 */
export function jitterFlamebearerProfile(profile: FlamebearerProfile, options: JitterOptions): FlamebearerProfile {
  const { scale, jitter, workFrames = new Set<string>(), workBias = 0, random = Math.random } = options;

  return transformFlamebearer(profile, (nodesByLevel, names) => {
    const workNodes = markWorkNodes(nodesByLevel, names, workFrames);

    let maxWorkLeafSelf = 0;
    forEachNode(nodesByLevel, (node) => {
      if (workNodes.has(node) && node.children.length === 0) {
        maxWorkLeafSelf = Math.max(maxWorkLeafSelf, node.self);
      }
    });

    const params: ScaleParams = { scale, jitter, workBias, maxWorkLeafSelf, workNodes, random };
    forEachNode(nodesByLevel, (node) => {
      node.self = nextSelf(node, params);
    });
  });
}
