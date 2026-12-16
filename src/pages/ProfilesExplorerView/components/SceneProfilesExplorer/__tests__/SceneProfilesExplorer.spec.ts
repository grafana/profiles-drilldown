import { sceneGraph, SplitLayout } from '@grafana/scenes';

import { ServiceNameVariable } from '../../../domain/variables/ServiceNameVariable/ServiceNameVariable';
import { SceneExploreAllServices } from '../../SceneExploreAllServices/SceneExploreAllServices';
import { SceneExploreFavorites } from '../../SceneExploreFavorites/SceneExploreFavorites';
import { SceneExploreServiceFlameGraph } from '../../SceneExploreServiceFlameGraph/SceneExploreServiceFlameGraph';
import { SceneExploreServiceProfileTypes } from '../../SceneExploreServiceProfileTypes/SceneExploreServiceProfileTypes';
import { ExplorationType, SceneProfilesExplorer } from '../SceneProfilesExplorer';

jest.mock('../../SceneExploreDiffFlameGraph/SceneExploreDiffFlameGraph', () => {
  const { SceneObjectBase } = jest.requireActual('@grafana/scenes');

  return {
    SceneExploreDiffFlameGraph: class SceneExploreDiffFlameGraph extends SceneObjectBase {
      constructor() {
        super({});
      }
    },
  };
});
jest.mock('../../SceneExploreServiceFlameGraph/SceneFlameGraph', () => {
  const { SceneObjectBase } = jest.requireActual('@grafana/scenes');

  return {
    SceneFlameGraph: class SceneFlameGraph extends SceneObjectBase {
      constructor() {
        super({});
      }
    },
  };
});

jest.mock('@shared/infrastructure/featureFlags/featureFlags', () => ({
  getKgAnnotationsInPyroscopeFromOpenFeature: () => false,
}));

describe('SceneProfilesExplorer', () => {
  it('syncs span heatmap URL state without rebuilding the flame graph scene', () => {
    const explorer = new SceneProfilesExplorer({ initialDS: 'test-ds-uid' });
    const buildBodyScene = explorer.buildBodyScene(ExplorationType.FLAME_GRAPH);
    explorer.setState({ explorationType: ExplorationType.FLAME_GRAPH, body: buildBodyScene });

    const flameGraph = sceneGraph.findObject(explorer, (scene) => scene instanceof SceneExploreServiceFlameGraph);
    if (!(flameGraph instanceof SceneExploreServiceFlameGraph)) {
      throw new Error('Flame graph scene was not found');
    }

    const syncSpanHeatmapFromUrl = jest.spyOn(flameGraph, 'syncSpanHeatmapFromUrl').mockImplementation();
    const setExplorationType = jest.spyOn(explorer, 'setExplorationType');

    explorer.updateFromUrl({ showSpanHeatmap: 'true' });

    expect(syncSpanHeatmapFromUrl).toHaveBeenCalledWith(true);
    expect(setExplorationType).not.toHaveBeenCalled();
    expect(explorer.state.body).toBe(buildBodyScene);
  });

  it('opens the embedded flame graph without leaving the selected service view', () => {
    const explorer = new SceneProfilesExplorer({
      initialDS: 'test-ds-uid',
      initialFilters: [{ key: 'service_name', operator: '=', value: 'checkout' }],
    });
    const setExplorationType = jest.spyOn(explorer, 'setExplorationType').mockImplementation(({ type }) => {
      explorer.setState({
        explorationType: type,
        body: (explorer.state.body ?? {}) as NonNullable<SceneProfilesExplorer['state']['body']>,
      });
    });

    explorer.updateFromUrl({});
    explorer.updateFromUrl({ explorationType: ExplorationType.FLAME_GRAPH });
    explorer.updateFromUrl({ showSpanHeatmap: 'false' });

    expect(setExplorationType).toHaveBeenCalledTimes(2);
    expect(setExplorationType).toHaveBeenNthCalledWith(1, {
      type: ExplorationType.LABELS,
      comesFromUserAction: false,
    });
    expect(setExplorationType).toHaveBeenNthCalledWith(2, {
      type: ExplorationType.FLAME_GRAPH,
      comesFromUserAction: false,
    });
    expect(explorer.state.explorationType).toBe(ExplorationType.FLAME_GRAPH);
  });

  it('keeps the Favorites exploration type in standalone Drilldown', () => {
    const explorer = new SceneProfilesExplorer({ initialDS: 'test-ds-uid' });

    expect(SceneProfilesExplorer.getExplorationTypeOptions().map((option) => option.value)).toContain(
      ExplorationType.FAVORITES
    );

    explorer.updateFromUrl({ explorationType: ExplorationType.FAVORITES });

    expect(explorer.state.explorationType).toBe(ExplorationType.FAVORITES);
    expect(primaryScene(explorer)).toBeInstanceOf(SceneExploreFavorites);
  });

  it('hides Favorites when Drilldown is embedded', () => {
    const explorer = new SceneProfilesExplorer({ initialDS: 'test-ds-uid', isEmbedded: true });

    expect(SceneProfilesExplorer.getExplorationTypeOptions(true).map((option) => option.value)).not.toContain(
      ExplorationType.FAVORITES
    );

    explorer.updateFromUrl({ explorationType: ExplorationType.FAVORITES });

    expect(explorer.state.explorationType).toBe(ExplorationType.PROFILE_TYPES);
    expect(primaryScene(explorer)).toBeInstanceOf(SceneExploreServiceProfileTypes);
  });

  it('keeps All services in standalone Drilldown', () => {
    const explorer = new SceneProfilesExplorer({ initialDS: 'test-ds-uid' });

    expect(SceneProfilesExplorer.getExplorationTypeOptions().map((option) => option.value)).toContain(
      ExplorationType.ALL_SERVICES
    );

    explorer.updateFromUrl({ explorationType: ExplorationType.ALL_SERVICES });

    expect(explorer.state.explorationType).toBe(ExplorationType.ALL_SERVICES);
    expect(primaryScene(explorer)).toBeInstanceOf(SceneExploreAllServices);
  });

  it('hides All services when Drilldown is embedded and keeps the selected service', () => {
    const explorer = new SceneProfilesExplorer({ initialDS: 'test-ds-uid', isEmbedded: true });
    const serviceName = sceneGraph.findByKeyAndType(explorer, 'serviceName', ServiceNameVariable);
    serviceName.setState({ value: 'checkout' });

    expect(SceneProfilesExplorer.getExplorationTypeOptions(true).map((option) => option.value)).not.toContain(
      ExplorationType.ALL_SERVICES
    );

    explorer.updateFromUrl({ explorationType: ExplorationType.ALL_SERVICES });

    expect(explorer.state.explorationType).toBe(ExplorationType.PROFILE_TYPES);
    expect(primaryScene(explorer)).toBeInstanceOf(SceneExploreServiceProfileTypes);
    expect(serviceName.state.value).toBe('checkout');
  });
});

function primaryScene(explorer: SceneProfilesExplorer) {
  const body = explorer.state.body;
  if (!(body instanceof SplitLayout)) {
    throw new Error('Expected a split layout body');
  }

  return body.state.primary;
}
