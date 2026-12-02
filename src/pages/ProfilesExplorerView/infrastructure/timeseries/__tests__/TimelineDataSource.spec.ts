import { DataQueryRequest, DataQueryResponse, DataTopic, dateTime, LoadingState } from '@grafana/data';
import { getDataSourceSrv } from '@grafana/runtime';
import { CustomVariable, EmbeddedScene, SceneCanvasText, SceneVariableSet } from '@grafana/scenes';
import { DrilldownQuerySession, registerQuerySession } from '@shared/infrastructure/query-session/DrilldownQuerySession';

import { resolveSeriesRateSpec, TIMELINE_SOURCE, TimelineDataSource } from '../TimelineDataSource';

jest.mock('@grafana/runtime', () => ({
  ...jest.requireActual('@grafana/runtime'),
  getDataSourceSrv: jest.fn(),
}));

describe('resolveSeriesRateSpec', () => {
  it('converts cumulative CPU nanoseconds to cores (value / stepSec / 1e9)', () => {
    const spec = resolveSeriesRateSpec('process_cpu:cpu:nanoseconds:cpu:nanoseconds', 15);
    expect(spec.label).toBe('cpu');
    expect(spec.unit).toBe('cores');
    expect(spec.rateCalculated).toBe(true);
    expect(spec.transformValue(30_000_000_000)).toBeCloseTo(2);
  });

  it('converts cumulative bytes to binBps (value / stepSec)', () => {
    const spec = resolveSeriesRateSpec('memory:alloc_space:bytes:space:bytes', 15);
    expect(spec.label).toBe('alloc_space');
    expect(spec.unit).toBe('binBps');
    expect(spec.rateCalculated).toBe(true);
    expect(spec.transformValue(15_728_640)).toBeCloseTo(1_048_576);
  });

  it('converts cumulative count to ops (value / stepSec)', () => {
    const spec = resolveSeriesRateSpec('memory:alloc_objects:count:space:bytes', 15);
    expect(spec.label).toBe('alloc_objects');
    expect(spec.unit).toBe('ops');
    expect(spec.rateCalculated).toBe(true);
    expect(spec.transformValue(1_500)).toBeCloseTo(100);
  });

  it('converts non-CPU cumulative nanoseconds (e.g. mutex/block delay) to ns rate', () => {
    const spec = resolveSeriesRateSpec('mutex:delay:nanoseconds:contentions:count', 15);
    expect(spec.label).toBe('delay');
    expect(spec.unit).toBe('ns');
    expect(spec.rateCalculated).toBe(true);
    expect(spec.transformValue(15_000)).toBeCloseTo(1_000);
  });

  it('preserves instant bytes and count units without rate division', () => {
    const inuseBytes = resolveSeriesRateSpec('memory:inuse_space:bytes:space:bytes', 15);
    expect(inuseBytes.unit).toBe('bytes');
    expect(inuseBytes.rateCalculated).toBe(false);
    expect(inuseBytes.transformValue(4_096)).toBe(4_096);

    const goroutines = resolveSeriesRateSpec('goroutine:goroutine:count:goroutine:count', 15);
    expect(goroutines.unit).toBe('short');
    expect(goroutines.rateCalculated).toBe(false);
    expect(goroutines.transformValue(42)).toBe(42);
  });

  it('falls back to unit-based cumulative detection for unknown profile types', () => {
    const unknownBytes = resolveSeriesRateSpec('custom:heap_alloc:bytes:space:bytes', 10);
    expect(unknownBytes.unit).toBe('binBps');
    expect(unknownBytes.rateCalculated).toBe(true);
    expect(unknownBytes.transformValue(1_000)).toBe(100);

    const unknownCount = resolveSeriesRateSpec('custom:threads:count:threads:count', 10);
    expect(unknownCount.unit).toBe('short');
    expect(unknownCount.rateCalculated).toBe(false);
    expect(unknownCount.transformValue(10)).toBe(10);
  });
});

describe('TimelineDataSource', () => {
  beforeEach(() => {
    jest.mocked(getDataSourceSrv).mockReturnValue({
      getInstanceSettings: () => ({ jsonData: {} }),
    } as unknown as ReturnType<typeof getDataSourceSrv>);
  });

  it('enforces default 15s minStep and formats series + exemplars with rate units and metadata', async () => {
    const body = new SceneCanvasText({ text: '' });
    const scene = new EmbeddedScene({
      $variables: new SceneVariableSet({
        variables: [
          new CustomVariable({ name: 'dataSource', value: 'pyroscope-uid' }),
          new CustomVariable({ name: 'profileMetricId', value: 'process_cpu:cpu:nanoseconds:cpu:nanoseconds' }),
        ],
      }),
      body,
    });

    const session = {
      timeline: jest.fn(async (_uid, req, _signal, onWindow) => {
        expect(req.step).toBe(15);
        onWindow({
          series: [
            {
              labels: [{ name: 'service_name', value: 'api' }],
              points: [
                {
                  timestamp: '15000',
                  value: 30_000_000_000,
                  exemplars: [
                    {
                      timestamp: '15000',
                      value: '15000000000',
                      profile_id: 'prof-1',
                      labels: [
                        { name: '__profile_type__', value: 'process_cpu' },
                        { name: 'pod', value: 'api-0' },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        });
      }),
    } as unknown as DrilldownQuerySession;
    registerQuerySession(scene, session);

    const ds = new TimelineDataSource();
    expect(ds.uid).toBe(TIMELINE_SOURCE.uid);

    const emissions: DataQueryResponse[] = [];
    await new Promise<void>((resolve, reject) => {
      ds.query({
        intervalMs: 2_000, // smaller than 15s minStep -> must clamp to 15s
        range: {
          from: dateTime(0),
          to: dateTime(60_000),
          raw: { from: '0', to: '60000' },
        },
        scopedVars: {
          __sceneObject: { value: body, text: '', valueOf: () => body },
        },
        targets: [
          {
            refId: 'A',
            sourceUid: '$dataSource',
            profileTypeId: '$profileMetricId',
            labelSelector: '{service_name="api"}',
            includeExemplars: true,
          },
        ],
      } as unknown as DataQueryRequest).subscribe({
        next: (res) => emissions.push(res),
        error: reject,
        complete: resolve,
      });
    });

    expect(emissions.map((e) => e.state)).toEqual([LoadingState.Loading, LoadingState.Streaming, LoadingState.Done]);

    const finalFrames = emissions[2].data;
    expect(finalFrames).toHaveLength(2);

    const seriesFrame = finalFrames[0];
    expect(seriesFrame.meta?.custom).toEqual({ rateCalculated: true });
    expect(seriesFrame.fields[1].name).toBe('cpu');
    expect(seriesFrame.fields[1].config.unit).toBe('cores');
    expect(seriesFrame.fields[1].values).toEqual([2]);

    const exemplarFrame = finalFrames[1];
    expect(exemplarFrame.name).toBe('exemplar');
    expect(exemplarFrame.meta?.dataTopic).toBe(DataTopic.Annotations);
    expect(exemplarFrame.fields[1].config.unit).toBe('cores');
    expect(exemplarFrame.fields[1].values).toEqual([1]);
    expect(exemplarFrame.fields.map((f: { name: string }) => f.name)).toEqual([
      'Time',
      'Value',
      'Id',
      'pod',
      'service_name',
    ]);
  });

  it('respects custom datasource minStep when configured', async () => {
    jest.mocked(getDataSourceSrv).mockReturnValue({
      getInstanceSettings: () => ({ jsonData: { minStep: '30s' } }),
    } as unknown as ReturnType<typeof getDataSourceSrv>);

    const body = new SceneCanvasText({ text: '' });
    const scene = new EmbeddedScene({ body });
    const session = {
      timeline: jest.fn(async (_uid, req) => {
        expect(req.step).toBe(30);
      }),
    } as unknown as DrilldownQuerySession;
    registerQuerySession(scene, session);

    const ds = new TimelineDataSource();
    await new Promise<void>((resolve, reject) => {
      ds.query({
        intervalMs: 5_000,
        range: {
          from: dateTime(0),
          to: dateTime(60_000),
          raw: { from: '0', to: '60000' },
        },
        scopedVars: {
          __sceneObject: { value: body, text: '', valueOf: () => body },
        },
        targets: [
          {
            refId: 'A',
            sourceUid: 'pyroscope-uid',
            profileTypeId: 'memory:alloc_space:bytes:space:bytes',
            labelSelector: '{}',
          },
        ],
      } as unknown as DataQueryRequest).subscribe({
        error: reject,
        complete: resolve,
      });
    });

    expect(session.timeline).toHaveBeenCalledTimes(1);
  });
});
