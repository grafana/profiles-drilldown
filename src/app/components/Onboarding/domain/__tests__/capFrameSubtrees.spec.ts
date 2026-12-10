import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

import { capFrameSubtrees } from '../capFrameSubtrees';

function subtreeTotal(profile: FlamebearerProfile, nameIndex: number): number {
  let sum = 0;
  for (const level of profile.flamebearer.levels) {
    for (let i = 0; i < level.length; i += 4) {
      if (level[i + 3] === nameIndex) {
        sum += level[i + 1];
      }
    }
  }
  return sum;
}

describe('capFrameSubtrees()', () => {
  // root -> [overhead(self 0 -> leaf 9000), app(self 0 -> leaf 1000)] => overhead is 90% of total
  const names = ['total', 'overhead', 'overheadLeaf', 'app', 'appLeaf'];
  const levels: number[][] = [
    [0, 10000, 0, 0],
    [0, 9000, 0, 1, 0, 1000, 0, 3],
    [0, 9000, 9000, 2, 0, 1000, 1000, 4],
  ];
  const profile: FlamebearerProfile = {
    version: 1,
    flamebearer: { numTicks: 10000, maxSelf: 9000, names, levels },
    metadata: { format: 'single', units: 'bytes', sampleRate: 100, spyName: 'gospy' },
  };

  it('scales the capped subtree down to the target fraction of total', () => {
    const result = capFrameSubtrees(profile, new Set(['overhead']), 0.1);

    const total = result.flamebearer.numTicks;
    const overheadTotal = subtreeTotal(result, 1); // overhead frame index

    expect(overheadTotal / total).toBeCloseTo(0.1, 2);
    // app subtree is untouched
    expect(subtreeTotal(result, 3)).toBe(1000);
  });

  it('leaves the profile unchanged when already within the limit', () => {
    const result = capFrameSubtrees(profile, new Set(['app']), 0.1);
    expect(result.flamebearer.levels).toEqual(levels);
  });

  it('is a no-op for an empty frame set', () => {
    expect(capFrameSubtrees(profile, new Set(), 0.1)).toBe(profile);
  });
});
