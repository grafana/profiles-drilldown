import { DataSourceProxyClient } from '../series/http/DataSourceProxyClient';

export type FeatureFlagJson = { name?: string; enabled?: boolean };

export class ProfileProjectionsApiClient extends DataSourceProxyClient {
  constructor(options: { dataSourceUid: string }) {
    super(options);
  }

  async getFeatureFlags(): Promise<FeatureFlagJson[]> {
    const json = await this.post('/capabilities.v1.FeatureFlagsService/GetFeatureFlags', {});
    return json?.featureFlags ?? [];
  }

  selectMergeStacktraces(body: object, signal: AbortSignal) {
    return this.post('/querier.v1.QuerierService/SelectMergeStacktraces', body, signal);
  }

  diff(body: object, signal: AbortSignal) {
    return this.post('/querier.v1.QuerierService/Diff', body, signal);
  }

  private async post(pathname: string, body: object, signal?: AbortSignal) {
    const response = await this.fetch(pathname, { method: 'POST', body: JSON.stringify(body), signal });
    return response.json();
  }
}
