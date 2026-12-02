import { css } from '@emotion/css';
import { GrafanaTheme2, VariableRefresh } from '@grafana/data';
import { t } from '@grafana/i18n';
import {
  MultiValueVariable,
  MultiValueVariableState,
  QueryVariable,
  SceneComponentProps,
  sceneGraph,
  VariableValueOption,
} from '@grafana/scenes';
import { Cascader, CascaderOption, Icon, Tooltip, useStyles2 } from '@grafana/ui';
import { generateUUID } from '@shared/domain/generateUUID';
import { localeCompare } from '@shared/domain/localeCompare';
import { prepareHistoryEntry } from '@shared/domain/prepareHistoryEntry';
import { reportInteraction } from '@shared/domain/reportInteraction';
import { getProfileMetric, ProfileMetricId } from '@shared/infrastructure/profile-metrics/getProfileMetric';
import React, { useMemo } from 'react';
import { lastValueFrom, of } from 'rxjs';

import { PYROSCOPE_SERIES_DATA_SOURCE } from '../../infrastructure/pyroscope-data-sources';

const PROFILE_METRIC_LABEL_DEFAULT = 'Profile type';

type ProfileMetricOptions = Array<{
  value: string;
  label: string;
  type: string;
  group: string;
}>;

type ProfileMetricVariableState = {
  query: string;
  skipUrlSync: boolean;
};

export class ProfileMetricVariable extends QueryVariable {
  static DEFAULT_VALUE = 'process_cpu:cpu:nanoseconds:cpu:nanoseconds';

  // hack: subscribe to changes of dataSource and filtersAllServices
  static QUERY_DEFAULT = '$dataSource $filtersAllServices and all profile metrics';

  // hack: subscribe to changes of dataSource and serviceName to avoid showing options that don't have any data associated
  static QUERY_SERVICE_NAME_DEPENDENT = '$dataSource and only $serviceName profile metrics';

  private catalogFetchId = 0;

  constructor(state?: ProfileMetricVariableState) {
    super({
      key: 'profileMetricId',
      name: 'profileMetricId',
      label: PROFILE_METRIC_LABEL_DEFAULT,
      datasource: PYROSCOPE_SERIES_DATA_SOURCE,
      query: ProfileMetricVariable.QUERY_DEFAULT,
      loading: Boolean(state?.skipUrlSync),
      refresh: state?.skipUrlSync ? VariableRefresh.onTimeRangeChanged : VariableRefresh.onDashboardLoad,
      ...state,
    });

    this.changeValueTo = this.changeValueTo.bind(this);

    this.addActivationHandler(this.onActivate.bind(this));
  }

  onActivate() {
    this.setState({
      label: t('variables.profile-metric.label', PROFILE_METRIC_LABEL_DEFAULT),
      ...(!this.state.value ? { value: ProfileMetricVariable.DEFAULT_VALUE } : {}),
    });

    if (!this.state.skipUrlSync) {
      this._subs.add(
        sceneGraph.getTimeRange(this).subscribeToState(() => {
          void this.update(true);
        })
      );
    }
  }

  /**
   * Whenever URL sync (or anything else) tries to set an empty profile type, use the default instead.
   * Same pattern as ServiceNameVariable uses for its own URL/state edge cases.
   */
  protected interceptStateUpdateAfterValidation(stateUpdate: Partial<MultiValueVariableState>): void {
    const hadEmptyValue = 'value' in stateUpdate && (stateUpdate.value === '' || stateUpdate.value == null);

    super.interceptStateUpdateAfterValidation(stateUpdate);

    if (hadEmptyValue) {
      stateUpdate.value = ProfileMetricVariable.DEFAULT_VALUE;
    }
  }

  private static hasConcreteValue(v: unknown): boolean {
    if (typeof v === 'string') {
      return v.length > 0;
    }
    return Array.isArray(v) && typeof v[0] === 'string' && v[0].length > 0;
  }

  validateAndUpdate() {
    if (!this.state.skipUrlSync && ProfileMetricVariable.hasConcreteValue(this.state.value)) {
      void this.refreshCatalogInBackground();
      return of({});
    }

    return super.validateAndUpdate();
  }

  private async refreshCatalogInBackground() {
    const fetchId = ++this.catalogFetchId;
    this.setState({ catalogLoading: true, error: null } as ConstructorParameters<typeof QueryVariable>[0]);
    try {
      const options = await lastValueFrom(this.getValueOptions({}));
      if (fetchId !== this.catalogFetchId) {
        return;
      }
      this.applyCatalogOptions(options);
    } catch (e) {
      if (fetchId !== this.catalogFetchId) {
        return;
      }
      this.setState({ loading: false, error: e } as ConstructorParameters<typeof QueryVariable>[0]);
    } finally {
      if (fetchId === this.catalogFetchId) {
        this.setState({ catalogLoading: false } as ConstructorParameters<typeof QueryVariable>[0]);
      }
    }
  }

  private applyCatalogOptions(options: VariableValueOption[]) {
    const currentValue = String(this.state.value ?? '');
    const matching = options.find((o) => String(o.value) === currentValue);
    if (matching) {
      this.setState({
        options,
        loading: false,
        text: matching.label,
      });
      return;
    }

    if (options.length > 0) {
      this.setState({ options, loading: false });
      this.changeValueTo(String(options[0].value), options[0].label);
    } else {
      this.setState({ options, loading: false });
    }
  }

  async update(force = false) {
    if (!this.state.skipUrlSync && ProfileMetricVariable.hasConcreteValue(this.state.value)) {
      await this.refreshCatalogInBackground();
      return;
    }

    if (!force && this.state.loading) {
      return;
    }

    let options: VariableValueOption[] = [];
    let error = null;

    this.setState({ loading: true, options: [], error: null });

    try {
      options = await lastValueFrom(this.getValueOptions({}));
    } catch (e) {
      error = e;
    } finally {
      this.setState({ loading: false, options, error });
    }
  }

  getValueOptions(args: Parameters<QueryVariable['getValueOptions']>[0]) {
    const stream = super.getValueOptions(args);
    if (!this.state.skipUrlSync && ProfileMetricVariable.hasConcreteValue(this.state.value)) {
      this.setState({ loading: false });
    }
    return stream;
  }

  static buildCascaderOptions(options: ProfileMetricOptions): CascaderOption[] {
    const optionsMap = new Map();

    for (const { value } of options) {
      const profileMetric = getProfileMetric(value as ProfileMetricId);
      const { group, type } = profileMetric;

      const nameSpaceServices = optionsMap.get(group) || {
        value: group,
        label: group,
        items: [],
      };

      const items = nameSpaceServices.items || [];

      items.push({
        value,
        label: type,
      });

      nameSpaceServices.items = items;

      optionsMap.set(group, nameSpaceServices);
    }

    return Array.from(optionsMap.values()).sort((a, b) => localeCompare(b.label, a.label));
  }

  onSelect = (newValue: string) => {
    reportInteraction('g_pyroscope_app_profile_metric_selected');

    if (!this.state.skipUrlSync) {
      prepareHistoryEntry();
    }
    this.changeValueTo(newValue);
  };

  static Component = ({ model }: SceneComponentProps<MultiValueVariable & { onSelect?: any }>) => {
    const styles = useStyles2(getStyles);
    const { loading, catalogLoading, value, options, error } = model.useState() as MultiValueVariableState & {
      catalogLoading?: boolean;
    };
    const isLoading = Boolean(loading || catalogLoading);

    const cascaderOptions = useMemo(() => {
      return ProfileMetricVariable.buildCascaderOptions(options as ProfileMetricOptions);
    }, [options]);

    if (error) {
      return (
        <Tooltip theme="error" content={error.toString()}>
          <Icon className={styles.iconError} name="exclamation-triangle" size="xl" />
        </Tooltip>
      );
    }

    return (
      <Cascader
        data-testid="profiles-profile-type-picker"
        // we add a key to ensure that the Cascader selects the initial value or available options properly when landing on the page
        // and when switching exploration types, because the value might also be changed after the component has been rendered by SceneProfilesExplorer
        key={generateUUID()}
        aria-label={t('variables.profile-metric.aria-label', 'Profile metrics list')}
        width={24}
        separator="/"
        displayAllSelectedLevels
        placeholder={
          isLoading
            ? t('variables.profile-metric.loading', 'Loading...')
            : t('variables.profile-metric.placeholder', 'Select a profile metric ({{count}})', {
                count: options.length,
              })
        }
        options={cascaderOptions}
        initialValue={value as string}
        changeOnSelect={false}
        onSelect={model.onSelect}
      />
    );
  };
}

const getStyles = (theme: GrafanaTheme2) => ({
  iconError: css`
    height: 32px;
    align-self: center;
    color: ${theme.colors.error.text};
  `,
});
