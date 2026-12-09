import { Code, ConnectError, createClient } from '@connectrpc/connect';
import { createConnectTransport } from '@connectrpc/connect-web';
import { locationUtil, type TimeRange } from '@grafana/data';
import { parseQuery } from '@shared/domain/url-params/parseQuery';
import { getDataSourceProxyUrl } from '@shared/infrastructure/appUrl';
import { grafanaFetch } from '@shared/infrastructure/http/grafanaFetch';
import { isAbortError } from '@shared/infrastructure/http/HttpClient';
import { QuerierService } from '@shared/pyroscope-api/querier/v1/querier_pb';

export function profileRequest(query: string, timeRange: TimeRange, maxNodes: number | null) {
  const { profileMetricId, labelsSelector } = parseQuery(query);
  return {
    profileTypeID: profileMetricId,
    labelSelector: labelsSelector,
    start: BigInt(timeRange.from.unix() * 1000),
    end: BigInt(timeRange.to.unix() * 1000),
    maxNodes: BigInt(maxNodes ?? 0),
  };
}

export class QuerierClient {
  protected readonly client;
  private readonly pending = new Set<AbortController>();

  constructor({ dataSourceUid }: { dataSourceUid: string }) {
    this.client = createClient(
      QuerierService,
      createConnectTransport({
        baseUrl: getDataSourceProxyUrl(dataSourceUid),
        jsonOptions: { ignoreUnknownFields: true },
        fetch: async (input, options = {}) => {
          // BackendSrv serializes objects, but passes JSON strings through unchanged.
          const body = ArrayBuffer.isView(options.body) ? new TextDecoder().decode(options.body) : options.body;
          return grafanaFetch({ url: locationUtil.stripBaseFromUrl(String(input)), options: { ...options, body } });
        },
      })
    );
  }

  protected async run<T>(request: (signal: AbortSignal) => Promise<T>) {
    const controller = new AbortController();
    this.pending.add(controller);
    try {
      return await request(controller.signal);
    } finally {
      controller.abort();
      this.pending.delete(controller);
    }
  }

  abort(reason?: unknown) {
    for (const controller of this.pending) {
      controller.abort(reason);
    }
  }

  isAbortError(error: unknown) {
    return isAbortError(error) || (error instanceof ConnectError && error.code === Code.Canceled);
  }
}
