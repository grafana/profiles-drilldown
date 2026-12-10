import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

import { jitterFlamebearerProfile } from '../jitterFlamebearerProfile';

function makeProfile(levels: number[][]): FlamebearerProfile {
  return {
    version: 1,
    flamebearer: { numTicks: 0, maxSelf: 0, names: ['total', 'a', 'b', 'c'], levels },
    metadata: { format: 'single', units: 'samples', sampleRate: 100, spyName: 'gospy' },
  };
}

// root(100) -> a(60: self 20, child c 40), b(40 self)
const levels: number[][] = [
  [0, 100, 0, 0],
  [0, 60, 20, 1, 0, 40, 40, 2],
  [0, 40, 40, 3],
];

function assertTreeInvariants(profile: FlamebearerProfile) {
  const { levels: ls, numTicks, maxSelf } = profile.flamebearer;

  let computedMaxSelf = 0;
  for (const level of ls) {
    for (let i = 0; i < level.length; i += 4) {
      expect(level[i]).toBeGreaterThanOrEqual(0); // offset
      expect(level[i + 1]).toBeGreaterThanOrEqual(level[i + 2]); // total >= self
      computedMaxSelf = Math.max(computedMaxSelf, level[i + 2]);
    }
  }

  expect(maxSelf).toBe(computedMaxSelf);

  const rootTotal = ls[0].reduce((sum, _, i) => (i % 4 === 1 ? sum + ls[0][i] : sum), 0);
  expect(numTicks).toBe(rootTotal);
}

describe('jitterFlamebearerProfile()', () => {
  it('scales self values and keeps the tree valid', () => {
    const result = jitterFlamebearerProfile(makeProfile(levels), { scale: 2, jitter: 0, random: () => 0.5 });

    // jitter 0 => pure scaling: every self doubled
    expect(result.flamebearer.levels[1][2]).toBe(40); // a.self 20 -> 40
    expect(result.flamebearer.levels[2][2]).toBe(80); // c.self 40 -> 80
    expect(result.flamebearer.numTicks).toBe(200);
    assertTreeInvariants(result);
  });

  it('perturbs self values within the jitter bound and recomputes totals', () => {
    const random = () => 1; // pushes to +jitter bound
    const result = jitterFlamebearerProfile(makeProfile(levels), { scale: 1, jitter: 0.2, random });

    // +20%: a.self 20 -> 24, c.self 40 -> 48, b.self 40 -> 48
    expect(result.flamebearer.levels[1][2]).toBe(24);
    expect(result.flamebearer.levels[2][2]).toBe(48);
    // a.total = a.self(24) + c.total(48) = 72
    expect(result.flamebearer.levels[1][1]).toBe(72);
    assertTreeInvariants(result);
  });

  it('biases work-frame leaves by size while leaving non-work leaves at the base scale', () => {
    // root -> work(self 0) -> [bigLeaf(self 80), smallLeaf(self 20)], other(self 100 leaf, non-work)
    const names = ['total', 'work', 'bigLeaf', 'smallLeaf', 'other'];
    const biasedLevels: number[][] = [
      [0, 200, 0, 0],
      [0, 100, 0, 1, 0, 100, 100, 4],
      [0, 80, 80, 2, 0, 20, 20, 3],
    ];
    const profile: FlamebearerProfile = {
      version: 1,
      flamebearer: { numTicks: 0, maxSelf: 0, names, levels: biasedLevels },
      metadata: { format: 'single', units: 'samples', sampleRate: 100, spyName: 'gospy' },
    };

    const result = jitterFlamebearerProfile(profile, {
      scale: 1,
      jitter: 0,
      workFrames: new Set(['work']),
      workBias: 1,
      random: () => 0.5, // => distributed factor 1, jitter factor 1
    });

    const level2 = result.flamebearer.levels[2];
    // bigLeaf: maxWorkLeafSelf=80 => sizeWeight 1 => boost 2 => 80*2 = 160
    expect(level2[2]).toBe(160);
    // smallLeaf: sizeWeight 20/80=0.25 => boost 1.25 => 20*1.25 = 25
    expect(level2[6]).toBe(25);
    // non-work leaf unchanged at base scale
    expect(result.flamebearer.levels[1][6]).toBe(100);
    assertTreeInvariants(result);
  });

  it('returns the profile untouched when there are no levels', () => {
    const empty = makeProfile([]);
    expect(jitterFlamebearerProfile(empty, { scale: 2, jitter: 0.5 })).toBe(empty);
  });
});
