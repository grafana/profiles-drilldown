import { config } from '@grafana/runtime';
import { useQuery } from '@tanstack/react-query';

import { DataSourceProxyClientBuilder } from '../series/http/DataSourceProxyClientBuilder';
import { ProfileProjectionsApiClient } from './ProfileProjectionsApiClient';

export const FUNCTION_PROJECTIONS_FLAG = 'functionProjections';

export function useFunctionProjections(dataSourceUid: string | undefined): boolean {
  const { data } = useQuery({
    queryKey: ['function-projections', config.bootData?.user?.orgId, dataSourceUid],
    queryFn: async () => {
      const client = DataSourceProxyClientBuilder.build(dataSourceUid!, ProfileProjectionsApiClient);
      const flags = await client.getFeatureFlags();
      return flags.some((flag) => flag.name === FUNCTION_PROJECTIONS_FLAG && flag.enabled === true);
    },
    enabled: Boolean(dataSourceUid),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });

  return data === true;
}
