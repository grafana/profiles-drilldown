import { css, cx } from '@emotion/css';
import { AdHocVariableFilter, GrafanaTheme2 } from '@grafana/data';
import { t } from '@grafana/i18n';
import { locationService } from '@grafana/runtime';
import {
  EmbeddedSceneState,
  SceneComponentProps,
  sceneGraph,
  SceneObject,
  SceneObjectBase,
  SceneObjectUrlSyncConfig,
  SceneObjectUrlValues,
  SceneRefreshPicker,
  SceneTimePicker,
  SceneTimeRange,
  sceneUtils,
  SceneVariableSet,
  SplitLayout,
} from '@grafana/scenes';
import { useStyles2 } from '@grafana/ui';
import { LoadSearchScene } from '@shared/components/SavedSearches/LoadSearchScene';
import { displayError } from '@shared/domain/displayStatus';
import { prepareHistoryEntry } from '@shared/domain/prepareHistoryEntry';
import { reportInteraction } from '@shared/domain/reportInteraction';
import { DataSourceUidProvider } from '@shared/infrastructure/datasource/DataSourceUidContext';
import { getKgAnnotationsInPyroscopeFromOpenFeature } from '@shared/infrastructure/featureFlags/featureFlags';
import { ensureOpenFeaturePluginInitialized } from '@shared/infrastructure/featureFlags/openFeature';
import {
  DrilldownQuerySession,
  QuerySessionProvider,
  registerQuerySession,
} from '@shared/infrastructure/query-session/DrilldownQuerySession';
import { DomainHookReturnValue } from '@shared/types/DomainHookReturnValue';
import { PluginHeaderToolbar } from '@shared/ui/PluginHeaderToolbar';
import React, { useState } from 'react';

import { setupKeyboardShortcuts } from '../../../../services/keyboardShortcuts';
import { SceneExploreAllServices } from '../../components/SceneExploreAllServices/SceneExploreAllServices';
import { SceneExploreFavorites } from '../../components/SceneExploreFavorites/SceneExploreFavorites';
import { SceneExploreServiceLabels } from '../../components/SceneExploreServiceLabels/SceneExploreServiceLabels';
import { SceneExploreServiceProfileTypes } from '../../components/SceneExploreServiceProfileTypes/SceneExploreServiceProfileTypes';
import { EventOpenAddToDashboard, type PanelDataRequestPayload } from '../../domain/actions/addToDashboard';
import { AddToDashboardModal } from '../../domain/actions/AddToDashboardModal';
import { getDefaultTimeRange } from '../../domain/buildTimeRange';
import { EventViewDiffFlameGraph } from '../../domain/events/EventViewDiffFlameGraph';
import { EventViewServiceFlameGraph } from '../../domain/events/EventViewServiceFlameGraph';
import { EventViewServiceLabels } from '../../domain/events/EventViewServiceLabels';
import { EventViewServiceProfiles } from '../../domain/events/EventViewServiceProfiles';
import { AllServicesFilterVariable } from '../../domain/variables/FiltersVariable/AllServicesFilterVariable';
import { FiltersVariable } from '../../domain/variables/FiltersVariable/FiltersVariable';
import { GroupByVariable } from '../../domain/variables/GroupByVariable/GroupByVariable';
import { ProfileIdSelectorVariable } from '../../domain/variables/ProfileIdSelectorVariable';
import { ProfileMetricVariable } from '../../domain/variables/ProfileMetricVariable';
import { ProfilesDataSourceVariable } from '../../domain/variables/ProfilesDataSourceVariable';
import { ServiceNameVariable } from '../../domain/variables/ServiceNameVariable/ServiceNameVariable';
import { SpanSelectorVariable } from '../../domain/variables/SpanSelectorVariable';
import { getKgSceneProps } from '../../helpers/kgAnnotations';
import { FavoritesDataSource } from '../../infrastructure/favorites/FavoritesDataSource';
import { FlameGraphDataSource } from '../../infrastructure/flame-graph/FlameGraphDataSource';
import { LabelsDataSource } from '../../infrastructure/labels/LabelsDataSource';
import { TimelineDataSource } from '../../infrastructure/timeseries/TimelineDataSource';
import { SeriesDataSource } from '../../infrastructure/series/SeriesDataSource';
import { SceneLayoutSwitcher } from '../SceneByVariableRepeaterGrid/components/SceneLayoutSwitcher';
import { SceneNoDataSwitcher } from '../SceneByVariableRepeaterGrid/components/SceneNoDataSwitcher';
import { ScenePanelTypeSwitcher } from '../SceneByVariableRepeaterGrid/components/ScenePanelTypeSwitcher';
import { SceneQuickFilter } from '../SceneByVariableRepeaterGrid/components/SceneQuickFilter';
import { GridItemData } from '../SceneByVariableRepeaterGrid/types/GridItemData';
import { SceneCreateRecordingRuleModal } from '../SceneCreateMetricModal/SceneCreateRecordingRuleModal';
import { SceneExploreDiffFlameGraph } from '../SceneExploreDiffFlameGraph/SceneExploreDiffFlameGraph';
import { GitHubContextProvider } from '../SceneExploreServiceFlameGraph/components/SceneFunctionDetailsPanel/components/GitHubContextProvider/GitHubContextProvider';
import { FunctionVersionProvider } from '../SceneExploreServiceFlameGraph/components/SceneFunctionDetailsPanel/domain/FunctionVersionContext';
import { RemoveProfileIdSelector } from '../SceneExploreServiceFlameGraph/domain/events/RemoveProfileIdSelector';
import { RemoveSpanSelector } from '../SceneExploreServiceFlameGraph/domain/events/RemoveSpanSelector';
import { SceneExploreServiceFlameGraph } from '../SceneExploreServiceFlameGraph/SceneExploreServiceFlameGraph';

export interface SceneProfilesExplorerState extends Partial<EmbeddedSceneState> {
  $timeRange: SceneTimeRange;
  $variables: SceneVariableSet;
  gridControls: Array<SceneObject & { key?: string }>;
  explorationType?: ExplorationType;
  body?: SplitLayout;
  createRecordingRuleModal: SceneCreateRecordingRuleModal;
  loadSearchScene: LoadSearchScene;
  isEmbedded?: boolean;
  initialFilters?: AdHocVariableFilter[];
  initialExplorationType?: `${ExplorationType}`;
  initialAllServicesFilter?: AdHocVariableFilter[];
  initialDS?: string;
  isAddToDashboardModalOpen?: boolean;
  addToDashboardPanelData?: PanelDataRequestPayload;
  showSpanHeatmap: boolean;
  tempoDataSourceUid?: string;
}

export enum ExplorationType {
  ALL_SERVICES = 'all',
  PROFILE_TYPES = 'profiles',
  LABELS = 'labels',
  FLAME_GRAPH = 'flame-graph',
  DIFF_FLAME_GRAPH = 'diff-flame-graph',
  FAVORITES = 'favorites',
}

export class SceneProfilesExplorer extends SceneObjectBase<SceneProfilesExplorerState> {
  static get EXPLORATION_TYPE_OPTIONS() {
    return [
      {
        value: ExplorationType.ALL_SERVICES,
        label: t('explorer.exploration-type.all-services', 'All services'),
        description: t(
          'explorer.exploration-type.all-services-description',
          'Overview of all services, for any given profile type'
        ),
      },
      {
        value: ExplorationType.PROFILE_TYPES,
        label: t('explorer.exploration-type.profile-types', 'Profile types'),
        description: t(
          'explorer.exploration-type.profile-types-description',
          'Overview of all the profile types for a single service'
        ),
      },
      {
        value: ExplorationType.LABELS,
        label: t('explorer.exploration-type.labels', 'Labels'),
        description: t(
          'explorer.exploration-type.labels-description',
          'Single service label exploration and filtering'
        ),
      },
      {
        value: ExplorationType.FLAME_GRAPH,
        label: t('explorer.exploration-type.flame-graph', 'Flame graph'),
        description: t('explorer.exploration-type.flame-graph-description', 'Single service flame graph'),
      },
      {
        value: ExplorationType.DIFF_FLAME_GRAPH,
        label: t('explorer.exploration-type.diff-flame-graph', 'Diff flame graph'),
        description: t(
          'explorer.exploration-type.diff-flame-graph-description',
          'Compare the differences between two flame graphs'
        ),
      },
      {
        value: ExplorationType.FAVORITES,
        label: t('explorer.exploration-type.favorites', 'Favorites'),
        description: t('explorer.exploration-type.favorites-description', 'Overview of favorited visualizations'),
        icon: 'favorite',
      },
    ];
  }

  /** Must not read `EXPLORATION_TYPE_OPTIONS` here — that getter calls `t()` and runs while the class body initializes (before i18n in embedded lazy chunks). */
  static DEFAULT_EXPLORATION_TYPE = ExplorationType.ALL_SERVICES;

  protected _urlSync = new SceneObjectUrlSyncConfig(this, { keys: ['explorationType', 'showSpanHeatmap'] });
  private initialFilters?: AdHocVariableFilter[];
  private initialExplorationType?: ExplorationType;
  private hasInitializedFromUrl = false;
  private kgInitialized = false;
  readonly querySession = new DrilldownQuerySession();

  public constructor(state: Partial<SceneProfilesExplorerState> & { initialDS: string }) {
    super({
      key: 'profiles-explorer',
      explorationType:
        (state.initialExplorationType as ExplorationType | undefined) ??
        (state.initialFilters && state.initialFilters.length > 0 ? ExplorationType.LABELS : undefined),
      body: undefined,
      $timeRange: state?.$timeRange ?? new SceneTimeRange(getDefaultTimeRange()),
      $variables:
        state?.$variables ??
        new SceneVariableSet({
          // in order to sync with the URL and...
          // ...because of a limitation of the Scenes library, we have to create them now, once, and not every time we set a new exploration type
          // also, we prevent re-creating all variables when switching exploration type, which would lead to unecessary work and layout shifts in the UI
          // (because values would be empty before loading, then populated after fetched)
          // see setExplorationType() for dynamic updates
          variables: [
            new ProfilesDataSourceVariable({ initialDS: state.initialDS }),
            new ServiceNameVariable({
              initialFilters: [...(state.initialFilters ?? []), ...(state.initialAllServicesFilter ?? [])],
            }),
            new ProfileMetricVariable(),
            new FiltersVariable({
              key: 'filters',
              initialFilters: (() => {
                if (!state?.initialFilters) {
                  return undefined;
                }
                const filtered = state.initialFilters.filter(
                  (filter: AdHocVariableFilter) => filter.key !== 'service_name'
                );
                return filtered.length > 0 ? filtered : undefined;
              })(),
            }),
            new AllServicesFilterVariable({
              key: 'filtersAllServices',
              initialFilters: state.initialAllServicesFilter,
            }),
            new FiltersVariable({ key: 'filtersBaseline' }),
            new FiltersVariable({ key: 'filtersComparison' }),
            new GroupByVariable(),
            new ProfileIdSelectorVariable(),
            new SpanSelectorVariable(),
          ],
        }),
      createRecordingRuleModal: new SceneCreateRecordingRuleModal(),
      loadSearchScene: new LoadSearchScene(),
      isAddToDashboardModalOpen: false,
      showSpanHeatmap: state.showSpanHeatmap ?? false,
      tempoDataSourceUid: state.tempoDataSourceUid,
      controls: [new SceneTimePicker({ isOnCanvas: true }), new SceneRefreshPicker({ isOnCanvas: true })],
      // these scenes also sync with the URL so...
      // ...because of a limitation of the Scenes library, we have to create them now, once, and not every time we set a new exploration type
      gridControls: [
        new SceneQuickFilter({ placeholder: '' }),
        new ScenePanelTypeSwitcher(),
        new SceneLayoutSwitcher(),
        new SceneNoDataSwitcher(),
      ],
      isEmbedded: state?.isEmbedded,
    });

    registerQuerySession(this, this.querySession);
    this.registerRuntimeDataSources();

    this.initialFilters = state?.initialFilters;
    this.initialExplorationType = state.initialExplorationType as ExplorationType | undefined;
    this.addActivationHandler(this.onActivate.bind(this));
  }

  onActivate() {
    this.querySession.activate();
    let isActive = true;
    const varSub = this.subscribeToVariableChanges();
    const eventsSub = this.subscribeToEvents();
    const clearKeyBindings = setupKeyboardShortcuts(this);

    if (!this.kgInitialized) {
      void ensureOpenFeaturePluginInitialized().then(async () => {
        if (!isActive) {
          return;
        }

        if (getKgAnnotationsInPyroscopeFromOpenFeature()) {
          const kg = await getKgSceneProps('Service', 'serviceName');
          if (!isActive) {
            return;
          }

          if (kg) {
            this.setState({
              $data: this.state.$data ?? kg.$data,
              $behaviors: [...(this.state.$behaviors ?? []), ...kg.behaviors],
              controls: [...(this.state.controls ?? []), kg.controls],
            });
          }
        }

        this.kgInitialized = true;
      });
    }

    if (!this.state.explorationType) {
      this.setExplorationType({
        type: SceneProfilesExplorer.DEFAULT_EXPLORATION_TYPE,
      });
    } else if (!this.state.body) {
      this.setExplorationType({
        type: this.state.explorationType,
      });
    }

    return () => {
      isActive = false;
      this.querySession.close();
      clearKeyBindings();
      eventsSub.unsubscribe();
      varSub.unsubscribe();
    };
  }

  getUrlState() {
    return {
      explorationType: this.state.explorationType,
      showSpanHeatmap: this.state.showSpanHeatmap ? 'true' : 'false',
    };
  }

  updateFromUrl(values: SceneObjectUrlValues) {
    const showSpanHeatmapChanged = this.updateShowSpanHeatmapFromUrl(values);
    const initialType = this.consumeInitialExplorationType();
    if (initialType) {
      this.applyInitialExplorationType(initialType, showSpanHeatmapChanged);
      return;
    }

    if (typeof values.explorationType === 'string' && values.explorationType !== this.state.explorationType) {
      const type = values.explorationType as ExplorationType;
      this.setExplorationType({
        type: Object.values(ExplorationType).includes(type) ? type : SceneProfilesExplorer.DEFAULT_EXPLORATION_TYPE,
      });
    } else if (showSpanHeatmapChanged && this.state.explorationType === ExplorationType.FLAME_GRAPH) {
      this.syncSpanHeatmapFromUrl();
    }
  }

  private consumeInitialExplorationType(): ExplorationType | undefined {
    if (this.hasInitializedFromUrl) {
      return undefined;
    }
    this.hasInitializedFromUrl = true;
    // Embedded defaults override only the initial URL, not subsequent navigation.
    return this.initialExplorationType ?? (this.initialFilters?.length ? ExplorationType.LABELS : undefined);
  }

  private applyInitialExplorationType(initialType: ExplorationType, showSpanHeatmapChanged: boolean) {
    if (this.state.body && this.state.explorationType === initialType) {
      if (showSpanHeatmapChanged && initialType === ExplorationType.FLAME_GRAPH) {
        this.syncSpanHeatmapFromUrl();
      }
      return;
    }
    this.setExplorationType({ type: initialType, comesFromUserAction: false });
  }

  private updateShowSpanHeatmapFromUrl(values: SceneObjectUrlValues): boolean {
    const showSpanHeatmap = values.showSpanHeatmap === 'true';
    if (showSpanHeatmap === this.state.showSpanHeatmap) {
      return false;
    }

    this.setState({ showSpanHeatmap });
    return true;
  }

  private syncSpanHeatmapFromUrl() {
    const flameGraph = sceneGraph.findObject(this, (scene) => scene instanceof SceneExploreServiceFlameGraph);
    if (flameGraph instanceof SceneExploreServiceFlameGraph) {
      flameGraph.syncSpanHeatmapFromUrl(this.state.showSpanHeatmap);
    }
  }

  registerRuntimeDataSources() {
    // wrapped in a try-catch to prevent error when registered twice, which can easily happen if we go back & forth to the Profiles Explorer page
    try {
      sceneUtils.registerRuntimeDataSource({ dataSource: new SeriesDataSource() });
      sceneUtils.registerRuntimeDataSource({ dataSource: new TimelineDataSource() });
      sceneUtils.registerRuntimeDataSource({ dataSource: new FlameGraphDataSource() });
      sceneUtils.registerRuntimeDataSource({ dataSource: new FavoritesDataSource() });
      sceneUtils.registerRuntimeDataSource({ dataSource: new LabelsDataSource() });
    } catch (error) {
      const { message } = error as Error;

      if (!/A runtime data source with uid (.+) has already been registered/.test(message)) {
        displayError(error as Error, [
          'Fail to register all the runtime data sources!',
          'The application cannot work as expected, please try reloading the page or if the problem persists, contact your organization admin.',
        ]);
      }
    }
  }

  subscribeToVariableChanges() {
    const dataSourceSub = sceneGraph
      .findByKeyAndType(this, 'dataSource', ProfilesDataSourceVariable)
      .subscribeToState((newState, prevState) => {
        if (newState.value && newState.value !== prevState.value) {
          this.querySession.selectDataSource(String(newState.value));
          FiltersVariable.resetAll(this);
          this.resetDiffTimeRangeAnnotations();
          this.resetSpanSelector();
        }
      });

    const serviceNameSub = sceneGraph
      .findByKeyAndType(this, 'serviceName', ServiceNameVariable)
      .subscribeToState((newState, prevState) => {
        if (newState.value && newState.value !== prevState.value) {
          FiltersVariable.resetAll(this);
          this.resetDiffTimeRangeAnnotations();

          // This is to prevent removing the span selector if the previous service name was not correct
          // This way a user can still select the service name for selected span in case there's a mismatch
          // in the service name that was provided from the trace
          if (newState.options.some((option) => option.value === prevState.value)) {
            this.resetSpanSelector();
          }
        }
      });

    const profileTypeSub = sceneGraph
      .findByKeyAndType(this, 'profileMetricId', ProfileMetricVariable)
      .subscribeToState((newState, prevState) => {
        if (newState.value && newState.value !== prevState.value) {
          this.resetSpanSelector();
        }
      });

    const filtersSub = sceneGraph
      .findByKeyAndType(this, 'filters', FiltersVariable)
      .subscribeToState((newState, prevState) => {
        if (JSON.stringify(newState.filters) !== JSON.stringify(prevState.filters)) {
          this.resetSpanSelector();
        }
      });

    return {
      unsubscribe() {
        serviceNameSub.unsubscribe();
        dataSourceSub.unsubscribe();
        filtersSub.unsubscribe();
        profileTypeSub.unsubscribe();
      },
    };
  }

  subscribeToEvents() {
    const profilesSub = this.subscribeToEvent(EventViewServiceProfiles, (event) => {
      this.setExplorationType({
        type: ExplorationType.PROFILE_TYPES,
        comesFromUserAction: true,
        item: event.payload.item,
      });
    });

    const labelsSub = this.subscribeToEvent(EventViewServiceLabels, (event) => {
      this.setExplorationType({
        type: ExplorationType.LABELS,
        comesFromUserAction: true,
        item: event.payload.item,
      });
    });

    const flameGraphSub = this.subscribeToEvent(EventViewServiceFlameGraph, (event) => {
      this.setExplorationType({
        type: ExplorationType.FLAME_GRAPH,
        comesFromUserAction: true,
        item: event.payload.item,
      });
    });

    const diffFlameGraphSub = this.subscribeToEvent(EventViewDiffFlameGraph, (event) => {
      const { baselineFilters, comparisonFilters } = event.payload;

      this.setExplorationType({
        type: ExplorationType.DIFF_FLAME_GRAPH,
        comesFromUserAction: true,
        bodySceneOptions: {
          baselineFilters,
          comparisonFilters,
        },
      });
    });

    const removeSpanSelectorSub = this.subscribeToEvent(RemoveSpanSelector, () => {
      this.resetSpanSelector();
    });

    const removeProfileIdSelectorSub = this.subscribeToEvent(RemoveProfileIdSelector, () => {
      this.resetProfileIdSelector();
    });

    const addToDashboardSub = this.subscribeToEvent(EventOpenAddToDashboard, (event) => {
      this.openAddToDashboardModal(event.payload.panelData);
    });

    return {
      unsubscribe() {
        diffFlameGraphSub.unsubscribe();
        flameGraphSub.unsubscribe();
        labelsSub.unsubscribe();
        profilesSub.unsubscribe();
        removeSpanSelectorSub.unsubscribe();
        removeProfileIdSelectorSub.unsubscribe();
        addToDashboardSub.unsubscribe();
      },
    };
  }

  public openAddToDashboardModal(panelData: PanelDataRequestPayload) {
    reportInteraction('g_pyroscope_app_add_to_dashboard_modal_opened');
    this.setState({
      isAddToDashboardModalOpen: true,
      addToDashboardPanelData: panelData,
    });
  }

  public closeAddToDashboardModal() {
    this.setState({
      isAddToDashboardModalOpen: false,
      addToDashboardPanelData: undefined,
    });
  }

  setExplorationType({
    type,
    comesFromUserAction,
    item,
    bodySceneOptions,
  }: {
    type: ExplorationType;
    comesFromUserAction?: boolean;
    item?: GridItemData;
    bodySceneOptions?: Record<string, any>;
  }) {
    if (comesFromUserAction) {
      prepareHistoryEntry();
      this.resetVariables(type);

      // Only reset diff time ranges if a panel from "All services" was
      // selected.
      if (item) {
        this.resetDiffTimeRangeAnnotations();
      }

      if (item?.queryRunnerParams?.spanSelector) {
        sceneGraph
          .findByKeyAndType(this, 'spanSelector', SpanSelectorVariable)
          .changeValueTo(item.queryRunnerParams.spanSelector);
      }
    }

    this.setState({
      explorationType: type,
      showSpanHeatmap: type === ExplorationType.FLAME_GRAPH ? this.state.showSpanHeatmap : false,
      body: this.buildBodyScene(type, item, bodySceneOptions),
    });
  }

  resetSpanSelector() {
    sceneGraph.findByKeyAndType(this, 'spanSelector', SpanSelectorVariable).reset();
  }

  resetProfileIdSelector() {
    sceneGraph.findByKeyAndType(this, 'profileIdSelector', ProfileIdSelectorVariable).reset();
  }

  resetDiffTimeRangeAnnotations() {
    locationService.partial(
      {
        diffFrom: '',
        diffTo: '',
        'diffFrom-2': '',
        'diffTo-2': '',
        comparisonFrom: '',
        comparisonTo: '',
      },
      true
    );
  }

  resetVariables(nextExplorationType: string) {
    sceneGraph.findByKeyAndType(this, 'quick-filter', SceneQuickFilter).reset();
    sceneGraph.findByKeyAndType(this, 'groupBy', GroupByVariable).changeValueTo(GroupByVariable.DEFAULT_VALUE);
    sceneGraph.findByKeyAndType(this, 'panel-type-switcher', ScenePanelTypeSwitcher).reset();
    sceneGraph.findByKeyAndType(this, 'profileIdSelector', ProfileIdSelectorVariable).reset();
    this.resetSpanSelector();

    // preserve existing filters only when switching to "Labels", "Flame graph" or "Diff flame graph"
    // if not, they will be added to the queries without any notice on the UI
    if (
      ![ExplorationType.LABELS, ExplorationType.FLAME_GRAPH, ExplorationType.DIFF_FLAME_GRAPH].includes(
        nextExplorationType as ExplorationType
      )
    ) {
      sceneGraph.findByKeyAndType(this, 'filters', FiltersVariable).reset();
    }
  }

  buildBodyScene(explorationType: ExplorationType, item?: GridItemData, bodySceneOptions?: Record<string, any>) {
    let primary;

    switch (explorationType) {
      case ExplorationType.PROFILE_TYPES:
        primary = new SceneExploreServiceProfileTypes({ item });
        break;

      case ExplorationType.LABELS:
        primary = new SceneExploreServiceLabels({ item });
        break;

      case ExplorationType.FLAME_GRAPH:
        primary = new SceneExploreServiceFlameGraph({
          item,
          initialShowSpanHeatmap: this.state.showSpanHeatmap,
          initialTempoDataSourceUid: this.state.tempoDataSourceUid,
          onShowSpanHeatmapChange: (showSpanHeatmap) => this.setState({ showSpanHeatmap }),
          onTempoDataSourceUidChange: (tempoDataSourceUid) => this.setState({ tempoDataSourceUid }),
        });
        break;

      case ExplorationType.DIFF_FLAME_GRAPH:
        primary = new SceneExploreDiffFlameGraph(bodySceneOptions || {});
        break;

      case ExplorationType.FAVORITES:
        primary = new SceneExploreFavorites();
        break;

      case ExplorationType.ALL_SERVICES:
      default:
        primary = new SceneExploreAllServices();
    }

    return new SplitLayout({
      direction: 'column',
      primary,
    });
  }

  onChangeExplorationType = (explorationType: string) => {
    reportInteraction('g_pyroscope_app_exploration_type_clicked', { explorationType });

    this.setExplorationType({
      type: explorationType as ExplorationType,
      comesFromUserAction: true,
    });
  };

  useProfilesExplorer = (): DomainHookReturnValue => {
    const { explorationType, controls, body, $variables } = this.useState();

    const dataSourceVariable = $variables.state.variables[0] as ProfilesDataSourceVariable;
    const dataSourceUid = dataSourceVariable.useState().value as string;

    return {
      data: {
        explorationType,
        controls,
        body,
        $variables,
        dataSourceUid,
      },
      actions: {
        onChangeExplorationType: this.onChangeExplorationType,
      },
    };
  };

  static Component({ model }: SceneComponentProps<SceneProfilesExplorer>) {
    const styles = useStyles2(getStyles);

    const { data, actions } = model.useProfilesExplorer();
    const { explorationType, controls, body, $variables, dataSourceUid } = data;

    const [recordingRulesModalState, setRecordingRulesModalState] = useState<{
      isOpen: boolean;
      functionName?: string;
    }>({ isOpen: false });
    const {
      createRecordingRuleModal,
      isEmbedded,
      loadSearchScene,
      isAddToDashboardModalOpen,
      addToDashboardPanelData,
    } = model.useState();

    return (
      <QuerySessionProvider value={model.querySession}>
        <DataSourceUidProvider uid={dataSourceUid}>
          <FunctionVersionProvider>
            <GitHubContextProvider>
              <PluginHeaderToolbar
                model={model}
                explorationType={explorationType}
                controls={controls}
                body={body}
                $variables={$variables}
                loadSearchScene={loadSearchScene}
                onChangeExplorationType={actions.onChangeExplorationType}
                isEmbedded={isEmbedded}
                onCreateRecordingRule={() => {
                  setRecordingRulesModalState({ isOpen: true });
                }}
              />

              <div className={cx(styles.body, isEmbedded && styles.embeddedBody)} data-testid="sceneBody">
                {body && <body.Component model={body} />}
              </div>

              {recordingRulesModalState.isOpen && (
                <SceneCreateRecordingRuleModal.Component
                  model={createRecordingRuleModal}
                  isModalOpen={recordingRulesModalState.isOpen}
                  functionName={recordingRulesModalState.functionName}
                  onDismiss={() => setRecordingRulesModalState({ isOpen: false })}
                  onCreated={() => {
                    setRecordingRulesModalState({ isOpen: false });
                  }}
                />
              )}

              {isAddToDashboardModalOpen && addToDashboardPanelData && (
                <AddToDashboardModal
                  panelData={addToDashboardPanelData}
                  onClose={() => model.closeAddToDashboardModal()}
                />
              )}
            </GitHubContextProvider>
          </FunctionVersionProvider>
        </DataSourceUidProvider>
      </QuerySessionProvider>
    );
  }
}

const getStyles = (theme: GrafanaTheme2) => ({
  body: css`
    position: relative;
    z-index: 0;
    background: transparent;
  `,
  embeddedBody: css`
    padding-left: ${theme.spacing(2)};
    padding-right: ${theme.spacing(2)};
  `,
});
