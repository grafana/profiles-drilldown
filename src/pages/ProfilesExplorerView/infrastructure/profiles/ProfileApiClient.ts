import type { TimeRange } from '@grafana/data';
import { selectMergeStacktraces } from '@shared/pyroscope-api/querier/v1/querier-QuerierService_connectquery';
import { ProfileFormat } from '@shared/pyroscope-api/querier/v1/querier_pb';

import { toFlamebearer } from './flamebearer';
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

    const { flamegraph } = await this.unary(selectMergeStacktraces, request);
    return toFlamebearer(flamegraph, request.profileTypeID);
  }
}
