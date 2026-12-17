import { PanelMenuItem, toIconName } from '@grafana/data';
import { t } from '@grafana/i18n';
import { reportInteraction, usePluginComponent } from '@grafana/runtime';
import {
  SceneComponentProps,
  SceneDataQuery,
  sceneGraph,
  SceneObject,
  SceneObjectBase,
  SceneObjectState,
  SceneQueryRunner,
  VizPanel,
  VizPanelMenu,
  VizPanelState,
} from '@grafana/scenes';
import { ScaleDistribution, ScaleDistributionConfig } from '@grafana/schema';
import React, { useEffect } from 'react';

import {
  ADD_TO_DASHBOARD_COMPONENT_ID,
  EventOpenAddToDashboard,
  getPanelData,
} from '../../domain/actions/addToDashboard';
import {
  buildNotebookCapture,
  canAddToNotebook,
  canCapturePanel,
  EventOpenAddToNotebook,
  getAddToNotebookLabel,
} from '../../domain/actions/addToNotebook';
import { useNotebookForm } from '../../domain/actions/AddToNotebookModal';
import { FavAction } from '../../domain/actions/FavAction';
import { isExplorationEmbedded } from '../../domain/isExplorationEmbedded';
import { SelectAction } from '../../domain/actions/SelectAction';
import { getExploreUrl } from '../../helpers/getExploreUrl';
import { TimeSeriesQuery } from '../../infrastructure/timeseries/buildTimeSeriesQueryRunner';
import { SceneLabelValuesTimeseries } from './SceneLabelValuesTimeseries';

/**
 * Divider rows must use distinct non-empty `text` values because `VizPanelMenu` keys list children
 * from `text`, and multiple `text: ''` dividers produce duplicate React keys. Use explicit sentinel
 * values instead of zero-width Unicode characters so the behavior is easier to understand and less
 * fragile if the menu implementation changes.
 */
const MENU_DIVIDER_AFTER_EXEMPLARS = 'divider-after-exemplars';
const MENU_DIVIDER_BEFORE_ACTIONS = 'divider-before-actions';
const ACTIONS_IN_PANEL_MENU = new Set(['view-profiles', 'view-labels']);

export function moveSelectActionsToMenu(actions: VizPanelState['headerActions'] = []) {
  const headerActions: SceneObject[] = [];
  const selectActions: SelectAction[] = [];

  for (const action of actions as SceneObject[]) {
    if (action instanceof SelectAction && ACTIONS_IN_PANEL_MENU.has(action.state.type)) {
      selectActions.push(action);
    } else {
      headerActions.push(action);
    }
  }

  return { headerActions, selectActions };
}

interface SceneTimeseriesMenuState extends SceneObjectState {
  items?: PanelMenuItem[];
  scaleType?: ScaleDistribution;
  showExemplars?: boolean; // undefined means that the Exemplars button is not shown in the menu. Otherwise, it's shown and the value is the current state of the Exemplars button.
  includeAddToDashboard?: boolean;
  includeAddToNotebook?: boolean;
  selectAction?: SelectAction;
  selectActions?: SelectAction[];
  favAction?: FavAction;
}

export class SceneTimeseriesMenu extends SceneObjectBase<SceneTimeseriesMenuState> {
  constructor(state: SceneTimeseriesMenuState) {
    super({
      scaleType: ScaleDistribution.Linear,
      ...state,
    });

    this.addActivationHandler(this.onActivate.bind(this));
  }

  onActivate() {
    const includeAddToDashboard = this.state.includeAddToDashboard ?? false;
    this.setState({ includeAddToDashboard, items: this.buildMenuItems(includeAddToDashboard) });
  }

  buildMenuItems(includeAddOverride?: boolean): PanelMenuItem[] {
    const { scaleType, showExemplars } = this.state;
    const includeAddToDashboard = includeAddOverride ?? this.state.includeAddToDashboard ?? false;

    const scaleTypes = [
      {
        text: t('timeseries.menu.scale-linear', 'Linear'),
        scaleDistribution: { type: ScaleDistribution.Linear },
      },
      {
        text: t('timeseries.menu.scale-log2', 'Log2'),
        scaleDistribution: { type: ScaleDistribution.Log, log: 2 },
      },
    ];

    const menuItems: PanelMenuItem[] = [
      {
        text: t('timeseries.menu.scale-type', 'Scale type'),
        type: 'group',
        subMenu: scaleTypes.map((option) => ({
          text: `${scaleType === option.scaleDistribution.type ? '✔ ' : ''}${option.text}`,
          onClick: () => this.onClickScaleOption(option),
        })),
      },
      {
        type: 'divider',
        text: MENU_DIVIDER_BEFORE_ACTIONS,
      },
      ...this.buildSelectActionItems(),
      {
        iconClassName: 'compass',
        text: t('timeseries.menu.open-in-explore', 'Open in Explore'),
        onClick: () => this.onClickExplore(),
      },
    ];

    if (includeAddToDashboard) {
      menuItems.push({
        iconClassName: 'apps',
        text: t('timeseries.menu.add-to-dashboard', 'Add to dashboard'),
        onClick: () => this.onClickAddToDashboard(),
      });
    }

    if (
      this.state.includeAddToNotebook &&
      canAddToNotebook() &&
      this.parent instanceof VizPanel &&
      canCapturePanel(this.parent)
    ) {
      menuItems.push({
        iconClassName: toIconName('gf-notebook') ?? 'book',
        text: getAddToNotebookLabel(),
        onClick: () => this.onClickAddToNotebook(),
      });
    }

    menuItems.push(...this.buildFavActionItems());

    if (showExemplars !== undefined) {
      menuItems.unshift(
        {
          iconClassName: showExemplars ? 'eye' : 'eye-slash',
          text: t('timeseries.menu.exemplars', 'Exemplars'),
          onClick: () => this.onClickToggleExemplars(),
        },
        {
          type: 'divider',
          text: MENU_DIVIDER_AFTER_EXEMPLARS,
        }
      );
    }

    return menuItems;
  }

  private buildSelectActionItems(): PanelMenuItem[] {
    const { selectActions, selectAction } = this.state;
    const actions = [...(selectActions ?? [])];
    if (selectAction) {
      actions.push(selectAction);
    }

    return actions.map((action) => ({
      iconClassName: action.state.icon,
      text: action.state.label ?? action.state.ariaLabel ?? t('timeseries.menu.labels', 'Labels'),
      onClick: action.onClick,
    }));
  }

  private buildFavActionItems(): PanelMenuItem[] {
    const { favAction } = this.state;
    if (!favAction || isExplorationEmbedded(this)) {
      return [];
    }

    return [
      {
        iconClassName: favAction.state.isFav ? 'favorite' : 'star',
        text: favAction.state.isFav ? t('actions.fav.unfavorite', 'Unfavorite') : t('actions.fav.favorite', 'Favorite'),
        onClick: () => {
          favAction.onClick();
          this.setState({ items: this.buildMenuItems() });
        },
      },
    ];
  }

  private onClickToggleExemplars() {
    const newShowExemplars = !this.state.showExemplars;

    reportInteraction('g_pyroscope_app_exemplars_toggled', {
      showExemplars: newShowExemplars,
    });

    this.setState({
      showExemplars: newShowExemplars,
      items: this.buildMenuItems(),
    });

    const timeseries = sceneGraph.getAncestor(this, SceneLabelValuesTimeseries);
    timeseries.handleExemplarToggleChange(newShowExemplars);
  }

  onClickScaleOption(option: PanelMenuItem & { scaleDistribution: ScaleDistributionConfig }) {
    const { scaleDistribution, text } = option;

    reportInteraction('g_pyroscope_app_timeseries_scale_changed', { scale: scaleDistribution.type });

    const timeseries = sceneGraph.getAncestor(this, SceneLabelValuesTimeseries);

    timeseries.changeScale(scaleDistribution, text);

    this.setState({
      scaleType: scaleDistribution.type,
      items: this.buildMenuItems(),
    });
  }

  private onClickAddToDashboard() {
    const vizPanel = sceneGraph.findObject(this, (o) => o instanceof VizPanel);
    if (!(vizPanel instanceof VizPanel)) {
      return;
    }
    this.publishEvent(new EventOpenAddToDashboard({ panelData: getPanelData(vizPanel) }), true);
  }

  private onClickAddToNotebook() {
    if (!this.state.includeAddToNotebook || !canAddToNotebook() || !(this.parent instanceof VizPanel)) {
      return;
    }
    const capture = buildNotebookCapture(this.parent);
    if (capture) {
      this.publishEvent(new EventOpenAddToNotebook(capture), true);
    }
  }

  onClickExplore() {
    reportInteraction('g_pyroscope_app_open_in_explore_clicked');

    const rawTimeRange = sceneGraph.getTimeRange(this).state.value.raw;
    const query = this.getInterpolatedQuery();
    const datasource = sceneGraph.interpolate(this, '${dataSource}');

    const exploreUrl = getExploreUrl(rawTimeRange, query, datasource);

    window.open(exploreUrl, '_blank');
  }

  getInterpolatedQuery() {
    const timeseries = sceneGraph.getAncestor(this, SceneLabelValuesTimeseries);
    const queryRunner = timeseries.state.body.state.$data?.state.$data as SceneQueryRunner;
    const nonInterpolatedQuery = queryRunner?.state.queries[0] as SceneDataQuery;

    return Object.entries(nonInterpolatedQuery)
      .map(([key, value]) => [key, typeof value === 'string' ? sceneGraph.interpolate(this, value) : value])
      .reduce(
        (acc, [key, value]) => ({
          ...acc,
          [key]: value,
        }),
        {}
      ) as TimeSeriesQuery;
  }

  static Component({ model }: SceneComponentProps<SceneTimeseriesMenu>) {
    const NotebookForm = useNotebookForm();
    const { component: addToDashboardForm, isLoading: isLoadingAddToDashboardForm } =
      usePluginComponent(ADD_TO_DASHBOARD_COMPONENT_ID);

    useEffect(() => {
      if (isLoadingAddToDashboardForm) {
        return;
      }
      const includeAdd = Boolean(addToDashboardForm);
      if (model.state.includeAddToDashboard === includeAdd) {
        return;
      }
      model.setState({
        includeAddToDashboard: includeAdd,
        items: model.buildMenuItems(includeAdd),
      });
    }, [model, isLoadingAddToDashboardForm, addToDashboardForm]);

    useEffect(() => {
      model.setState({ includeAddToNotebook: Boolean(NotebookForm) });
      const refresh = () => model.setState({ items: model.buildMenuItems() });
      refresh();
      if (!NotebookForm || !(model.parent instanceof VizPanel)) {
        return;
      }
      const data = model.parent.state.$data?.subscribeToState(refresh);
      const controller = sceneGraph.getQueryController(model)?.subscribeToState(refresh);
      return () => {
        data?.unsubscribe();
        controller?.unsubscribe();
      };
    }, [model, NotebookForm]);

    return <VizPanelMenu.Component model={model as unknown as VizPanelMenu} />;
  }
}
