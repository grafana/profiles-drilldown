import { css } from '@emotion/css';
import { GrafanaTheme2, SelectableValue } from '@grafana/data';
import { t } from '@grafana/i18n';
import { Alert, Field, Icon, Input, Select, Spinner, useStyles2 } from '@grafana/ui';
import { FlameGraph } from '@shared/components/FlameGraph/FlameGraph';
import React, { useState } from 'react';

import { useOnboardingProfile } from '../domain/useOnboardingProfile';

const DATA_SOURCE_NAME = 'grafanacloud-[stack]-profiles';

const SERVICE_OPTIONS: Array<SelectableValue<string>> = [{ label: 'checkout-service', value: 'checkout-service' }];

const PROFILE_TYPE_OPTIONS: Array<SelectableValue<string>> = [
  { label: 'process_cpu/cpu', value: 'cpu' },
  { label: 'memory/inuse_space', value: 'inuse_space' },
];

export function OnboardingFlameGraph() {
  const styles = useStyles2(getStyles);
  const [serviceName, setServiceName] = useState(SERVICE_OPTIONS[0].value);
  const [profileType, setProfileType] = useState(PROFILE_TYPE_OPTIONS[0].value);
  const { profile, isLoading, error } = useOnboardingProfile(profileType!);

  const profileTypeLabel = PROFILE_TYPE_OPTIONS.find((option) => option.value === profileType)?.label;

  return (
    <div className={styles.container}>
      <div className={styles.selectors}>
        <Field label={t('onboarding.flamegraph.data-source', 'Data source')} className={styles.field}>
          <Input value={DATA_SOURCE_NAME} readOnly suffix={<Icon name="search" />} />
        </Field>
        <Field label={t('onboarding.flamegraph.service', 'Service')} className={styles.field}>
          <Select options={SERVICE_OPTIONS} value={serviceName} onChange={(option) => setServiceName(option.value)} />
        </Field>
        <Field label={t('onboarding.flamegraph.profile-type', 'Profile type')} className={styles.field}>
          <Select
            options={PROFILE_TYPE_OPTIONS}
            value={profileType}
            onChange={(option) => setProfileType(option.value)}
          />
        </Field>
        <Field label={t('onboarding.flamegraph.filters', 'Filters')} className={styles.field}>
          <Select
            placeholder={t('onboarding.flamegraph.filters-placeholder', 'Filter by label values...')}
            options={[]}
            onChange={() => {}}
          />
        </Field>
      </div>

      <div className={styles.sampleLabel}>
        <span>{serviceName}</span>
        <span className={styles.separator}>·</span>
        <span>{profileTypeLabel}</span>
        <span className={styles.separator}>·</span>
        <span className={styles.sampleTag}>{t('onboarding.flamegraph.sample', 'Sample')}</span>
      </div>

      {error && (
        <Alert severity="warning" title={t('onboarding.flamegraph.error', 'Unable to load the sample flame graph')}>
          {error.message}
        </Alert>
      )}

      {isLoading && <Spinner />}

      {profile && (
        <div className={styles.flamegraph} data-testid="onboarding-sample-flamegraph">
          <FlameGraph profile={profile} />
        </div>
      )}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  container: css`
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(1)};
  `,
  selectors: css`
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: ${theme.spacing(2)};
  `,
  field: css`
    margin-bottom: 0;
  `,
  sampleLabel: css`
    display: flex;
    gap: ${theme.spacing(0.75)};
    align-items: center;
    color: ${theme.colors.text.secondary};
    font-size: ${theme.typography.bodySmall.fontSize};
  `,
  separator: css`
    color: ${theme.colors.text.disabled};
  `,
  sampleTag: css`
    color: ${theme.colors.warning.text};
    font-weight: ${theme.typography.fontWeightBold};
  `,
  flamegraph: css`
    min-height: 400px;
  `,
});
