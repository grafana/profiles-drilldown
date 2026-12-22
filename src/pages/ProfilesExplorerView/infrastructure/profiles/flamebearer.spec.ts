import { create } from '@bufbuild/protobuf';
import { FlameGraphDiffSchema, FlameGraphSchema } from '@shared/pyroscope-api/querier/v1/querier_pb';
import { SeriesSchema } from '@shared/pyroscope-api/types/v1/types_pb';

import { timelineStep, toFlamebearer, toTimeline } from './flamebearer';

describe('toFlamebearer', () => {
  it('converts single profile counters and CPU metadata', () => {
    const graph = create(FlameGraphSchema, {
      names: ['total'],
      levels: [{ values: [0, 8, 3, 0].map(BigInt) }],
      total: BigInt(8),
      maxSelf: BigInt(3),
    });
    expect(toFlamebearer(graph, 'process_cpu:cpu:nanoseconds:cpu:nanoseconds')).toEqual({
      version: 1,
      flamebearer: { names: ['total'], levels: [[0, 8, 3, 0]], numTicks: 8, maxSelf: 3 },
      metadata: { format: 'single', spyName: '', name: 'cpu', sampleRate: 1e9, units: 'samples' },
    });
  });

  it('converts a diff graph without adding top-level tick totals', () => {
    const graph = create(FlameGraphDiffSchema, { total: BigInt(8), leftTicks: BigInt(3), rightTicks: BigInt(5) });
    expect(toFlamebearer(graph, 'memory:alloc_objects:count:space:bytes', 'double')).toEqual({
      version: 1,
      flamebearer: { names: [], levels: [], numTicks: 8, maxSelf: 0 },
      metadata: { format: 'double', spyName: '', name: 'alloc_objects', sampleRate: 100, units: 'objects' },
    });
  });

  it('returns an empty flame graph and falls back to the profile sample unit', () => {
    expect(toFlamebearer(undefined, 'memory:inuse_space:bytes:space:bytes')).toMatchObject({
      flamebearer: { names: [], levels: [], numTicks: 0, maxSelf: 0 },
      metadata: { units: 'bytes' },
    });
  });
});

describe('timelineStep', () => {
  it.each([
    [0, 15],
    [26_249_999, 15],
    [26_250_000, 15],
    [26_250_001, 20],
    [37_500_000, 20],
    [37_500_001, 30],
  ])('uses the legacy step for a %s ms range', (duration, step) => {
    expect(timelineStep(BigInt(30_000), BigInt(30_000 + duration))).toBe(step);
  });
});

describe('toTimeline', () => {
  it('aligns to bucket boundaries, fills gaps, and excludes the end bucket', () => {
    const series = create(SeriesSchema, {
      points: [
        { timestamp: BigInt(15_000), value: 99 },
        { timestamp: BigInt(45_000), value: 8.9 },
        { timestamp: BigInt(75_000), value: 4 },
        { timestamp: BigInt(90_000), value: 99 },
      ],
    });
    expect(toTimeline([series], BigInt(33_000), BigInt(93_000), 15)).toEqual({
      startTime: 30,
      durationDelta: 15,
      samples: [0, 8, 0, 4],
      watermarks: null,
    });
  });

  it('returns zero-filled buckets without a series', () => {
    expect(toTimeline([], BigInt(30_000), BigInt(75_000), 15).samples).toEqual([0, 0, 0]);
  });

  it('returns no samples when both endpoints fall in the same bucket', () => {
    expect(toTimeline([], BigInt(30_000), BigInt(44_000), 15).samples).toEqual([]);
  });
});
