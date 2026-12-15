import { sceneGraph } from '@grafana/scenes';

import { EventIrmAction, type IrmInvestigationContext } from '../../../domain/actions/IrmIncidentModal';
import { SceneExploreServiceFlameGraph } from '../../SceneExploreServiceFlameGraph/SceneExploreServiceFlameGraph';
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

  it('opens and clears an IRM action from the panel menu event', () => {
    const explorer = new SceneProfilesExplorer({ initialDS: 'test-ds-uid' });
    const subscription = explorer.subscribeToEvents();
    const context: IrmInvestigationContext = {
      url: 'https://grafana.example/investigation?from=1&to=2',
      caption: 'Profiles Drilldown investigation',
    };

    explorer.publishEvent(new EventIrmAction(context), true);

    expect(explorer.state.irmAction).toEqual(context);

    explorer.hideIrmAction();

    expect(explorer.state.irmAction).toBeUndefined();
    subscription.unsubscribe();
  });
});
