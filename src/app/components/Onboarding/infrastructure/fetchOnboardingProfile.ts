import { config } from '@grafana/runtime';
import type { FlamebearerProfile } from '@shared/types/FlamebearerProfile';

import { PYROSCOPE_APP_ID } from '../../../../constants';

export async function fetchOnboardingProfile(name: string): Promise<FlamebearerProfile> {
  const url = `${config.appSubUrl ?? ''}/public/plugins/${PYROSCOPE_APP_ID}/static/onboarding-profiles/${name}.json`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to load onboarding profile "${name}" (HTTP ${response.status}).`);
  }

  return response.json();
}
