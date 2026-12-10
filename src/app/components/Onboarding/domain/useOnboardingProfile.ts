import type { TimeRange } from '@grafana/data';
import { useQuery } from '@tanstack/react-query';
import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';
import { useMemo } from 'react';

import { fetchOnboardingProfile, getCaptureDurationMs } from '../infrastructure/fetchOnboardingProfile';
import { jitterFlamebearerProfile } from './jitterFlamebearerProfile';

const JITTER = 0.2; // ±20% per-node perturbation

type UseOnboardingProfileResult = {
  profile?: FlamebearerProfile;
  isLoading: boolean;
  error: Error | null;
};

export function useOnboardingProfile(name: string, timeRange: TimeRange): UseOnboardingProfileResult {
  const { data, isLoading, error } = useQuery({
    queryKey: ['onboarding-profile', name],
    queryFn: () => fetchOnboardingProfile(name),
    staleTime: Infinity,
  });

  const fromMs = timeRange.from.valueOf();
  const toMs = timeRange.to.valueOf();

  const profile = useMemo(() => {
    if (!data) {
      return undefined;
    }

    const scale = (toMs - fromMs) / getCaptureDurationMs(data);

    return jitterFlamebearerProfile(data, { scale, jitter: JITTER });
  }, [data, fromMs, toMs]);

  return { profile, isLoading, error: error as Error | null };
}
