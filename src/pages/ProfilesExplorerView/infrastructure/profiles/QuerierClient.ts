import {
  create,
  type DescMessage,
  type DescMethodUnary,
  fromJson,
  type MessageInitShape,
  toJson,
} from '@bufbuild/protobuf';
import type { TimeRange } from '@grafana/data';
import { parseQuery } from '@shared/domain/url-params/parseQuery';

import { DataSourceProxyClient } from '../series/http/DataSourceProxyClient';

export function profileRequest(query: string, timeRange: TimeRange, maxNodes: number | null) {
  const { profileMetricId, labelsSelector } = parseQuery(query);
  return {
    profileTypeID: profileMetricId,
    labelSelector: labelsSelector,
    start: BigInt(timeRange.from.unix() * 1000),
    end: BigInt(timeRange.to.unix() * 1000),
    ...(maxNodes == null ? {} : { maxNodes: BigInt(maxNodes) }),
  };
}

export class QuerierClient extends DataSourceProxyClient {
  protected async unary<I extends DescMessage, O extends DescMessage>(
    method: DescMethodUnary<I, O>,
    input: MessageInitShape<I>
  ) {
    const response = await this.fetch(`/${method.parent.typeName}/${method.name}`, {
      method: 'POST',
      body: JSON.stringify(toJson(method.input, create(method.input, input))),
    });
    return fromJson(method.output, await response.json(), { ignoreUnknownFields: true });
  }
}
