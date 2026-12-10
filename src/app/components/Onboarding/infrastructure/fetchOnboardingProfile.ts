import { config } from '@grafana/runtime';
import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

import { PYROSCOPE_APP_ID } from '../../../../constants';

// The render JSON also carries a timeline, which tells us the window the sample was captured over.
export type OnboardingProfile = FlamebearerProfile & {
  timeline?: {
    startTime: number;
    durationDelta: number;
    samples: number[];
  };
};

export async function fetchOnboardingProfile(name: string): Promise<OnboardingProfile> {
  const url = `${config.appSubUrl ?? ''}/public/plugins/${PYROSCOPE_APP_ID}/static/onboarding-profiles/${name}.json`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to load onboarding profile "${name}" (HTTP ${response.status}).`);
  }

  return response.json();
}

/**
 * Duration (ms) the sample profile was originally captured over, read from its timeline so the
 * profile can be scaled to a user-selected time range. Falls back to 6 hours when absent.
 */
export function getCaptureDurationMs(profile: OnboardingProfile): number {
  const timeline = profile.timeline;

  if (timeline?.samples.length && timeline.durationDelta > 0) {
    return timeline.samples.length * timeline.durationDelta * 1000;
  }

  return 6 * 60 * 60 * 1000;
}
