import { dateTime } from '@grafana/data';
import { mockGrafanaFetch } from '@shared/infrastructure/http/testing/mockGrafanaFetch';
import { TextDecoder, TextEncoder } from 'util';

import { DiffProfileApiClient } from '../../components/SceneExploreDiffFlameGraph/components/SceneDiffFlameGraph/infrastructure/DiffProfileApiClient';
import { ProfileApiClient } from './ProfileApiClient';

Object.assign(globalThis, { TextDecoder, TextEncoder });

const profileTypeID = 'process_cpu:cpu:nanoseconds:cpu:nanoseconds';
const query = `${profileTypeID}{service_name="test"}`;
const from = dateTime(30_000);
const to = dateTime(75_000);
const timeRange = { from, to, raw: { from, to } };

function mockRpc(respond: (url: string) => unknown) {
  return mockGrafanaFetch().mockImplementation(
    async (url) =>
      ({
        status: 200,
        headers: new Headers({ 'Content-Type': 'application/json' }),
        json: async () => respond(url),
      } as Response)
  );
}

it('requests DOT using the generated QuerierService client through the Grafana proxy', async () => {
  const fetch = mockRpc(() => ({ dot: 'digraph {}' }));
  const client = new ProfileApiClient({ dataSourceUid: 'pyroscope' });
  await expect(client.get({ query, timeRange, format: 'dot', maxNodes: 32 })).resolves.toBe('digraph {}');
  const [[url, options]] = fetch.mock.calls;
  expect(url).toBe('/api/datasources/proxy/uid/pyroscope/querier.v1.QuerierService/SelectMergeStacktraces');
  expect(JSON.parse(String(options?.body))).toEqual({
    profileTypeID,
    labelSelector: '{service_name="test"}',
    start: '30000',
    end: '75000',
    maxNodes: '32',
    format: 'PROFILE_FORMAT_DOT',
  });
});

it('converts protobuf counters and fills empty timeline buckets for the legacy JSON export', async () => {
  mockRpc((url) =>
    url.endsWith('/SelectSeries')
      ? { series: [{ points: [{ timestamp: '45000', value: 8 }] }] }
      : { flamegraph: { names: ['total'], levels: [{ values: ['0', '8', '3', '0'] }], total: '8', maxSelf: '3' } }
  );
  const client = new ProfileApiClient({ dataSourceUid: 'pyroscope' });
  await expect(client.get({ query, timeRange, format: 'json', maxNodes: 32 })).resolves.toMatchObject({
    flamebearer: { names: ['total'], levels: [[0, 8, 3, 0]], numTicks: 8, maxSelf: 3 },
    metadata: { format: 'single', sampleRate: 1e9, units: 'samples' },
    timeline: { startTime: 30, durationDelta: 15, samples: [0, 8, 0] },
  });
});

it('uses the generated Diff RPC and preserves both tick totals', async () => {
  const fetch = mockRpc(() => ({ flamegraph: { total: '8', leftTicks: '3', rightTicks: '5' } }));
  const client = new DiffProfileApiClient({ dataSourceUid: 'pyroscope' });
  await expect(
    client.get({
      leftQuery: query,
      rightQuery: query,
      leftTimeRange: timeRange,
      rightTimeRange: timeRange,
      maxNodes: null,
    })
  ).resolves.toMatchObject({ metadata: { format: 'double' }, leftTicks: 3, rightTicks: 5 });
  expect(fetch.mock.calls[0][0]).toBe('/api/datasources/proxy/uid/pyroscope/querier.v1.QuerierService/Diff');
});
