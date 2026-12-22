import type { TimeRange } from '@grafana/data';
import { diff } from '@shared/pyroscope-api/querier/v1/querier-QuerierService_connectquery';

import { toFlamebearer } from '../../../../../infrastructure/profiles/flamebearer';
import { profileRequest, QuerierClient } from '../../../../../infrastructure/profiles/QuerierClient';

type GetParams = {
  leftQuery: string;
  leftTimeRange: TimeRange;
  rightQuery: string;
  rightTimeRange: TimeRange;
  maxNodes: number | null;
};

export class DiffProfileApiClient extends QuerierClient {
  async get(params: GetParams) {
    const left = profileRequest(params.leftQuery, params.leftTimeRange, params.maxNodes);
    const right = profileRequest(params.rightQuery, params.rightTimeRange, params.maxNodes);
    const { flamegraph } = await this.unary(diff, { left, right });
    return toFlamebearer(flamegraph, left.profileTypeID, 'double');
  }
}
