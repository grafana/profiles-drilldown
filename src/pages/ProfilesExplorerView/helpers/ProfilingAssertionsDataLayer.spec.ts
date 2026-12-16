import {
  CoreApp,
  createDataFrame,
  DataFrame,
  DataSourceApi,
  DataTopic,
  dateTime,
  FieldType,
  LoadingState,
  PanelData,
  rangeUtil,
  TimeRange,
} from '@grafana/data';
import { DataSourceSrv, setDataSourceSrv, setRunRequest } from '@grafana/runtime';
import { SceneObjectBase, SceneObjectState, SceneTimeRange } from '@grafana/scenes';
import { DataQuery } from '@grafana/schema';
import { logger } from '@shared/infrastructure/tracking/logger';
import { Subject } from 'rxjs';
import { KG_DATASOURCE_TYPE, KG_DATASOURCE_UID } from 'src/constants';

import { AnnotationOffsetLayer, ProfilingAssertionsDataLayer } from './ProfilingAssertionsDataLayer';

const target = {
  refId: 'kgAnnotations-critical',
  queryType: 'annotations',
} as DataQuery;

const datasource = { uid: KG_DATASOURCE_UID } as DataSourceApi;

interface HostState extends SceneObjectState {
  $timeRange: SceneTimeRange;
  layer: ProfilingAssertionsDataLayer | AnnotationOffsetLayer;
}

class Host extends SceneObjectBase<HostState> {}

const getDataSource = jest.fn();
const runRequest = jest.fn();

function settle() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function laterRange(): TimeRange {
  return {
    from: dateTime('2024-06-01T00:00:00.000Z'),
    to: dateTime('2024-06-01T06:00:00.000Z'),
    raw: { from: '2024-06-01T00:00:00.000Z', to: '2024-06-01T06:00:00.000Z' },
  };
}

function assertionFrame(name: string, start: number, end: number, severity: string) {
  return createDataFrame({
    name,
    fields: [
      { name: 'time', type: FieldType.time, values: [start] },
      { name: 'timeEnd', type: FieldType.time, values: [end] },
      { name: 'severity', type: FieldType.string, values: [severity] },
      { name: 'text', type: FieldType.string, values: [name] },
    ],
  });
}

function panel(state: LoadingState, series: DataFrame[] = [], errors?: PanelData['errors']): PanelData {
  return {
    state,
    series,
    timeRange: {} as TimeRange,
    errors,
  };
}

function fieldValues(frame: DataFrame | undefined, name: string) {
  const values = frame?.fields.find((field) => field.name === name)?.values;
  return values ? [...values] : [];
}

function createLayer() {
  return new ProfilingAssertionsDataLayer({
    name: 'Insights - Critical',
    target,
  });
}

function mount(layer: ProfilingAssertionsDataLayer | AnnotationOffsetLayer) {
  const timeRange = new SceneTimeRange({
    from: '2024-01-01T00:00:00.000Z',
    to: '2024-01-01T01:00:00.000Z',
  });

  const host = new Host({ $timeRange: timeRange, layer });
  layer.activate();
  return host.state.$timeRange;
}

async function activateLayer() {
  const results = new Subject<PanelData>();
  runRequest.mockReturnValue(results);
  const layer = createLayer();
  const timeRange = mount(layer);
  await settle();
  return { results, layer, timeRange };
}

describe('ProfilingAssertionsDataLayer', () => {
  beforeEach(() => {
    getDataSource.mockResolvedValue(datasource);
    runRequest.mockReturnValue(new Subject<PanelData>());
    setDataSourceSrv({ get: getDataSource } as unknown as DataSourceSrv);
    setRunRequest(runRequest);
    jest.spyOn(logger, 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('queries the Knowledge Graph datasource and publishes assertion annotations', async () => {
    const { results, layer, timeRange } = await activateLayer();
    const maxDataPoints = window.innerWidth || 800;
    const { interval, intervalMs } = rangeUtil.calculateInterval(timeRange.state.value, maxDataPoints);

    expect(getDataSource).toHaveBeenCalledWith({ type: KG_DATASOURCE_TYPE, uid: KG_DATASOURCE_UID });
    expect(runRequest).toHaveBeenCalledWith(
      datasource,
      expect.objectContaining({
        requestId: 'kgAnnotations-critical-1',
        app: CoreApp.Dashboard,
        range: timeRange.state.value,
        targets: [target],
        scopedVars: {},
        timezone: 'browser',
        maxDataPoints,
        interval,
        intervalMs,
      })
    );

    results.next(
      panel(LoadingState.Done, [
        assertionFrame('CPU:USAGE::Saturation', 10, 20, 'critical'),
        assertionFrame('ErrorRatioBreach', 10, 20, 'critical'),
        assertionFrame('OOMKilled', 30, 40, 'warning'),
      ])
    );

    const frame = layer.state.data?.series[0];
    expect(layer.state.data?.state).toBe(LoadingState.Done);
    expect(layer.state.data?.timeRange).toBe(timeRange.state.value);
    expect(frame?.meta).toEqual({ dataTopic: DataTopic.Annotations });
    expect(frame?.fields.map((field) => [field.name, [...field.values]])).toEqual([
      ['time', [10, 30]],
      ['timeEnd', [20, 40]],
      ['isRegion', [true, true]],
      ['text', ['CPU:USAGE::Saturation', 'OOMKilled']],
      ['color', ['red', 'yellow']],
    ]);
  });

  it('reads assertion frames from annotations when series is empty', async () => {
    const { results, layer } = await activateLayer();

    results.next({
      ...panel(LoadingState.Done),
      annotations: [assertionFrame('CPU:USAGE::Saturation', 10, 20, 'critical')],
    });

    expect(fieldValues(layer.state.data?.series[0], 'text')).toEqual(['CPU:USAGE::Saturation']);
  });

  it('publishes no annotations when the frames have no matching assertions', async () => {
    const { results, layer, timeRange } = await activateLayer();

    results.next(panel(LoadingState.Done, [assertionFrame('ErrorRatioBreach', 10, 20, 'critical')]));

    expect(layer.state.data?.state).toBe(LoadingState.Done);
    expect(layer.state.data?.series).toEqual([]);
    expect(layer.state.data?.timeRange).toBe(timeRange.state.value);
  });

  it('publishes no annotations when the query fails without frames', async () => {
    const errors = [{ message: 'assertion query failed' }];
    const { results, layer, timeRange } = await activateLayer();

    results.next(panel(LoadingState.Error, [], errors));

    expect(logger.debug).toHaveBeenCalledWith('Knowledge Graph assertion query failed', errors);
    expect(layer.state.data?.state).toBe(LoadingState.Done);
    expect(layer.state.data?.series).toEqual([]);
    expect(layer.state.data?.timeRange).toBe(timeRange.state.value);
  });

  it('still publishes assertion events when an error response includes frames', async () => {
    const { results, layer } = await activateLayer();

    results.next(
      panel(LoadingState.Error, [assertionFrame('CPU:USAGE::Saturation', 10, 20, 'critical')], [{ message: 'partial' }])
    );

    expect(logger.debug).not.toHaveBeenCalled();
    expect(fieldValues(layer.state.data?.series[0], 'text')).toEqual(['CPU:USAGE::Saturation']);
  });

  it('publishes no annotations when the datasource cannot be loaded', async () => {
    const error = new Error('missing datasource');
    getDataSource.mockRejectedValue(error);
    const { layer, timeRange } = await activateLayer();

    expect(runRequest).not.toHaveBeenCalled();
    expect(logger.debug).toHaveBeenCalledWith('Knowledge Graph assertion query failed', error);
    expect(layer.state.data?.state).toBe(LoadingState.Done);
    expect(layer.state.data?.series).toEqual([]);
    expect(layer.state.data?.timeRange).toBe(timeRange.state.value);
  });

  it('ignores loading updates until the query finishes', async () => {
    const { results, layer } = await activateLayer();

    results.next(panel(LoadingState.Loading));
    results.next(panel(LoadingState.NotStarted));

    expect(layer.state.data).toBeUndefined();

    results.next(panel(LoadingState.Done, [assertionFrame('OOMKilled', 30, 40, 'warning')]));

    expect(fieldValues(layer.state.data?.series[0], 'text')).toEqual(['OOMKilled']);
  });

  it('drops a lookup that resolves after a newer query has started', async () => {
    let releaseFirst!: (value: DataSourceApi) => void;
    const firstLookup = new Promise<DataSourceApi>((resolve) => {
      releaseFirst = resolve;
    });
    getDataSource.mockReturnValueOnce(firstLookup);

    const results = new Subject<PanelData>();
    runRequest.mockReturnValue(results);
    const layer = createLayer();
    const timeRange = mount(layer);
    const next = laterRange();
    timeRange.setState({ value: next });
    await settle();

    releaseFirst(datasource);
    await settle();

    expect(runRequest).toHaveBeenCalledTimes(1);
    expect(runRequest).toHaveBeenCalledWith(
      datasource,
      expect.objectContaining({
        requestId: 'kgAnnotations-critical-2',
        range: next,
      })
    );

    results.next(panel(LoadingState.Done, [assertionFrame('OOMKilled', 5, 6, 'warning')]));

    expect(fieldValues(layer.state.data?.series[0], 'text')).toEqual(['OOMKilled']);
    expect(layer.state.data?.timeRange).toBe(next);
  });

  it('ignores results from a query that a newer time range replaced', async () => {
    const first = new Subject<PanelData>();
    const second = new Subject<PanelData>();
    runRequest.mockReturnValueOnce(first).mockReturnValueOnce(second);

    const layer = createLayer();
    const timeRange = mount(layer);
    await settle();

    const next = laterRange();
    timeRange.setState({ value: next });
    await settle();

    first.next(panel(LoadingState.Done, [assertionFrame('OOMKilled', 1, 2, 'warning')]));
    expect(layer.state.data?.series ?? []).toEqual([]);

    second.next(panel(LoadingState.Done, [assertionFrame('CPU:USAGE::Saturation', 3, 4, 'critical')]));

    expect(fieldValues(layer.state.data?.series[0], 'text')).toEqual(['CPU:USAGE::Saturation']);
    expect(layer.state.data?.timeRange).toBe(next);
    expect(runRequest).toHaveBeenLastCalledWith(
      datasource,
      expect.objectContaining({
        requestId: 'kgAnnotations-critical-2',
        range: next,
      })
    );
  });

  it('stops querying when the layer is disabled', async () => {
    const { results, layer, timeRange } = await activateLayer();

    results.next(panel(LoadingState.Done, [assertionFrame('OOMKilled', 1, 2, 'warning')]));
    layer.setState({ isEnabled: false });
    results.next(panel(LoadingState.Done, [assertionFrame('CPU:USAGE::Saturation', 3, 4, 'critical')]));
    timeRange.setState({ value: laterRange() });
    await settle();

    expect(getDataSource).toHaveBeenCalledTimes(1);
    expect(layer.state.data?.series).toEqual([]);
  });
});

describe('AnnotationOffsetLayer', () => {
  it('publishes a transparent annotation lane on the scene time range', () => {
    const layer = new AnnotationOffsetLayer({ name: 'Insights offset' });
    const timeRange = mount(layer);
    const frame = layer.state.data?.series[0];

    expect(layer.state.data?.state).toBe(LoadingState.Done);
    expect(layer.state.data?.timeRange).toBe(timeRange.state.value);
    expect(frame?.name).toBe('insights-offset');
    expect(frame?.meta).toEqual({ dataTopic: DataTopic.Annotations });
    expect(frame?.fields.map((field) => [field.name, [...field.values]])).toEqual([
      ['time', [0]],
      ['timeEnd', [1]],
      ['isRegion', [true]],
      ['text', ['']],
      ['color', ['transparent']],
    ]);
  });
});
