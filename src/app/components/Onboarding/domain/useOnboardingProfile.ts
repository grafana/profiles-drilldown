import type { DataFrame, TimeRange } from '@grafana/data';
import { useQuery } from '@tanstack/react-query';
import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';
import { useMemo } from 'react';

import { fetchOnboardingProfile, getCaptureDurationMs } from '../infrastructure/fetchOnboardingProfile';
import { buildOnboardingTimeline } from './buildOnboardingTimeline';
import { jitterFlamebearerProfile } from './jitterFlamebearerProfile';

const JITTER = 0.2; // ±20% per-node perturbation

// Simulates the sample profile being aggregated across this many workloads sending profiles.
const WORKLOAD_COUNT = 10;

// Sparsely-sampled profiles produce a zero-interleaved sawtooth timeline; smooth those.
const TIMELINE_SMOOTHING_WINDOW: Record<string, number> = {
  cpu: 5,
};

type UseOnboardingProfileResult = {
  profile?: FlamebearerProfile;
  timeline?: DataFrame;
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

  const { profile, timeline } = useMemo(() => {
    if (!data) {
      return { profile: undefined, timeline: undefined };
    }

    const scale = (WORKLOAD_COUNT * (toMs - fromMs)) / getCaptureDurationMs(data);

    return {
      profile: jitterFlamebearerProfile(data, { scale, jitter: JITTER }),
      timeline: buildOnboardingTimeline(data, {
        timeRange,
        scale,
        jitter: JITTER,
        smoothingWindow: TIMELINE_SMOOTHING_WINDOW[name] ?? 0,
      }),
    };
    // timeRange is captured via fromMs/toMs; excluded to avoid re-rolling on identical ranges
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, fromMs, toMs]);

  return { profile, timeline, isLoading, error: error as Error | null };
}
