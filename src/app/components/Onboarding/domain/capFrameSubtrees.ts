import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

import { FlameNode, forEachNode, transformFlamebearer } from './flamebearerTree';

type CapAccumulator = {
  cappedNodes: WeakSet<FlameNode>;
  cappedTotal: number;
};

// Marks the subtrees rooted at the named frames and sums the total of each topmost match, so nested
// occurrences are not double-counted.
function collectCappedSubtrees(nodesByLevel: FlameNode[][], names: string[], frameNames: Set<string>): CapAccumulator {
  const cappedNodes = new WeakSet<FlameNode>();
  let cappedTotal = 0;

  const visit = (node: FlameNode, parentCapped: boolean) => {
    const isCapRoot = !parentCapped && frameNames.has(names[node.nameIndex]);
    if (isCapRoot) {
      cappedTotal += node.total;
    }

    const capped = parentCapped || isCapRoot;
    if (capped) {
      cappedNodes.add(node);
    }

    for (const child of node.children) {
      visit(child, capped);
    }
  };

  for (const root of nodesByLevel[0] ?? []) {
    visit(root, false);
  }

  return { cappedNodes, cappedTotal };
}

/**
 * Scales down the subtrees rooted at the given frame names so their combined total is at most
 * `maxFraction` of the profile total. Used to tame frames that dominate a profile as an artifact
 * (e.g. the profiler's own overhead on a low-usage application). The relative shape within each
 * capped subtree is preserved — only its overall magnitude shrinks.
 */
export function capFrameSubtrees(
  profile: FlamebearerProfile,
  frameNames: Set<string>,
  maxFraction: number
): FlamebearerProfile {
  if (!frameNames.size || maxFraction <= 0 || maxFraction >= 1) {
    return profile;
  }

  return transformFlamebearer(profile, (nodesByLevel, names) => {
    const total = (nodesByLevel[0] ?? []).reduce((sum, root) => sum + root.total, 0);
    const { cappedNodes, cappedTotal } = collectCappedSubtrees(nodesByLevel, names, frameNames);

    if (cappedTotal <= maxFraction * total) {
      return;
    }

    // Solve f·T_p / (T − T_p + f·T_p) = maxFraction for the subtree scale factor f.
    const factor = (maxFraction * (total - cappedTotal)) / ((1 - maxFraction) * cappedTotal);

    forEachNode(nodesByLevel, (node) => {
      if (cappedNodes.has(node)) {
        node.self = Math.max(0, Math.round(node.self * factor));
      }
    });
  });
}
