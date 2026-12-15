import type { FlameGraph, FlameGraphDiff } from '@shared/pyroscope-api/querier/v1/querier_pb';
import type { Series } from '@shared/pyroscope-api/types/v1/types_pb';
import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

// Adapt RPC graphs using the legacy Pyroscope Flamebearer exporters as the reference:
// https://github.com/grafana/pyroscope/blob/3fca37a80161bde8539121183d8439f2a8e06ac4/pkg/model/flamegraph.go#L124-L162
export function toFlamebearer(
  graph: FlameGraph | FlameGraphDiff | undefined,
  profileTypeID: string,
  format: 'single' | 'double' = 'single'
) {
  const [, name, sampleUnit] = profileTypeID.split(':');
  const units = (
    name === 'cpu'
      ? 'samples'
      : ['inuse_objects', 'alloc_objects', 'goroutine', 'samples'].includes(name)
      ? 'objects'
      : sampleUnit
  ) as FlamebearerProfile['metadata']['units'];
  return {
    version: 1,
    flamebearer: {
      names: graph?.names ?? [],
      levels: graph?.levels.map(({ values }) => values.map(Number)) ?? [],
      numTicks: Number(graph?.total ?? 0),
      maxSelf: Number(graph?.maxSelf ?? 0),
    },
    metadata: { format, spyName: '', name, sampleRate: name === 'cpu' ? 1e9 : 100, units },
  } satisfies FlamebearerProfile;
}

// Match the legacy render handler's timeline resolution and interval rounding:
// https://github.com/grafana/pyroscope/blob/3fca37a80161bde8539121183d8439f2a8e06ac4/pkg/querier/timeline/calculator.go#L14-L129
const intervals = [
  [17.5, 15],
  [25, 20],
  [45, 30],
  [90, 60],
  [210, 120],
  [450, 300],
  [750, 600],
  [1050, 900],
  [1500, 1200],
  [2700, 1800],
  [5400, 3600],
  [9000, 7200],
  [16200, 10800],
  [32400, 21600],
  [86400, 43200],
  [604800, 86400],
  [1814400, 604800],
];

export function timelineStep(start: bigint, end: bigint) {
  const seconds = Number(end - start) / 1_500_000;
  return intervals.find(([limit]) => seconds <= limit)?.[1] ?? (seconds < 3628800 ? 2592000 : 31536000);
}

// Match the legacy timeline's bucket alignment and zero backfill:
// https://github.com/grafana/pyroscope/blob/3fca37a80161bde8539121183d8439f2a8e06ac4/pkg/querier/timeline/timeline.go#L10-L67
export function toTimeline(series: Series[], start: bigint, end: bigint, step: number) {
  const bucket = (timestamp: bigint) => Math.trunc(Number(timestamp) / (step * 1000));
  const first = bucket(start);
  const samples = Array<number>(Math.max(0, bucket(end) - first)).fill(0);
  if (series.length === 1) {
    for (const point of series[0].points) {
      const index = bucket(point.timestamp) - first;
      if (index >= 0 && index < samples.length) {
        samples[index] = Math.trunc(point.value);
      }
    }
  }
  return { startTime: first * step, durationDelta: step, samples, watermarks: null };
}
