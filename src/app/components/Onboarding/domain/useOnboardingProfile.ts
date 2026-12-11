import { useQuery } from '@tanstack/react-query';
import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';
import { useMemo } from 'react';

import { fetchOnboardingProfile } from '../infrastructure/fetchOnboardingProfile';
import { capFrameSubtrees } from './capFrameSubtrees';
import { jitterFlamebearerProfile } from './jitterFlamebearerProfile';

const JITTER = 0.2; // ±20% per-node perturbation

// Simulates the sample profile being aggregated across this many workloads sending profiles.
const WORKLOAD_COUNT = 10;

// Frames whose subtree leaves represent application work, biased when the profile is scaled up.
const WORK_FRAMES: Record<string, string[]> = {
  cpu: ['google.golang.org/grpc.(*Server).serveStreams.func2.1', 'runtime.gcBgMarkWorker'],
  inuse_space: ['google.golang.org/grpc.(*Server).serveStreams.func2.1'],
};

// Strength of the extra growth applied to work-frame leaves.
const WORK_BIAS = 1;

// Frames that dominate a profile as an artifact (the pyroscope-go profiler's own overhead on a
// low-usage app) and the share they are capped to.
const OVERHEAD_FRAMES: Record<string, string[]> = {
  inuse_space: [
    'github.com/grafana/pyroscope-go.(*Session).Start.func1',
    'github.com/grafana/pyroscope-go.(*Session).Start.func2',
  ],
};
const OVERHEAD_MAX_FRACTION = 0.1;

type UseOnboardingProfileResult = {
  profile?: FlamebearerProfile;
  isLoading: boolean;
  error: Error | null;
};

export function useOnboardingProfile(name: string): UseOnboardingProfileResult {
  const { data, isLoading, error } = useQuery({
    queryKey: ['onboarding-profile', name],
    queryFn: () => fetchOnboardingProfile(name),
    staleTime: Infinity,
  });

  const profile = useMemo(() => {
    if (!data) {
      return undefined;
    }

    const overheadFrames = OVERHEAD_FRAMES[name];
    const corrected = overheadFrames
      ? capFrameSubtrees(data, new Set(overheadFrames), OVERHEAD_MAX_FRACTION)
      : data;

    return jitterFlamebearerProfile(corrected, {
      scale: WORKLOAD_COUNT,
      jitter: JITTER,
      workFrames: new Set(WORK_FRAMES[name] ?? []),
      workBias: WORK_BIAS,
    });
  }, [data, name]);

  return { profile, isLoading, error: error as Error | null };
}
