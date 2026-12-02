import { DataQueryRequest, DataQueryResponse, FieldType, LoadingState, toDataFrame } from '@grafana/data';
import { RuntimeDataSource, sceneGraph, SceneObject } from '@grafana/scenes';
import { getQuerySession } from '@shared/infrastructure/query-session/DrilldownQuerySession';
import { Observable } from 'rxjs';

import type { TimeSeriesQuery } from './buildTimeSeriesQueryRunner';

export const TIMELINE_SOURCE = { type: 'pyroscope-session-timeline', uid: 'pyroscope-session-timeline' };

type Target = TimeSeriesQuery & { limit?: number; sourceUid: string };
export class TimelineDataSource extends RuntimeDataSource {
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
      const interpolate = (value: string) => sceneGraph.interpolate(scene, value);
      const target = request.targets[0] as Target;
      const series = new Map<string, { labels: Record<string, string>; points: Map<number, number> }>();
      const emit = (state: LoadingState) =>
        subscriber.next({
          state,
          data: Array.from(series.values(), ({ labels, points }) => {
            const entries = [...points].sort(([a], [b]) => a - b);
            return toDataFrame({
              refId: target.refId,
              fields: [
                { name: 'Time', type: FieldType.time, values: entries.map(([t]) => t) },
                { name: 'Value', type: FieldType.number, labels, values: entries.map(([, v]) => v) },
              ],
            });
          }),
        });
      const stepMs = Math.max(1000, request.intervalMs);
      const align = (ms: number) => String(Math.ceil(ms / stepMs) * stepMs);
      void getQuerySession(scene)
        .timeline(
          interpolate(target.sourceUid),
          {
            profile_typeID: interpolate(target.profileTypeId),
            label_selector: interpolate(target.labelSelector),
            start: align(request.range.from.valueOf()),
            end: align(request.range.to.valueOf()),
            step: stepMs / 1000,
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
              const row = series.get(key) ?? { labels: Object.fromEntries(pairs), points: new Map<number, number>() };
              series.set(key, row);
              for (const p of item.points ?? []) {
                row.points.set(Number(p.timestamp), Number(p.value ?? 0));
              }
            }
            emit(LoadingState.Streaming);
          }
        )
        .then(
          () => {
            emit(LoadingState.Done);
            subscriber.complete();
          },
          (error) => subscriber.error(error)
        );
      return () => controller.abort();
    });
  }

  async testDatasource() {
    return { status: 'success', message: 'OK' };
  }
}
