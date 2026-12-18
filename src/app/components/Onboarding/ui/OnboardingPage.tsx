import { css } from '@emotion/css';
import { GrafanaTheme2, PageLayoutType, SelectableValue } from '@grafana/data';
import { t } from '@grafana/i18n';
import { PluginPage } from '@grafana/runtime';
import { useStyles2 } from '@grafana/ui';
import React from 'react';
import { ExplorationTypeSelector } from 'src/pages/ProfilesExplorerView/components/SceneProfilesExplorer/components/ui/ExplorationTypeSelector';

import { OnboardingBanner } from './OnboardingBanner';
import { OnboardingFlameGraph } from './OnboardingFlameGraph';

// Mirrors the exploration types from SceneProfilesExplorer, hard-coded to the flame graph state.
const FLAME_GRAPH_TYPE = 'flame-graph';

function useExplorationTypeOptions(): Array<SelectableValue<string>> {
  return [
    { value: 'all', label: t('explorer.exploration-type.all-services', 'All services') },
    { value: 'profiles', label: t('explorer.exploration-type.profile-types', 'Profile types') },
    { value: 'labels', label: t('explorer.exploration-type.labels', 'Labels') },
    { value: FLAME_GRAPH_TYPE, label: t('explorer.exploration-type.flame-graph', 'Flame graph') },
    { value: 'diff-flame-graph', label: t('explorer.exploration-type.diff-flame-graph', 'Diff flame graph') },
    { value: 'favorites', label: t('explorer.exploration-type.favorites', 'Favorites'), icon: 'favorite' },
  ];
}

export function OnboardingPage() {
  const styles = useStyles2(getStyles);
  const pageNav = { text: t('onboarding.page.nav', 'Onboarding') };
  const explorationTypeOptions = useExplorationTypeOptions();

  return (
    <PluginPage pageNav={pageNav} layout={PageLayoutType.Custom}>
      <div className={styles.page} data-testid="onboarding-sample-view">
        {/* Nav reused from the explorer, pinned to the flame graph state (switching is disabled for now). */}
        <ExplorationTypeSelector options={explorationTypeOptions} value={FLAME_GRAPH_TYPE} onChange={() => {}} />
        <OnboardingBanner />
        <OnboardingFlameGraph />
      </div>
    </PluginPage>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  page: css`
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(2)};
    padding: ${theme.spacing(2)};
  `,
});
