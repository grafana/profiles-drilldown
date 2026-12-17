import { dateTime, LoadingState, toDataFrame } from '@grafana/data';
import { config } from '@grafana/runtime';
import {
  behaviors,
  CustomVariable,
  EmbeddedScene,
  SceneDataTransformer,
  SceneQueryRunner,
  SceneTimeRange,
  SceneVariableSet,
  VizPanel,
} from '@grafana/scenes';
import { type MouseEvent } from 'react';

import pluginJson from '../../../../plugin.json';
import { addRefId, addStats } from '../../components/SceneByVariableRepeaterGrid/infrastructure/data-transformations';
import { SceneTimeseriesMenu } from '../../components/SceneLabelValuesTimeseries/SceneTimeseriesMenu';
import { ADD_TO_NOTEBOOK_COMPONENT_ID, buildNotebookCapture, EventOpenAddToNotebook } from './addToNotebook';

jest.mock('../../components/SceneLabelValuesTimeseries/SceneLabelValuesTimeseries', () => ({
  SceneLabelValuesTimeseries: class {},
}));

jest.mock('@grafana/runtime', () => ({
  ...jest.requireActual('@grafana/runtime'),
  hasPermission: (action: string) => Boolean(config.bootData.user.permissions?.[action]),
  getDataSourceSrv: () => ({
    getInstanceSettings: (uid: string) =>
      uid === 'pyroscope-production' ? { type: 'grafana-pyroscope-datasource', uid } : undefined,
  }),
}));

function setup() {
  const menu = new SceneTimeseriesMenu({ includeAddToNotebook: true });
  const runner = new SceneQueryRunner({
    datasource: { uid: '${dataSource}', type: 'grafana-pyroscope-datasource' },
    queries: [
      {
        refId: 'A',
        queryType: 'metrics',
        profileTypeId: '${profileMetricId}',
        labelSelector: '{service_name="${serviceName}",environment="production"}',
        groupBy: ['region'],
        limit: 20,
        includeExemplars: true,
        privatePayload: 'private-profile-payload',
      },
    ],
  });
  const data = new SceneDataTransformer({ $data: runner, transformations: [addRefId, addStats] });
  const timeRange = new SceneTimeRange({
    from: 'now-1h',
    to: 'now',
    timeZone: 'America/Los_Angeles',
    fiscalYearStartMonth: 3,
  });
  const frame = toDataFrame({ fields: [{ name: 'cpu', values: [1, 2] }], meta: { custom: { rateCalculated: true } } });
  const result = { state: LoadingState.Done, series: [frame], timeRange: timeRange.state.value };
  runner.setState({ data: result });
  data.setState({ data: result });
  const panel = new VizPanel({
    pluginId: 'timeseries',
    title: 'region (3)',
    fieldConfig: {
      defaults: { min: 0 },
      overrides: [
        { matcher: { id: 'byFrameRefID', options: 'A-0' }, properties: [{ id: 'displayName', value: 'avg: 1' }] },
      ],
    },
    menu: menu as never,
    $data: data,
  });
  const service = new CustomVariable({ name: 'serviceName', query: 'checkout', value: 'checkout', text: 'checkout' });
  const controller = new behaviors.SceneQueryController();
  const root = new EmbeddedScene({
    $behaviors: [controller],
    body: panel,
    $timeRange: timeRange,
    $variables: new SceneVariableSet({
      variables: [
        service,
        new CustomVariable({
          name: 'dataSource',
          query: 'pyroscope-production',
          value: 'pyroscope-production',
          text: 'pyroscope-production',
        }),
        new CustomVariable({
          name: 'profileMetricId',
          query: 'process_cpu:cpu:nanoseconds:cpu:nanoseconds',
          value: 'process_cpu:cpu:nanoseconds:cpu:nanoseconds',
          text: 'CPU',
        }),
      ],
    }),
  });
  return { panel, menu, root, timeRange, service, runner, data, frame, controller };
}

describe('notebook chart capture', () => {
  const originalPermissions = config.bootData.user.permissions;
  beforeEach(() => {
    config.bootData.user.permissions = { 'notebooks:create': true };
  });
  afterEach(() => {
    config.bootData.user.permissions = originalPermissions;
  });

  it('declares the exact v2 host dependency', () => {
    expect(pluginJson.dependencies.extensions.exposedComponents).toContain(ADD_TO_NOTEBOOK_COMPONENT_ID);
  });

  it('snapshots the resolved Pyroscope chart on click and replaces static legend overrides', () => {
    const { menu, root, service, timeRange, runner } = setup();
    service.changeValueTo('payments');
    const received = jest.fn();
    root.subscribeToEvent(EventOpenAddToNotebook, received);
    menu
      .buildMenuItems()
      .find((item) => item.text === 'Add to notebook')
      ?.onClick?.({} as MouseEvent);
    expect(received).toHaveBeenCalledTimes(1);
    const capture = received.mock.calls[0][0].payload;
    const datasource = { uid: 'pyroscope-production', type: 'grafana-pyroscope-datasource' };
    expect(capture.panel.title).toBe('payments · CPU time consumed · region · environment="production"');
    expect(capture.panel.datasource).toEqual(datasource);
    expect(capture.panel.type).toBe('timeseries');
    expect(capture.panel.targets).toEqual([
      {
        refId: 'A',
        datasource,
        queryType: 'metrics',
        profileTypeId: 'process_cpu:cpu:nanoseconds:cpu:nanoseconds',
        labelSelector: '{service_name="payments",environment="production"}',
        groupBy: ['region'],
        limit: 20,
      },
    ]);
    expect(capture.panel.fieldConfig).toEqual({
      defaults: { min: 0 },
      overrides: [
        {
          matcher: { id: 'byRegexp', options: '/^cpu$/' },
          properties: [{ id: 'displayName', value: '(no value)' }],
        },
      ],
    });
    expect(capture.panel.options.legend.calcs).toEqual(['mean', 'max']);
    expect(capture.capturedTimeRange).toEqual({
      from: 'now-1h',
      to: 'now',
      timeZone: 'America/Los_Angeles',
      fiscalYearStartMonth: 3,
    });
    service.changeValueTo('different');
    runner.state.queries[0].groupBy.push('changed');
    timeRange.setState({ from: 'now-24h' });
    expect(capture.panel.targets[0].groupBy).toEqual(['region']);
    expect(capture.panel.targets[0].labelSelector).toContain('payments');
    expect(capture.capturedTimeRange.from).toBe('now-1h');
  });

  it('distinguishes filtered charts even when their source titles match', () => {
    const { panel, runner } = setup();
    const target = runner.state.queries[0];
    runner.setState({
      queries: [{ ...target, groupBy: [], labelSelector: '{service_name="checkout",region=~"us,eu"}' }],
    });
    expect(buildNotebookCapture(panel)?.panel.title).toBe('checkout · CPU time consumed · region=~"us,eu"');
  });

  it('does not offer stale data while the next query is running, before Grafana reports loading', () => {
    const { menu, runner, controller, root } = setup();
    const action = () => menu.buildMenuItems().find((item) => item.text === 'Add to notebook');
    const received = jest.fn();
    root.subscribeToEvent(EventOpenAddToNotebook, received);
    const before = action();
    expect(before).toBeDefined();
    const entry = { type: 'data', origin: runner };
    controller.queryStarted(entry);
    expect(action()).toBeUndefined();
    before?.onClick?.({} as MouseEvent);
    expect(received).not.toHaveBeenCalled();
    controller.queryCompleted(entry);
    expect(action()).toBeDefined();
  });

  it('keeps the metric name for ungrouped charts', () => {
    const { panel, runner } = setup();
    runner.setState({ queries: [{ ...runner.state.queries[0], groupBy: [] }] });
    expect(buildNotebookCapture(panel)?.panel.fieldConfig?.overrides).toEqual([]);
  });

  it('uses a dynamic total for instant profiles', () => {
    const { panel, frame } = setup();
    frame.meta = {};
    expect(buildNotebookCapture(panel)?.panel.options?.legend).toMatchObject({ calcs: ['sum', 'max'] });
  });

  it('hides the menu action for incomplete results and rechecks on click', () => {
    const { menu, data, root, frame } = setup();
    const received = jest.fn();
    root.subscribeToEvent(EventOpenAddToNotebook, received);
    const action = () => menu.buildMenuItems().find((item) => item.text === 'Add to notebook');
    const item = action();
    expect(item).toBeDefined();
    const result = data.state.data!;
    for (const change of [
      { state: LoadingState.Loading },
      { state: LoadingState.Error },
      { series: [] },
      { series: [{ ...frame, refId: 'highlightedSeries' }] },
    ]) {
      data.setState({ data: { ...result, ...change } });
      expect(action()).toBeUndefined();
      item?.onClick?.({} as MouseEvent);
    }
    expect(received).not.toHaveBeenCalled();
    data.setState({ data: result });
    expect(action()).toBeDefined();
  });

  it('preserves absolute raw time as ISO plus source timezone', () => {
    const { panel, timeRange } = setup();
    timeRange.setState({
      value: {
        ...timeRange.state.value,
        raw: { from: dateTime('2026-10-05T08:00:00Z'), to: dateTime('2026-10-05T09:00:00Z') },
      },
    });
    expect(buildNotebookCapture(panel)!.capturedTimeRange).toMatchObject({
      from: '2026-10-05T08:00:00.000Z',
      to: '2026-10-05T09:00:00.000Z',
      timeZone: 'America/Los_Angeles',
    });
  });

  it('normalizes absolute string bounds to ISO with the same source timezone', () => {
    const { panel, root } = setup();
    root.setState({
      $timeRange: new SceneTimeRange({
        from: '2026-10-05T01:00:00-07:00',
        to: '2026-10-05T02:00:00-07:00',
        timeZone: 'America/Los_Angeles',
      }),
    });
    expect(buildNotebookCapture(panel)!.capturedTimeRange).toMatchObject({
      from: '2026-10-05T08:00:00.000Z',
      to: '2026-10-05T09:00:00.000Z',
      timeZone: 'America/Los_Angeles',
    });
  });

  it('hides capture when the Pyroscope source or query contains unresolved variables', () => {
    const { panel, runner } = setup();
    const query = runner.state.queries[0];
    runner.setState({ queries: [{ ...query, labelSelector: '{service_name="${missing}"}' }] });
    expect(buildNotebookCapture(panel)).toBeUndefined();
    runner.setState({ queries: [query], datasource: { ...runner.state.datasource, uid: '$missing' } });
    expect(buildNotebookCapture(panel)).toBeUndefined();
  });

  it('hides without extension/permissions, allows write OR create, rechecks permission on click', () => {
    const { menu, root } = setup();
    const hasItem = () => menu.buildMenuItems().some((item) => item.text === 'Add to notebook');
    menu.setState({ includeAddToNotebook: false });
    expect(hasItem()).toBe(false);
    menu.setState({ includeAddToNotebook: true });
    config.bootData.user.permissions = {};
    expect(hasItem()).toBe(false);
    config.bootData.user.permissions = { 'notebooks:write': true };
    expect(hasItem()).toBe(true);
    const item = menu.buildMenuItems().find((item) => item.text === 'Add to notebook');
    const received = jest.fn();
    root.subscribeToEvent(EventOpenAddToNotebook, received);
    config.bootData.user.permissions = {};
    item?.onClick?.({} as MouseEvent);
    expect(received).not.toHaveBeenCalled();
  });

  it('excludes flamegraphs, missing datasource and multiple/unsupported queries', () => {
    const { panel, runner, menu } = setup();
    panel.setState({ pluginId: 'flamegraph' });
    expect(buildNotebookCapture(panel)).toBeUndefined();
    panel.setState({ pluginId: 'timeseries' });
    const originalQuery = runner.state.queries[0];
    runner.setState({ queries: [originalQuery, { ...originalQuery, refId: 'B' }] });
    expect(buildNotebookCapture(panel)).toBeUndefined();
    expect(menu.buildMenuItems().some((item) => item.text === 'Add to notebook')).toBe(false);
    runner.setState({ queries: [originalQuery] });
    runner.setState({ datasource: undefined });
    expect(buildNotebookCapture(panel)).toBeUndefined();
    runner.setState({ datasource: { uid: 'pyroscope' }, queries: [{ refId: 'A', queryType: 'profile' }] });
    expect(buildNotebookCapture(panel)).toBeUndefined();
  });
});
