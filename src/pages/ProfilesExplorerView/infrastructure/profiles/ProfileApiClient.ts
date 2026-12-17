import type { TimeRange } from '@grafana/data';
import {
  selectMergeStacktraces,
  selectSeries,
} from '@shared/pyroscope-api/querier/v1/querier-QuerierService_connectquery';
import { ProfileFormat } from '@shared/pyroscope-api/querier/v1/querier_pb';
import { TimeSeriesAggregationType } from '@shared/pyroscope-api/types/v1/types_pb';

import { timelineStep, toFlamebearer, toTimeline } from './flamebearer';
import { profileRequest, QuerierClient } from './QuerierClient';

type GetParams = {
  query: string;
  timeRange: TimeRange;
  format: 'dot' | 'json';
  maxNodes: number;
};

export class ProfileApiClient extends QuerierClient {
  async get(params: GetParams) {
    const request = profileRequest(params.query, params.timeRange, params.maxNodes);
    if (params.format === 'dot') {
      const { dot } = await this.unary(selectMergeStacktraces, { ...request, format: ProfileFormat.DOT });
      return dot;
    }

    const { start, end, profileTypeID, labelSelector } = request;
    const step = timelineStep(start, end);
    const [{ flamegraph }, { series }] = await Promise.all([
      this.unary(selectMergeStacktraces, request),
      this.unary(selectSeries, {
        start,
        end,
        profileTypeID,
        labelSelector,
        step,
        aggregation: TimeSeriesAggregationType.SUM,
      }),
    ]);
    return {
      ...toFlamebearer(flamegraph, profileTypeID),
      timeline: toTimeline(series, start, end, step),
      groups: null,
      heatmap: null,
    };
  }
}
