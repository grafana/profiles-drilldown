import { BusEventWithPayload, type DateTime, FieldMatcherID, FieldType, LoadingState, rangeUtil } from '@grafana/data';
import { t } from '@grafana/i18n';
import { getDataSourceSrv, hasPermission } from '@grafana/runtime';
import { SceneDataTransformer, sceneGraph, SceneQueryRunner, type VizPanel } from '@grafana/scenes';
import { type Panel } from '@grafana/schema';
import { getProfileMetric, type ProfileMetricId } from '@shared/infrastructure/profile-metrics/getProfileMetric';
import { cloneDeep, escapeRegExp } from 'lodash';

import { PYROSCOPE_DATA_SOURCE } from '../../infrastructure/pyroscope-data-sources';
import { getProfileMetricLabel } from '../../infrastructure/series/helpers/getProfileMetricLabel';
import { getPanelData } from './addToDashboard';

export const ADD_TO_NOTEBOOK_COMPONENT_ID = 'grafana/add-to-notebook-form/v2';

export interface NotebookCapture {
  panel: Panel;
  capturedTimeRange: { from: string; to: string; timeZone: string; fiscalYearStartMonth?: number };
}

export interface AddToNotebookFormProps {
  buildPanel: () => Panel;
  capturedTimeRange: NotebookCapture['capturedTimeRange'];
  onClose: () => void;
}

export class EventOpenAddToNotebook extends BusEventWithPayload<NotebookCapture> {
  public static readonly type = 'open-add-to-notebook';
}

export function getAddToNotebookLabel() {
  return t('timeseries.menu.add-to-notebook', 'Add to notebook');
}

export function canAddToNotebook(): boolean {
  return hasPermission('notebooks:create') || hasPermission('notebooks:write');
}

function captureBound(raw: DateTime | string, resolved: DateTime): string {
  if (rangeUtil.isRelativeTime(raw)) {
    return String(raw);
  }
  return (typeof raw === 'string' ? resolved : raw).toISOString();
}

function getNotebookPanelData(vizPanel: VizPanel) {
  const data = vizPanel.state.$data;
  if (vizPanel.state.pluginId !== 'timeseries' || !(data instanceof SceneDataTransformer)) {
    return;
  }

  const { $data: runner, data: result } = data.state;
  // The standard transforms add stats and ref IDs to the original frames. A
  // selected profile adds a synthetic series that Pyroscope cannot replay.
  const source = runner instanceof SceneQueryRunner ? runner.state.data : undefined;
  if (
    sceneGraph.getQueryController(vizPanel)?.state.isRunning ||
    source?.state !== LoadingState.Done ||
    result?.state !== LoadingState.Done ||
    result.errors?.length ||
    !result.series.some((frame) => frame.length) ||
    result.series.length !== source.series.length ||
    result.series.some((frame, index) => frame !== source.series[index])
  ) {
    return;
  }

  const { panel, range } = getPanelData(vizPanel);
  const { datasource } = panel;
  const target = panel.targets?.[0];
  if (
    typeof datasource !== 'object' ||
    datasource?.type !== PYROSCOPE_DATA_SOURCE.type ||
    !datasource.uid ||
    datasource.uid.startsWith('$') ||
    getDataSourceSrv().getInstanceSettings(datasource.uid)?.type !== PYROSCOPE_DATA_SOURCE.type ||
    panel.targets?.length !== 1 ||
    target?.queryType !== 'metrics' ||
    typeof target.profileTypeId !== 'string' ||
    !target.profileTypeId.trim() ||
    target.profileTypeId.startsWith('$') ||
    typeof target.labelSelector !== 'string' ||
    /\$\{[^}]+\}|"\$serviceName"/.test(target.labelSelector) ||
    !Array.isArray(target.groupBy) ||
    !target.groupBy.every((label) => typeof label === 'string' && label.trim() && !label.startsWith('$'))
  ) {
    return;
  }

  // buildTimeSeriesQueryRunner always puts the service first. Keep the remaining
  // matchers intact, including regexes and label values containing commas.
  const selector = target.labelSelector.match(/^\{service_name="([^"]+)"(?:,(.*))?\}$/);
  if (!selector) {
    return;
  }

  const { profileTypeId, labelSelector, groupBy, limit } = target;
  const query = {
    refId: 'A',
    datasource,
    queryType: 'metrics',
    profileTypeId,
    labelSelector,
    groupBy,
    ...(typeof limit === 'number' && { limit }),
  };
  return { panel, range, query, service: selector[1], filters: selector[2], result };
}

export function canCapturePanel(vizPanel: VizPanel) {
  return Boolean(getNotebookPanelData(vizPanel));
}

// Pyroscope names an unlabeled series after the metric alone (e.g. "cpu").
// Match the display name, not the raw field name shared by every group.
function missingLabelOverride(fieldName?: string) {
  if (!fieldName) {
    return [];
  }
  return [
    {
      matcher: { id: FieldMatcherID.byRegexp, options: `/^${escapeRegExp(fieldName)}$/` },
      properties: [{ id: 'displayName', value: t('query-builder.no-value', '(no value)') }],
    },
  ];
}

export function buildNotebookCapture(vizPanel: VizPanel): NotebookCapture | undefined {
  const data = getNotebookPanelData(vizPanel);
  if (!data) {
    return;
  }

  const { panel, range, query, service, filters, result } = data;
  const { profileTypeId, groupBy, datasource } = query;
  const metric = getProfileMetric(profileTypeId as ProfileMetricId).description || getProfileMetricLabel(profileTypeId);
  const title = [service, metric, ...groupBy, filters].filter(Boolean).join(' · ');
  const timeRange = sceneGraph.getTimeRange(vizPanel);
  const timeZone = timeRange.getTimeZone();

  // Drilldown overrides reference per-frame IDs and hard-code stats for the current
  // window. Let the notebook compute them again whenever the query runs.
  const [series] = result.series;
  const rate = series.meta?.custom?.rateCalculated;
  const fieldName = series.fields.find((field) => field.type === FieldType.number)?.name;
  return {
    panel: cloneDeep({
      type: 'timeseries',
      title,
      datasource,
      targets: [query],
      maxDataPoints: result.request?.maxDataPoints ?? panel.maxDataPoints,
      fieldConfig: {
        defaults: panel.fieldConfig?.defaults ?? {},
        overrides: groupBy.length ? missingLabelOverride(fieldName) : [],
      },
      options: {
        tooltip: panel.options?.tooltip,
        legend: {
          ...(typeof panel.options?.legend === 'object' && panel.options.legend),
          calcs: [rate ? 'mean' : 'sum', 'max'],
        },
      },
    }),
    capturedTimeRange: {
      from: captureBound(range.raw.from, range.from),
      to: captureBound(range.raw.to, range.to),
      fiscalYearStartMonth: timeRange.state.fiscalYearStartMonth,
      timeZone: !timeZone || timeZone === 'browser' ? Intl.DateTimeFormat().resolvedOptions().timeZone : timeZone,
    },
  };
}
