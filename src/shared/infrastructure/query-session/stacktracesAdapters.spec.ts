import { dateTime } from '@grafana/data';

import { convertPprofToFunctionDetails } from '../../../pages/ProfilesExplorerView/components/SceneExploreServiceFlameGraph/components/SceneFunctionDetailsPanel/domain/convertPprofToFunctionDetails';
import { wireFlameGraphToFlamebearerProfile, wirePprofToPprofProfile } from './stacktracesAdapters';

describe('stacktracesAdapters', () => {
  it('converts snake_case wire pprof payloads into PprofProfile for function details', () => {
    const profile = wirePprofToPprofProfile({
      sample_type: [{ type: '1', unit: '2' }],
      sample: [{ location_id: ['10'], value: ['500'] }],
      mapping: [{ id: '1', build_id: '3' }],
      location: [{ id: '10', mapping_id: '1', line: [{ function_id: '20', line: '42' }] }],
      function: [{ id: '20', name: '4', system_name: '4', filename: '5', start_line: '40' }],
      string_table: ['', 'cpu', 'nanoseconds', '{"repository":"https://github.com/org/repo","git_ref":"abc"}', 'main.run', 'main.go'],
    });

    const details = convertPprofToFunctionDetails('main.run', profile);
    expect(details).toHaveLength(1);
    expect(details[0]).toMatchObject({
      name: 'main.run',
      fileName: 'main.go',
      startLine: 40,
      unit: 'nanoseconds',
      version: { repository: 'https://github.com/org/repo', git_ref: 'abc' },
    });
    expect(details[0].callSites.get(42)).toEqual({ line: 42, flat: 500, cum: 500 });
  });

  it('converts wire flamegraph payloads into single FlamebearerProfile for JSON/flamegraph.com export', () => {
    const from = dateTime(1700000000000);
    const to = dateTime(1700003600000);
    const profile = wireFlameGraphToFlamebearerProfile({
      flamegraph: {
        names: ['total', 'main'],
        levels: [{ values: ['0', '250', '0', '0'] }, { values: ['0', '250', '250', '1'] }],
        total: '250',
        max_self: '250',
      },
      profileTypeId: 'memory:alloc_space:bytes:space:bytes',
      query: 'memory:alloc_space:bytes:space:bytes{service_name="api"}',
      timeRange: { from, to, raw: { from, to } },
      maxNodes: 16384,
    });

    expect(profile).toEqual({
      version: 1,
      flamebearer: {
        names: ['total', 'main'],
        levels: [
          [0, 250, 0, 0],
          [0, 250, 250, 1],
        ],
        numTicks: 250,
        maxSelf: 250,
      },
      metadata: {
        format: 'single',
        sampleRate: 100,
        spyName: 'unknown',
        units: 'bytes',
        query: 'memory:alloc_space:bytes:space:bytes{service_name="api"}',
        maxNodes: 16384,
        startTime: 1700000000,
        endTime: 1700003600,
      },
    });
  });
});
