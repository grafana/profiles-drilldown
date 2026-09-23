import { TimeRange } from '@grafana/data';
import { useMaxNodesFromUrl } from '@shared/domain/url-params/useMaxNodesFromUrl';
import { useQuery } from '@tanstack/react-query';

import {
  ProfileSelection,
  ProjectionSnapshot,
} from '../../../../../infrastructure/profile-projections/createProfileProjectionSource';
import { DataSourceProxyClientBuilder } from '../../../../../infrastructure/series/http/DataSourceProxyClientBuilder';
import { DiffProfileApiClient } from './DiffProfileApiClient';

type FetchParams = {
  enabled: boolean;
  dataSourceUid: string;
  baselineTimeRange: TimeRange;
  baselineQuery: string;
  comparisonTimeRange: TimeRange;
  comparisonQuery: string;
};

export function useFetchDiffProfile({
  enabled,
  dataSourceUid,
  baselineTimeRange,
  baselineQuery,
  comparisonTimeRange,
  comparisonQuery,
}: FetchParams) {
  const [maxNodes] = useMaxNodesFromUrl();

  const diffProfileApiClient = DataSourceProxyClientBuilder.build(dataSourceUid, DiffProfileApiClient);

  const { isFetching, error, data, refetch } = useQuery({
    // for UX: keep previous data while fetching -> profile does not re-render with empty panels when refreshing
    placeholderData: (previousData) => previousData,
    enabled: Boolean(enabled && maxNodes),
    // eslint-disable-next-line @tanstack/query/exhaustive-deps
    queryKey: [
      'diff-profile',
      dataSourceUid,
      baselineQuery,
      baselineTimeRange.from.unix(),
      baselineTimeRange.to.unix(),
      comparisonQuery,
      comparisonTimeRange.from.unix(),
      comparisonTimeRange.to.unix(),
      maxNodes,
    ],
    queryFn: () => {
      diffProfileApiClient.abort();

      const params = {
        leftQuery: baselineQuery,
        leftTimeRange: baselineTimeRange,
        rightQuery: comparisonQuery,
        rightTimeRange: comparisonTimeRange,
        maxNodes,
      };

      const snapshot: ProjectionSnapshot | undefined = (() => {
        const left = toProfileSelection(baselineQuery, baselineTimeRange);
        const right = toProfileSelection(comparisonQuery, comparisonTimeRange);
        return left && right ? { dataSourceUid, left, right } : undefined;
      })();

      return diffProfileApiClient.get(params).then((json) => ({
        profile: {
          version: json.version,
          flamebearer: json.flamebearer,
          metadata: json.metadata,
        },
        snapshot,
      }));
    },
  });

  return {
    isFetching,
    error: diffProfileApiClient.isAbortError(error) ? null : error,
    ...data,
    refetch,
  };
}

function toProfileSelection(query: string, timeRange: TimeRange): ProfileSelection | undefined {
  const selectorStart = query.indexOf('{');
  if (selectorStart <= 0) {
    return undefined;
  }
  return {
    profileTypeId: query.slice(0, selectorStart),
    labelSelector: query.slice(selectorStart),
    start: timeRange.from.unix() * 1000,
    end: timeRange.to.unix() * 1000,
  };
}
