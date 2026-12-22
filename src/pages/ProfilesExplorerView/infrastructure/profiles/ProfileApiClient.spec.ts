import { dateTime } from '@grafana/data';
import { mockGrafanaFetch } from '@shared/infrastructure/http/testing/mockGrafanaFetch';

import { DiffProfileApiClient } from '../../components/SceneExploreDiffFlameGraph/components/SceneDiffFlameGraph/infrastructure/DiffProfileApiClient';
import { ProfileApiClient } from './ProfileApiClient';

const profileTypeID = 'process_cpu:cpu:nanoseconds:cpu:nanoseconds';
const query = `${profileTypeID}{service_name="test"}`;
const from = dateTime(30_000);
const to = dateTime(75_000);
const timeRange = { from, to, raw: { from, to } };

it('requests DOT using the generated QuerierService client through the Grafana proxy', async () => {
  const fetch = mockGrafanaFetch(() => ({ dot: 'digraph {}' }));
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

it('preserves the legacy JSON export shape and fills empty timeline buckets', async () => {
  mockGrafanaFetch((url) =>
    url.endsWith('/SelectSeries')
      ? { series: [{ points: [{ timestamp: '45000', value: 8 }] }] }
      : { flamegraph: { names: ['total'], levels: [{ values: ['0', '8', '3', '0'] }], total: '8', maxSelf: '3' } }
  );
  const client = new ProfileApiClient({ dataSourceUid: 'pyroscope' });
  await expect(client.get({ query, timeRange, format: 'json', maxNodes: 32 })).resolves.toMatchObject({
    flamebearer: { names: ['total'], levels: [[0, 8, 3, 0]], numTicks: 8, maxSelf: 3 },
    metadata: { format: 'single', sampleRate: 1e9, units: 'samples' },
    timeline: { startTime: 30, durationDelta: 15, samples: [0, 8, 0], watermarks: null },
    groups: null,
    heatmap: null,
  });
});

it('uses the generated Diff RPC and omits unset maxNodes', async () => {
  const fetch = mockGrafanaFetch(() => ({ flamegraph: { total: '8' } }));
  const client = new DiffProfileApiClient({ dataSourceUid: 'pyroscope' });
  await expect(
    client.get({
      leftQuery: query,
      rightQuery: query,
      leftTimeRange: timeRange,
      rightTimeRange: timeRange,
      maxNodes: null,
    })
  ).resolves.toMatchObject({ flamebearer: { numTicks: 8 }, metadata: { format: 'double' } });
  const [[url, options]] = fetch.mock.calls;
  expect(url).toBe('/api/datasources/proxy/uid/pyroscope/querier.v1.QuerierService/Diff');
  expect(JSON.parse(String(options?.body))).toEqual({
    left: {
      profileTypeID,
      labelSelector: '{service_name="test"}',
      start: '30000',
      end: '75000',
    },
    right: {
      profileTypeID,
      labelSelector: '{service_name="test"}',
      start: '30000',
      end: '75000',
    },
  });
});
