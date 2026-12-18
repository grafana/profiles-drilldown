import { type Page } from '@playwright/test';

import { expect, test } from '../../fixtures';

// Internal (plugin-local) OpenFeature flag that switches onboarding to the sample-data experience.
// Anonymous e2e does not initialize Grafana's OFREP client, so the shared localStorage provider is
// what enables it, mirroring e2e/tests/recording-rules/recording-rules.spec.ts.
const PYROSCOPE_ONBOARDING_V2_OPEN_FEATURE_KEY = 'grafana.openfeature.pyroscopeOnboardingV2';

const stubNoIngestedData = async (page: Page) => {
  await page.route('*/**/querier.v1.QuerierService/GetProfileStats', async (route) => {
    await route.fulfill({ json: { dataIngested: false, oldestProfileTime: 0, newestProfileTime: 0 } });
  });
};

test.describe('Onboarding', () => {
  // Default behavior: the flag is off, so the legacy dismissible onboarding modal is shown.
  test('displays an onboarding modal that can be closed', async ({ page }) => {
    await stubNoIngestedData(page);

    await page.goto('/a/grafana-pyroscope-app');

    const onboardingModal = page.getByTestId('onboarding-modal');

    await expect(onboardingModal).toBeVisible();
    await expect(onboardingModal.getByTestId('hero')).toHaveScreenshot();
    await expect(onboardingModal.getByTestId('what-you-can-do')).toHaveScreenshot();
    await expect(onboardingModal.getByTestId('how-to-get-started')).toHaveScreenshot();

    await page.getByTestId('close-onboarding-modal').click();

    await expect(onboardingModal).not.toBeVisible();
  });

  // Flag on: the user is redirected to the dedicated, non-dismissable sample-data page.
  test.describe('with the pyroscopeOnboardingV2 flag enabled', () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((storageKey) => {
        localStorage.setItem(storageKey, 'true');
      }, PYROSCOPE_ONBOARDING_V2_OPEN_FEATURE_KEY);
    });

    test('redirects to the sample-data flame graph page', async ({ page }) => {
      await stubNoIngestedData(page);

      await page.goto('/a/grafana-pyroscope-app');

      await expect(page).toHaveURL(/\/a\/grafana-pyroscope-app\/onboarding/);

      // The legacy modal and its close button are gone.
      await expect(page.getByTestId('onboarding-modal')).toHaveCount(0);
      await expect(page.getByTestId('close-onboarding-modal')).toHaveCount(0);

      // The explorer nav is reused and pinned to the flame graph tab.
      const sampleView = page.getByTestId('onboarding-sample-view');
      await expect(sampleView).toBeVisible();
      await expect(sampleView.getByTestId('exploration-types').getByTestId('is-active')).toHaveText('Flame graph');

      // The sample banner and flame graph render.
      await expect(page.getByTestId('onboarding-banner')).toBeVisible();
      await expect(page.getByTestId('onboarding-sample-flamegraph')).toBeVisible();
    });
  });
});
