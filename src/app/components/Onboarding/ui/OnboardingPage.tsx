import { css } from '@emotion/css';
import { GrafanaTheme2, PageLayoutType } from '@grafana/data';
import { t } from '@grafana/i18n';
import { PluginPage } from '@grafana/runtime';
import { useStyles2 } from '@grafana/ui';
import React from 'react';

import { OnboardingFlameGraph } from './OnboardingFlameGraph';
import { OnboardingModal } from './OnboardingModal';

/** This was extracted from the former `styles.module.scss` */
// TODO Use more spacial and color parameters from `theme`
const getStyles = (theme: GrafanaTheme2) => ({
  onboardingPage: css`
    padding: 16px;
    margin: 64px;
    position: relative;
    background-color: ${theme.colors.background.primary};
  `,
});

export function OnboardingPage() {
  const styles = useStyles2(getStyles);
  const pageNav = { text: t('onboarding.page.nav', 'Onboarding') };

  return (
    // The use of `PluginPage` is to set a clear "Onboarding" breadcrumb
    // Using `Custom` ensures that it takes up the whole page (and doesn't conflict with the other `PluginPage`)
    <PluginPage pageNav={pageNav} layout={PageLayoutType.Custom}>
      <div className={styles.onboardingPage}>
        <OnboardingFlameGraph />
        <OnboardingModal />
      </div>
    </PluginPage>
  );
}
