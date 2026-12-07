import { DataFrame, FieldType, LoadingState, toDataFrame } from '@grafana/data';
import { EmbeddedScene, SceneDataNode, SceneDataTransformer } from '@grafana/scenes';

import { EventTimeseriesDataReceived } from '../../../domain/events/EventTimeseriesDataReceived';
import { addRefId, addStats } from '../../SceneByVariableRepeaterGrid/infrastructure/data-transformations';
import { PanelType } from '../../SceneByVariableRepeaterGrid/components/ScenePanelTypeSwitcher';
import { GridItemData } from '../../SceneByVariableRepeaterGrid/types/GridItemData';
import { SceneLabelValuesTimeseries } from '../SceneLabelValuesTimeseries';

jest.mock('../../SceneExploreServiceFlameGraph/SceneExploreServiceFlameGraph', () => {
  const { SceneObjectBase } = jest.requireActual('@grafana/scenes');
  return {
    SceneExploreServiceFlameGraph: class SceneExploreServiceFlameGraph extends SceneObjectBase {
      constructor() {
        super({});
      }
    },
  };
});

function makeCpuFrame(values: number[]): DataFrame {
  return toDataFrame({
    name: 'series',
    refId: 'A',
    meta: {
      preferredVisualisationType: 'graph',
      custom: { rateCalculated: true },
    },
    fields: [
      { name: 'time', type: FieldType.time, values: values.map((_, i) => (i + 1) * 15_000) },
      { name: 'cpu', type: FieldType.number, config: { unit: 'cores' }, values },
    ],
  });
}

describe('SceneLabelValuesTimeseries streaming updates', () => {
  it('recomputes legend overrides and publishes streaming events as windows append to the same series', () => {
    const source = new SceneDataNode({
      data: {
        state: LoadingState.Loading,
        series: [],
        timeRange: {} as any,
      },
    });
    const transformer = new SceneDataTransformer({
      $data: source,
      transformations: [addRefId, addStats],
    });

    const item: GridItemData = {
      index: 0,
      value: 'api',
      label: 'CPU',
      panelType: PanelType.TIMESERIES,
      queryRunnerParams: {},
    };

    const panel = new SceneLabelValuesTimeseries({
      item,
      headerActions: () => [],
      data: transformer,
    });

    const scene = new EmbeddedScene({ body: panel });
    const receivedEvents: Array<{ streaming?: boolean; count: number }> = [];
    scene.subscribeToEvent(EventTimeseriesDataReceived, (e) => {
      receivedEvents.push({
        streaming: e.payload.streaming,
        count: e.payload.series?.[0]?.fields[1]?.values.length ?? 0,
      });
    });

    const deactivateScene = scene.activate();
    const deactivateTransformer = transformer.activate();
    const deactivatePanel = panel.activate();

    // Window 1: 1 point (2 cores)
    source.setState({
      data: {
        state: LoadingState.Streaming,
        series: [makeCpuFrame([2])],
        timeRange: {} as any,
      },
    });

    const firstOverride = panel.state.body.state.fieldConfig.overrides[0]?.properties.find(
      (p) => p.id === 'displayName'
    )?.value;
    expect(firstOverride).toBe('avg cpu = 2 cores / max = 2 cores');

    // Window 2: same single series, now 2 points ([1, 3] -> avg 2, max 3)
    source.setState({
      data: {
        state: LoadingState.Streaming,
        series: [makeCpuFrame([1, 3])],
        timeRange: {} as any,
      },
    });

    const secondOverride = panel.state.body.state.fieldConfig.overrides[0]?.properties.find(
      (p) => p.id === 'displayName'
    )?.value;
    expect(secondOverride).toBe('avg cpu = 2 cores / max = 3 cores');

    // Done: final emission
    source.setState({
      data: {
        state: LoadingState.Done,
        series: [makeCpuFrame([1, 3, 5])],
        timeRange: {} as any,
      },
    });

    const finalOverride = panel.state.body.state.fieldConfig.overrides[0]?.properties.find(
      (p) => p.id === 'displayName'
    )?.value;
    expect(finalOverride).toBe('avg cpu = 3 cores / max = 5 cores');

    expect(receivedEvents).toEqual([
      { streaming: true, count: 1 },
      { streaming: true, count: 2 },
      { streaming: undefined, count: 3 },
    ]);

    deactivatePanel();
    deactivateTransformer();
    deactivateScene();
  });
});
