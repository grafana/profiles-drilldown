import { createDataFrame, DataFrame, DataQueryRequest, DataQueryResponse, FieldType, LoadingState } from '@grafana/data';
import { t } from '@grafana/i18n';
import { RuntimeDataSource, sceneGraph, SceneObject } from '@grafana/scenes';
import { flamebearerToDataFrameDTO } from '@shared/components/FlameGraph/domain/flamebearerToDataFrameDTO';
import { getProfileMetric, ProfileMetricId } from '@shared/infrastructure/profile-metrics/getProfileMetric';
import { getQuerySession } from '@shared/infrastructure/query-session/DrilldownQuerySession';
import type { WireFlameGraph } from '@shared/infrastructure/query-session/QuerySession';
import { Observable } from 'rxjs';

export const FLAME_GRAPH_SOURCE = { type: 'pyroscope-session-flamegraph', uid: 'pyroscope-session-flamegraph' };

export type FlameGraphPreviewMeta = {
  isPreview: true;
  previewStart: number;
  previewEnd: number;
};

type FlameGraphTarget = {
  refId: string;
  sourceUid: string;
  profileTypeId: string;
  labelSelector: string;
  maxNodes?: number;
  spanSelector?: string[];
  profileIdSelector?: string[];
};

function resolveValueUnit(profileTypeId: string): string {
  const sampleUnit = profileTypeId.split(':')[2];
  if (sampleUnit) {
    switch (sampleUnit) {
      case 'samples':
      case 'trace_samples':
      case 'lock_nanoseconds':
      case 'nanoseconds':
        return 'ns';
      case 'bytes':
        return 'bytes';
    }
  }
  return getProfileMetric(profileTypeId as ProfileMetricId).unit;
}

export function wireFlameGraphToDataFrame(
  flamegraph: WireFlameGraph | undefined,
  profileTypeId: string,
  preview?: FlameGraphPreviewMeta
): DataFrame {
  const levels = (flamegraph?.levels ?? []).map((level) => (level.values ?? []).map((v) => Number(v)));
  const names = flamegraph?.names ?? [];
  const sampleUnit = profileTypeId.split(':')[2] || resolveValueUnit(profileTypeId);

  const frame =
    flamebearerToDataFrameDTO(levels, names, sampleUnit, false) ??
    createDataFrame({
      name: 'response',
      meta: { preferredVisualisationType: 'flamegraph' },
      fields: [
        { name: 'level', values: [] },
        { name: 'label', values: [], type: FieldType.string },
        { name: 'self', values: [], config: { unit: resolveValueUnit(profileTypeId) } },
        { name: 'value', values: [], config: { unit: resolveValueUnit(profileTypeId) } },
      ],
    });

  if (preview) {
    frame.meta = {
      ...frame.meta,
      custom: preview,
    };
  }

  return frame;
}

export class FlameGraphDataSource extends RuntimeDataSource {
  private activeSceneRequests = new WeakMap<SceneObject, AbortController>();

  constructor() {
    super(FLAME_GRAPH_SOURCE.type, FLAME_GRAPH_SOURCE.uid);
  }

  query(request: DataQueryRequest) {
    return new Observable<DataQueryResponse>((subscriber) => {
      const controller = new AbortController();
      const scene = request.scopedVars.__sceneObject?.valueOf() as SceneObject | undefined;
      if (!scene) {
        throw new Error('Flame graph queries require a Drilldown scene');
      }
      this.activeSceneRequests.get(scene)?.abort();
      this.activeSceneRequests.set(scene, controller);
      const interpolate = (value: string) => sceneGraph.interpolate(scene, value);
      const target = request.targets[0] as FlameGraphTarget | undefined;
      if (!target || !target.profileTypeId) {
        subscriber.next({ state: LoadingState.Done, data: [] });
        subscriber.complete();
        return () => controller.abort();
      }

      const profileTypeId = interpolate(target.profileTypeId);
      const spanSelector = target.spanSelector?.map(interpolate).filter(Boolean);
      const profileIdSelector = target.profileIdSelector?.map(interpolate).filter(Boolean);

      subscriber.next({ state: LoadingState.Loading, data: [] });

      void getQuerySession(scene)
        .stacktraces(
          interpolate(target.sourceUid),
          {
            profile_typeID: profileTypeId,
            label_selector: interpolate(target.labelSelector),
            start: String(request.range.from.valueOf()),
            end: String(request.range.to.valueOf()),
            format: 'PROFILE_FORMAT_FLAMEGRAPH',
            ...(target.maxNodes ? { max_nodes: String(target.maxNodes) } : {}),
            ...(spanSelector?.length ? { span_selector: spanSelector } : {}),
            ...(profileIdSelector?.length ? { profile_id_selector: profileIdSelector } : {}),
          },
          controller.signal,
          {
            preview: true,
            onPreview: (preview) => {
              if (!preview.result?.flamegraph) {
                return;
              }
              const frame = wireFlameGraphToDataFrame(preview.result.flamegraph, profileTypeId, {
                isPreview: true,
                previewStart: Number(preview.start ?? 0),
                previewEnd: Number(preview.end ?? 0),
              });
              frame.refId = target.refId;
              subscriber.next({
                state: LoadingState.Streaming,
                data: [frame],
              });
            },
          }
        )
        .then(
          (result) => {
            if (controller.signal.aborted) {
              return;
            }
            const frame = wireFlameGraphToDataFrame(result.flamegraph, profileTypeId);
            frame.refId = target.refId;
            subscriber.next({
              state: LoadingState.Done,
              data: [frame],
            });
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
