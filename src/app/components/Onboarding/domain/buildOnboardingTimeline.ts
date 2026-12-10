import { createDataFrame, DataFrame, FieldType, TimeRange } from '@grafana/data';

import type { OnboardingProfile } from '../infrastructure/fetchOnboardingProfile';

function getValueUnit(units: string): string {
  switch (units) {
    case 'bytes':
      return 'bytes';
    case 'samples':
    case 'nanoseconds':
    case 'lock_nanoseconds':
    case 'trace_samples':
      return 'ns';
    default:
      return 'short';
  }
}

// Centered moving average that flattens the zero-interleaved buckets Pyroscope produces for
// sparsely-sampled profiles (e.g. CPU) into a continuous line.
function smoothSamples(samples: number[], window: number): number[] {
  const half = Math.floor(window / 2);

  return samples.map((_, i) => {
    const start = Math.max(0, i - half);
    const end = Math.min(samples.length, i + half + 1);

    let sum = 0;
    for (let j = start; j < end; j++) {
      sum += samples[j];
    }

    return sum / (end - start);
  });
}

type BuildTimelineOptions = {
  timeRange: TimeRange;
  scale: number;
  jitter: number;
  smoothingWindow?: number;
  random?: () => number;
};

/**
 * Builds a timeseries DataFrame from the profile's timeline samples, spread across the selected
 * time range and scaled/jittered to match the flame graph, so the onboarding page can show a
 * timeline above the flame graph like the Flame graph exploration page.
 */
export function buildOnboardingTimeline(
  profile: OnboardingProfile,
  { timeRange, scale, jitter, smoothingWindow = 0, random = Math.random }: BuildTimelineOptions
): DataFrame | undefined {
  const rawSamples = profile.timeline?.samples;

  if (!rawSamples?.length) {
    return undefined;
  }

  const samples = smoothingWindow > 1 ? smoothSamples(rawSamples, smoothingWindow) : rawSamples;

  const from = timeRange.from.valueOf();
  const to = timeRange.to.valueOf();
  const step = (to - from) / samples.length;

  const times: number[] = [];
  const values: number[] = [];

  for (let i = 0; i < samples.length; i++) {
    times.push(Math.round(from + i * step));
    const factor = scale * (1 + (random() * 2 - 1) * jitter);
    values.push(Math.max(0, Math.round(samples[i] * factor)));
  }

  return createDataFrame({
    name: profile.metadata.name ?? 'timeline',
    fields: [
      { name: 'time', type: FieldType.time, values: times },
      {
        name: profile.metadata.name ?? 'value',
        type: FieldType.number,
        values,
        config: { unit: getValueUnit(profile.metadata.units) },
      },
    ],
  });
}
