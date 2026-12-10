import type { DataFrame, TimeRange } from '@grafana/data';
import { useQuery } from '@tanstack/react-query';
import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';
import { useMemo } from 'react';

import { fetchOnboardingProfile, getCaptureDurationMs } from '../infrastructure/fetchOnboardingProfile';
import { buildOnboardingTimeline } from './buildOnboardingTimeline';
import { capFrameSubtrees } from './capFrameSubtrees';
import { jitterFlamebearerProfile } from './jitterFlamebearerProfile';

const JITTER = 0.2; // ±20% per-node perturbation

// Simulates the sample profile being aggregated across this many workloads sending profiles.
const WORKLOAD_COUNT = 10;

// Sparsely-sampled profiles produce a zero-interleaved sawtooth timeline; smooth those.
const TIMELINE_SMOOTHING_WINDOW: Record<string, number> = {
  cpu: 5,
};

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

    const overheadFrames = OVERHEAD_FRAMES[name];
    const corrected = overheadFrames
      ? capFrameSubtrees(data, new Set(overheadFrames), OVERHEAD_MAX_FRACTION)
      : data;

    return {
      profile: jitterFlamebearerProfile(corrected, {
        scale,
        jitter: JITTER,
        workFrames: new Set(WORK_FRAMES[name] ?? []),
        workBias: WORK_BIAS,
      }),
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
