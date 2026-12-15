import { arrayToDataFrame, CoreApp, DataTopic, LoadingState, PanelData, rangeUtil, TimeRange } from '@grafana/data';
import { getDataSourceSrv, getRunRequest } from '@grafana/runtime';
import { SceneDataLayerBase, SceneDataLayerProviderState, sceneGraph } from '@grafana/scenes';
import { DataQuery } from '@grafana/schema';
import { logger } from '@shared/infrastructure/tracking/logger';
import { Unsubscribable } from 'rxjs';
import { KG_DATASOURCE_TYPE, KG_DATASOURCE_UID } from 'src/constants';

import { annotationEventsFromFrames } from './kgAnnotationEvents';

interface ProfilingAssertionsDataLayerState extends SceneDataLayerProviderState {
  target: DataQuery;
}

/**
 * Loads Knowledge Graph assertion timelines for the service time series.
 * Queries the datasource directly so the annotation processor's event cap does not drop them.
 */
export class ProfilingAssertionsDataLayer extends SceneDataLayerBase<ProfilingAssertionsDataLayerState> {
  static Component = HiddenProfilingAssertionsLayer;

  private requestGeneration = 0;
  private timeRangeSub?: Unsubscribable;

  onEnable() {
    const timeRange = sceneGraph.getTimeRange(this);
    this.timeRangeSub = timeRange.subscribeToState(() => {
      this.runLayer();
    });
  }

  onDisable() {
    this.timeRangeSub?.unsubscribe();
    this.timeRangeSub = undefined;
  }

  protected runLayer() {
    const generation = ++this.requestGeneration;
    this.querySub?.unsubscribe();
    void this.execute(generation);
  }

  private async execute(generation: number) {
    const timeRange = sceneGraph.getTimeRange(this).state.value;

    try {
      const datasource = await getDataSourceSrv().get({ type: KG_DATASOURCE_TYPE, uid: KG_DATASOURCE_UID });
      if (!this.isCurrent(generation)) {
        return;
      }

      const maxDataPoints = window.innerWidth || 800;
      const interval = rangeUtil.calculateInterval(timeRange, maxDataPoints);
      const requestId = `${this.state.target.refId}-${generation}`;

      const subscription = getRunRequest()(datasource, {
        requestId,
        app: CoreApp.Dashboard,
        range: timeRange,
        targets: [this.state.target],
        scopedVars: {},
        timezone: 'browser',
        startTime: Date.now(),
        interval: interval.interval,
        intervalMs: interval.intervalMs,
        maxDataPoints,
      }).subscribe((data) => {
        if (!this.isCurrent(generation)) {
          return;
        }

        if (data.state === LoadingState.Loading || data.state === LoadingState.NotStarted) {
          return;
        }

        // getRunRequest moves frames tagged as annotations out of series.
        const frames = data.series?.length ? data.series : data.annotations ?? [];
        if (data.state === LoadingState.Error && frames.length === 0) {
          logger.debug('Knowledge Graph assertion query failed', data.errors);
          this.publishResults(emptyAnnotations(timeRange));
          return;
        }

        const events = annotationEventsFromFrames(frames);
        if (!events.length) {
          this.publishResults(emptyAnnotations(timeRange));
          return;
        }

        const frame = arrayToDataFrame(events);
        frame.meta = { dataTopic: DataTopic.Annotations };
        this.publishResults({
          state: LoadingState.Done,
          series: [frame],
          timeRange,
        });
      });

      if (!this.isCurrent(generation)) {
        subscription.unsubscribe();
        return;
      }

      this.querySub = subscription;
    } catch (error) {
      if (!this.isCurrent(generation)) {
        return;
      }

      logger.debug('Knowledge Graph assertion query failed', error);
      this.publishResults(emptyAnnotations(timeRange));
    }
  }

  private isCurrent(generation: number) {
    return generation === this.requestGeneration && this.state.isEnabled !== false;
  }
}

function HiddenProfilingAssertionsLayer() {
  return null;
}

/**
 * Grafana draws annotation lane 0 on the x-axis, on top of exemplar markers.
 * This empty lane occupies that row so assertion marks start one lane lower.
 */
export class AnnotationOffsetLayer extends SceneDataLayerBase<SceneDataLayerProviderState> {
  static Component = HiddenProfilingAssertionsLayer;

  onEnable() {
    this.runLayer();
  }

  onDisable() {}

  protected runLayer() {
    const frame = arrayToDataFrame([{ time: 0, timeEnd: 1, isRegion: true, text: '', color: 'transparent' }]);
    frame.name = 'insights-offset';
    frame.meta = { dataTopic: DataTopic.Annotations };

    this.publishResults({
      state: LoadingState.Done,
      series: [frame],
      timeRange: sceneGraph.getTimeRange(this).state.value,
    });
  }
}

function emptyAnnotations(timeRange: TimeRange): PanelData {
  return {
    state: LoadingState.Done,
    series: [],
    timeRange,
  };
}
