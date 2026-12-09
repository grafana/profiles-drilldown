import type { TimeRange } from '@grafana/data';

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
  get(params: GetParams) {
    const left = profileRequest(params.leftQuery, params.leftTimeRange, params.maxNodes);
    const right = profileRequest(params.rightQuery, params.rightTimeRange, params.maxNodes);
    return this.run(async (signal) => {
      if (left.profileTypeID !== right.profileTypeID) {
        throw new Error('Cannot compare different profile types');
      }
      const { flamegraph } = await this.client.diff({ left, right }, { signal });
      return toFlamebearer(flamegraph, left.profileTypeID, 'double');
    });
  }
}
