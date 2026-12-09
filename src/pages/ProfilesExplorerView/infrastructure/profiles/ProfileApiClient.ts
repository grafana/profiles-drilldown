import type { TimeRange } from '@grafana/data';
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
  get(params: GetParams) {
    const request = profileRequest(params.query, params.timeRange, params.maxNodes);
    return this.run(async (signal) => {
      if (params.format === 'dot') {
        const { dot } = await this.client.selectMergeStacktraces({ ...request, format: ProfileFormat.DOT }, { signal });
        return dot;
      }

      const { start, end, profileTypeID, labelSelector } = request;
      const step = timelineStep(start, end);
      const [{ flamegraph }, { series }] = await Promise.all([
        this.client.selectMergeStacktraces(request, { signal }),
        this.client.selectSeries(
          { start, end, profileTypeID, labelSelector, step, aggregation: TimeSeriesAggregationType.SUM },
          { signal }
        ),
      ]);
      return {
        ...toFlamebearer(flamegraph, profileTypeID),
        timeline: toTimeline(series, start, end, step),
      };
    });
  }
}
