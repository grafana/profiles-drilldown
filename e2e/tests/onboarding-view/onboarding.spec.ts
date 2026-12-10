import { expect, test } from '../../fixtures';

test.describe('Onboarding', () => {
  test('redirects to a dedicated onboarding page that cannot be dismissed', async ({ page }) => {
    await page.route('*/**/querier.v1.QuerierService/GetProfileStats', async (route) => {
      const json = {
        dataIngested: false,
        oldestProfileTime: 0,
        newestProfileTime: 0,
      };

      await route.fulfill({ json });
    });

    await page.goto('/a/grafana-pyroscope-app');

    await expect(page).toHaveURL(/\/a\/grafana-pyroscope-app\/onboarding/);

    const onboardingModal = page.getByTestId('onboarding-modal');

    await expect(onboardingModal).toBeVisible();
    await expect(onboardingModal.getByTestId('hero')).toHaveScreenshot();
    await expect(onboardingModal.getByTestId('what-you-can-do')).toHaveScreenshot();
    await expect(onboardingModal.getByTestId('how-to-get-started')).toHaveScreenshot();

    await expect(page.getByTestId('close-onboarding-modal')).toHaveCount(0);
  });
});
