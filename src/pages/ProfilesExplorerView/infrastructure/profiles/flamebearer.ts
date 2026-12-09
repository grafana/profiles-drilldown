import type { FlameGraph, FlameGraphDiff } from '@shared/pyroscope-api/querier/v1/querier_pb';
import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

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
