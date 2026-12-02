import { DataQueryRequest, DataQueryResponse, dateTime, LoadingState } from '@grafana/data';
import { ConstantVariable, EmbeddedScene, SceneCanvasText, SceneVariableSet } from '@grafana/scenes';
import { DrilldownQuerySession, registerQuerySession } from '@shared/infrastructure/query-session/DrilldownQuerySession';
import { firstValueFrom, toArray } from 'rxjs';

import { FLAME_GRAPH_SOURCE, FlameGraphDataSource, wireFlameGraphToDataFrame } from '../FlameGraphDataSource';

describe('FlameGraphDataSource', () => {
  it('converts wire flamegraph payloads with stringified int64 levels into flamegraph DataFrames', () => {
    const frame = wireFlameGraphToDataFrame(
      {
        names: ['total', 'main', 'work'],
        levels: [
          { values: ['0', '100', '0', '0'] },
          { values: ['0', '100', '20', '1'] },
          { values: ['0', '80', '80', '2'] },
        ],
        total: '100',
        max_self: '80',
      },
      'process_cpu:cpu:nanoseconds:cpu:nanoseconds',
      { isPreview: true, previewStart: 60001, previewEnd: 120000 }
    );

    expect(frame).toHaveLength(3);
    expect(frame.meta?.preferredVisualisationType).toBe('flamegraph');
    expect(frame.meta?.custom).toEqual({
      isPreview: true,
      previewStart: 60001,
      previewEnd: 120000,
    });
    expect(frame.fields.find((f) => f.name === 'label')?.values).toEqual(['total', 'main', 'work']);
    expect(frame.fields.find((f) => f.name === 'value')?.values).toEqual([100, 100, 80]);
    expect(frame.fields.find((f) => f.name === 'self')?.values).toEqual([0, 20, 80]);
    expect(frame.fields.find((f) => f.name === 'value')?.config.unit).toBe('ns');
  });

  it('returns an empty flamegraph DataFrame when the response has no levels', () => {
    const frame = wireFlameGraphToDataFrame(
      { names: [], levels: [], total: '0', max_self: '0' },
      'memory:alloc_space:bytes:space:bytes'
    );

    expect(frame).toHaveLength(0);
    expect(frame.fields.find((f) => f.name === 'value')?.config.unit).toBe('bytes');
  });

  it('emits LoadingState.Streaming for previews followed by LoadingState.Done for the full result', async () => {
    const body = new SceneCanvasText({ text: '' });
    const scene = new EmbeddedScene({
      $variables: new SceneVariableSet({
        variables: [
          new ConstantVariable({ name: 'dataSource', value: 'pyroscope-uid' }),
          new ConstantVariable({ name: 'profileMetricId', value: 'process_cpu:cpu:nanoseconds:cpu:nanoseconds' }),
          new ConstantVariable({ name: 'serviceName', value: 'api' }),
        ],
      }),
      body,
    });

    const session = new DrilldownQuerySession();
    const stacktraces = jest.spyOn(session, 'stacktraces').mockImplementation(async (_uid, _req, _sig, options) => {
      options?.onPreview?.({
        start: '60001',
        end: '120000',
        result: {
          flamegraph: {
            names: ['total', 'preview_fn'],
            levels: [{ values: ['0', '10', '0', '0'] }, { values: ['0', '10', '10', '1'] }],
            total: '10',
            max_self: '10',
          },
        },
      });

      return {
        flamegraph: {
          names: ['total', 'full_fn'],
          levels: [{ values: ['0', '100', '0', '0'] }, { values: ['0', '100', '100', '1'] }],
          total: '100',
          max_self: '100',
        },
      };
    });
    registerQuerySession(scene, session);

    const ds = new FlameGraphDataSource();
    expect(ds.uid).toBe(FLAME_GRAPH_SOURCE.uid);

    const request = {
      targets: [
        {
          refId: 'profile',
          sourceUid: '$dataSource',
          profileTypeId: '$profileMetricId',
          labelSelector: '{service_name="$serviceName"}',
          maxNodes: 4096,
          spanSelector: ['span-1'],
          profileIdSelector: ['prof-1'],
        },
      ],
      range: {
        from: dateTime(1),
        to: dateTime(120000),
        raw: { from: '1', to: '120000' },
      },
      scopedVars: {
        __sceneObject: { value: body, text: '', valueOf: () => body },
      },
    } as unknown as DataQueryRequest;

    const responses: DataQueryResponse[] = await firstValueFrom(ds.query(request).pipe(toArray()));

    expect(stacktraces).toHaveBeenCalledWith(
      'pyroscope-uid',
      {
        profile_typeID: 'process_cpu:cpu:nanoseconds:cpu:nanoseconds',
        label_selector: '{service_name="api"}',
        start: '1',
        end: '120000',
        format: 'PROFILE_FORMAT_FLAMEGRAPH',
        max_nodes: '4096',
        span_selector: ['span-1'],
        profile_id_selector: ['prof-1'],
      },
      expect.any(AbortSignal),
      expect.objectContaining({ preview: true, onPreview: expect.any(Function) })
    );

    expect(responses).toHaveLength(3);
    expect(responses[0]).toEqual({ state: LoadingState.Loading, data: [] });

    expect(responses[1].state).toBe(LoadingState.Streaming);
    expect(responses[1].data[0].fields.find((f: any) => f.name === 'label').values).toEqual(['total', 'preview_fn']);
    expect(responses[1].data[0].meta.custom).toEqual({
      isPreview: true,
      previewStart: 60001,
      previewEnd: 120000,
    });

    expect(responses[2].state).toBe(LoadingState.Done);
    expect(responses[2].data[0].fields.find((f: any) => f.name === 'label').values).toEqual(['total', 'full_fn']);
    expect(responses[2].data[0].meta.custom).toBeUndefined();
  });
});
