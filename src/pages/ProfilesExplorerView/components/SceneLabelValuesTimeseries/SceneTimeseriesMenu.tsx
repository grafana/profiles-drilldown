import { PanelMenuItem } from '@grafana/data';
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
import { reportInteraction as reportTrackedInteraction } from '@shared/domain/reportInteraction';
import React, { useEffect } from 'react';

import {
  ADD_TO_DASHBOARD_COMPONENT_ID,
  EventOpenAddToDashboard,
  getPanelData,
} from '../../domain/actions/addToDashboard';
import { FavAction } from '../../domain/actions/FavAction';
import {
  ATTACH_TO_INCIDENT_COMPONENT_ID,
  DECLARE_INCIDENT_COMPONENT_ID,
  EventIrmAction,
  getIrmInvestigationContext,
  openDeclareIncident,
} from '../../domain/actions/IrmIncidentModal';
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

function menuItemVisible(isLoading: boolean, current = false, available: boolean): boolean {
  if (isLoading) {
    return current;
  }
  return available;
}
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

interface PluginMenuAvailability {
  addToDashboard: { available: boolean; isLoading: boolean };
  attachIncident: { available: boolean; isLoading: boolean };
  declareIncident: { available: boolean; isLoading: boolean };
}

interface MenuItemFlags {
  includeAddToDashboard?: boolean;
  includeAttachIncident?: boolean;
  includeDeclareIncident?: boolean;
}

interface SceneTimeseriesMenuState extends SceneObjectState, MenuItemFlags {
  items?: PanelMenuItem[];
  scaleType?: ScaleDistribution;
  showExemplars?: boolean; // undefined means that the Exemplars button is not shown in the menu. Otherwise, it's shown and the value is the current state of the Exemplars button.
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
    const flags = {
      includeAddToDashboard: this.state.includeAddToDashboard ?? false,
      includeAttachIncident: this.state.includeAttachIncident ?? false,
      includeDeclareIncident: this.state.includeDeclareIncident ?? false,
    };
    this.setState({ ...flags, items: this.buildMenuItems(flags) });
  }

  syncPluginMenuItems({ addToDashboard, attachIncident, declareIncident }: PluginMenuAvailability) {
    const flags = {
      includeAddToDashboard: menuItemVisible(
        addToDashboard.isLoading,
        this.state.includeAddToDashboard,
        addToDashboard.available
      ),
      includeAttachIncident: menuItemVisible(
        attachIncident.isLoading,
        this.state.includeAttachIncident,
        attachIncident.available
      ),
      includeDeclareIncident: menuItemVisible(
        declareIncident.isLoading,
        this.state.includeDeclareIncident,
        declareIncident.available
      ),
    };

    if (
      this.state.includeAddToDashboard === flags.includeAddToDashboard &&
      this.state.includeAttachIncident === flags.includeAttachIncident &&
      this.state.includeDeclareIncident === flags.includeDeclareIncident
    ) {
      return;
    }

    this.setState({ ...flags, items: this.buildMenuItems(flags) });
  }

  buildMenuItems(overrides?: MenuItemFlags): PanelMenuItem[] {
    const { scaleType, showExemplars } = this.state;
    const includeAddToDashboard = overrides?.includeAddToDashboard ?? this.state.includeAddToDashboard ?? false;
    const includeAttachIncident = overrides?.includeAttachIncident ?? this.state.includeAttachIncident ?? false;
    const includeDeclareIncident = overrides?.includeDeclareIncident ?? this.state.includeDeclareIncident ?? false;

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

    if (includeAttachIncident) {
      menuItems.push({
        iconClassName: 'fire',
        text: t('irm.attach', 'Attach to incident'),
        onClick: () => this.onClickAttach(),
      });
    }
    if (includeDeclareIncident) {
      menuItems.push({
        iconClassName: 'fire',
        text: t('irm.declare', 'Declare incident'),
        onClick: () => this.onClickDeclare(),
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
    if (!favAction) {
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

  private onClickAttach() {
    reportTrackedInteraction('g_pyroscope_app_irm_attach_to_incident_clicked');
    this.publishEvent(new EventIrmAction(getIrmInvestigationContext()), true);
  }

  private onClickDeclare() {
    reportTrackedInteraction('g_pyroscope_app_irm_declare_incident_clicked');
    openDeclareIncident(getIrmInvestigationContext());
  }

  private onClickAddToDashboard() {
    const vizPanel = sceneGraph.findObject(this, (o) => o instanceof VizPanel);
    if (!(vizPanel instanceof VizPanel)) {
      return;
    }
    this.publishEvent(new EventOpenAddToDashboard({ panelData: getPanelData(vizPanel) }), true);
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
    const { component: addToDashboardForm, isLoading: isLoadingAddToDashboardForm } =
      usePluginComponent(ADD_TO_DASHBOARD_COMPONENT_ID);
    const { component: AttachIncidentComponent, isLoading: isLoadingAttachIncident } = usePluginComponent(
      ATTACH_TO_INCIDENT_COMPONENT_ID
    );
    const { component: DeclareIncidentComponent, isLoading: isLoadingDeclareIncident } =
      usePluginComponent(DECLARE_INCIDENT_COMPONENT_ID);

    useEffect(() => {
      model.syncPluginMenuItems({
        addToDashboard: { isLoading: isLoadingAddToDashboardForm, available: Boolean(addToDashboardForm) },
        attachIncident: { isLoading: isLoadingAttachIncident, available: Boolean(AttachIncidentComponent) },
        declareIncident: { isLoading: isLoadingDeclareIncident, available: Boolean(DeclareIncidentComponent) },
      });
    }, [
      model,
      isLoadingAddToDashboardForm,
      addToDashboardForm,
      isLoadingAttachIncident,
      AttachIncidentComponent,
      isLoadingDeclareIncident,
      DeclareIncidentComponent,
    ]);

    return <VizPanelMenu.Component model={model as unknown as VizPanelMenu} />;
  }
}
