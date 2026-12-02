import {
  DataQueryRequest,
  DataQueryResponse,
  DataTopic,
  FieldType,
  LoadingState,
  rangeUtil,
  toDataFrame,
} from '@grafana/data';
import { t } from '@grafana/i18n';
import { getDataSourceSrv } from '@grafana/runtime';
import { RuntimeDataSource, sceneGraph, SceneObject } from '@grafana/scenes';
import { findKnownProfileMetric } from '@shared/infrastructure/profile-metrics/getProfileMetric';
import { getQuerySession } from '@shared/infrastructure/query-session/DrilldownQuerySession';
import type { TimelinePoint } from '@shared/infrastructure/query-session/QuerySession';
import { Observable } from 'rxjs';

import type { TimeSeriesQuery } from './buildTimeSeriesQueryRunner';

export const TIMELINE_SOURCE = { type: 'pyroscope-session-timeline', uid: 'pyroscope-session-timeline' };

const DEFAULT_MIN_STEP_MS = 15_000;

type Target = TimeSeriesQuery & { limit?: number; sourceUid: string; includeExemplars?: boolean };

export interface SeriesRateSpec {
  label: string;
  unit: string;
  rateCalculated: boolean;
  transformValue: (value: number) => number;
}

function getBaseUnit(profileTypeId: string): string {
  const rawUnit = profileTypeId.split(':')[2] ?? '';
  if (rawUnit === 'nanoseconds') {
    return 'ns';
  }
  if (rawUnit === 'count' || !rawUnit) {
    return 'short';
  }
  return rawUnit;
}

function convertToRateUnit(unit: string): string {
  switch (unit) {
    case 'bytes':
      return 'binBps';
    case 'short':
      return 'ops';
    case 'ns':
      return 'ns';
    default:
      return unit;
  }
}

export function resolveSeriesRateSpec(profileTypeId: string, stepDurationSec: number): SeriesRateSpec {
  const label = profileTypeId.split(':')[1] || 'Value';
  const baseUnit = getBaseUnit(profileTypeId);
  const metadata = findKnownProfileMetric(profileTypeId);
  const isCumulative = metadata
    ? metadata.aggregationType === 'cumulative'
    : baseUnit === 'ns' || baseUnit === 'bytes';
  const isCpuTime = Boolean(
    metadata && metadata.unit === 'ns' && (metadata.type === 'cpu' || metadata.group === 'process_cpu')
  );

  if (isCumulative && stepDurationSec > 0) {
    if (isCpuTime) {
      return {
        label,
        unit: 'cores',
        rateCalculated: true,
        transformValue: (value) => value / stepDurationSec / 1e9,
      };
    }
    return {
      label,
      unit: convertToRateUnit(baseUnit),
      rateCalculated: true,
      transformValue: (value) => value / stepDurationSec,
    };
  }

  return {
    label,
    unit: baseUnit,
    rateCalculated: false,
    transformValue: (value) => value,
  };
}

function resolveMinStepMs(sourceUid: string): number {
  try {
    const settings = getDataSourceSrv()?.getInstanceSettings(sourceUid);
    const minStep = (settings?.jsonData as { minStep?: string } | undefined)?.minStep;
    if (minStep) {
      const parsedSec = rangeUtil.intervalToSeconds(minStep);
      if (Number.isFinite(parsedSec) && parsedSec > 0) {
        return parsedSec * 1000;
      }
    }
  } catch {
    // Fall back to the Pyroscope default 15s min step when settings are unavailable in tests.
  }
  return DEFAULT_MIN_STEP_MS;
}

type SeriesRow = { labels: Record<string, string>; points: Map<number, TimelinePoint> };

function buildExemplarFrame(
  refId: string,
  labels: Record<string, string>,
  entries: Array<[number, TimelinePoint]>,
  rateSpec: SeriesRateSpec
) {
  const exemplars = entries.flatMap(([, point]) =>
    (point.exemplars ?? []).map((e) => {
      const exemplarLabels = Object.fromEntries(
        (e.labels ?? []).filter((l) => !l.name.startsWith('__')).map((l) => [l.name, l.value])
      );
      return {
        time: Number(e.timestamp),
        value: rateSpec.transformValue(Number(e.value ?? 0)),
        id: e.profile_id,
        labels: { ...labels, ...exemplarLabels },
      };
    })
  );

  if (!exemplars.length) {
    return null;
  }

  const keys = [...new Set(exemplars.flatMap((e) => Object.keys(e.labels)))].sort();
  return toDataFrame({
    name: 'exemplar',
    refId,
    meta: { dataTopic: DataTopic.Annotations },
    fields: [
      { name: 'Time', type: FieldType.time, values: exemplars.map((e) => e.time) },
      {
        name: 'Value',
        type: FieldType.number,
        labels,
        config: { displayName: 'Value', unit: rateSpec.unit },
        values: exemplars.map((e) => e.value),
      },
      {
        name: 'Id',
        type: FieldType.string,
        config: { displayName: 'Profile ID' },
        values: exemplars.map((e) => e.id),
      },
      ...keys.map((name) => ({
        name,
        type: FieldType.string,
        values: exemplars.map((e) => e.labels[name] ?? ''),
      })),
    ],
  });
}

function buildTimelineFrames(
  series: Map<string, SeriesRow>,
  refId: string,
  includeExemplars: boolean | undefined,
  rateSpec: SeriesRateSpec
) {
  const seriesFrames = [];
  const exemplarFrames = [];

  for (const { labels, points } of series.values()) {
    const entries = [...points].sort(([a], [b]) => a - b);
    seriesFrames.push(
      toDataFrame({
        name: 'series',
        refId,
        meta: {
          preferredVisualisationType: 'graph',
          ...(rateSpec.rateCalculated ? { custom: { rateCalculated: true } } : {}),
        },
        fields: [
          { name: 'time', type: FieldType.time, values: entries.map(([t]) => t) },
          {
            name: rateSpec.label,
            type: FieldType.number,
            labels,
            config: { unit: rateSpec.unit },
            values: entries.map(([, p]) => rateSpec.transformValue(Number(p.value ?? 0))),
          },
        ],
      })
    );

    if (includeExemplars) {
      const exemplarFrame = buildExemplarFrame(refId, labels, entries, rateSpec);
      if (exemplarFrame) {
        exemplarFrames.push(exemplarFrame);
      }
    }
  }

  return [...seriesFrames, ...exemplarFrames];
}

export class TimelineDataSource extends RuntimeDataSource {
  private activeSceneRequests = new WeakMap<SceneObject, AbortController>();

  constructor() {
    super(TIMELINE_SOURCE.type, TIMELINE_SOURCE.uid);
  }

  query(request: DataQueryRequest) {
    return new Observable<DataQueryResponse>((subscriber) => {
      const controller = new AbortController();
      const scene = request.scopedVars.__sceneObject?.valueOf() as SceneObject | undefined;
      if (!scene) {
        throw new Error('Timeline queries require a Drilldown scene');
      }
      this.activeSceneRequests.get(scene)?.abort();
      this.activeSceneRequests.set(scene, controller);
      const interpolate = (value: string) => sceneGraph.interpolate(scene, value);
      const target = request.targets[0] as Target;
      const sourceUid = interpolate(target.sourceUid);
      const profileTypeId = interpolate(target.profileTypeId);
      const stepMs = Math.max(resolveMinStepMs(sourceUid), request.intervalMs);
      const stepSec = stepMs / 1000;
      const rateSpec = resolveSeriesRateSpec(profileTypeId, stepSec);
      const series = new Map<string, SeriesRow>();
      const emit = (state: LoadingState) => {
        subscriber.next({
          state,
          data: buildTimelineFrames(series, target.refId, target.includeExemplars, rateSpec),
        });
      };
      const align = (ms: number) => String(Math.ceil(ms / stepMs) * stepMs);
      subscriber.next({ state: LoadingState.Loading, data: [] });
      void getQuerySession(scene)
        .timeline(
          sourceUid,
          {
            profile_typeID: profileTypeId,
            label_selector: interpolate(target.labelSelector),
            start: align(request.range.from.valueOf()),
            end: align(request.range.to.valueOf()),
            step: stepSec,
            exemplar_type: target.includeExemplars ? 'EXEMPLAR_TYPE_INDIVIDUAL' : undefined,
            group_by: target.groupBy?.map(interpolate),
            limit: target.limit === undefined ? undefined : String(target.limit),
          },
          controller.signal,
          (window) => {
            if (window.ranking_changed) {
              series.clear();
            }
            for (const item of window.series ?? []) {
              const pairs = (item.labels ?? []).map((l) => [l.name, l.value]).sort(([a], [b]) => a.localeCompare(b));
              const key = JSON.stringify(pairs);
              const row = series.get(key) ?? {
                labels: Object.fromEntries(pairs),
                points: new Map<number, TimelinePoint>(),
              };
              series.set(key, row);
              for (const p of item.points ?? []) {
                row.points.set(Number(p.timestamp), p);
              }
            }
            emit(LoadingState.Streaming);
          }
        )
        .then(
          () => {
            if (controller.signal.aborted) {
              return;
            }
            emit(LoadingState.Done);
            subscriber.complete();
          },
          (error) => {
            if (!controller.signal.aborted) {
              subscriber.error(error);
            }
          }
        );
      return () => {
        if (this.activeSceneRequests.get(scene) === controller) {
          this.activeSceneRequests.delete(scene);
        }
        controller.abort();
      };
    });
  }

  async testDatasource() {
    return { status: 'success', message: t('series.data-source.test-success', 'OK') };
  }
}
