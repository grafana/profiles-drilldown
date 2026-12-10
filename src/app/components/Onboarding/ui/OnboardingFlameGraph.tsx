import { css } from '@emotion/css';
import { getDefaultTimeRange, GrafanaTheme2, SelectableValue, TimeRange, TimeZone } from '@grafana/data';
import { t } from '@grafana/i18n';
import { Alert, InlineField, Select, Spinner, TimeRangePicker, useStyles2 } from '@grafana/ui';
import { FlameGraph } from '@shared/components/FlameGraph/FlameGraph';
import React, { useState } from 'react';

import { useOnboardingProfile } from '../domain/useOnboardingProfile';

const SERVICE_OPTIONS: Array<SelectableValue<string>> = [
  { label: 'accountingservice', value: 'accountingservice' },
];

const PROFILE_TYPE_OPTIONS: Array<SelectableValue<string>> = [
  { label: 'CPU', value: 'cpu' },
  { label: 'Memory (inuse_space)', value: 'inuse_space' },
];

const getStyles = (theme: GrafanaTheme2) => ({
  container: css`
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(1)};
    margin-bottom: ${theme.spacing(3)};
  `,
  toolbar: css`
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: ${theme.spacing(1)};
    flex-wrap: wrap;
  `,
  selectors: css`
    display: flex;
    gap: ${theme.spacing(1)};
    flex-wrap: wrap;
  `,
  flamegraph: css`
    min-height: 400px;
  `,
});

export function OnboardingFlameGraph() {
  const styles = useStyles2(getStyles);
  const [timeRange, setTimeRange] = useState<TimeRange>(() => getDefaultTimeRange());
  const [timeZone, setTimeZone] = useState<TimeZone>('browser');
  const [serviceName, setServiceName] = useState(SERVICE_OPTIONS[0].value);
  const [profileType, setProfileType] = useState(PROFILE_TYPE_OPTIONS[0].value);
  const { profile, isLoading, error } = useOnboardingProfile(profileType!, timeRange);

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <div className={styles.selectors}>
          <InlineField label={t('onboarding.flamegraph.service', 'Service')}>
            <Select
              width={28}
              options={SERVICE_OPTIONS}
              value={serviceName}
              onChange={(option) => setServiceName(option.value)}
            />
          </InlineField>
          <InlineField label={t('onboarding.flamegraph.profile-type', 'Profile type')}>
            <Select
              width={28}
              options={PROFILE_TYPE_OPTIONS}
              value={profileType}
              onChange={(option) => setProfileType(option.value)}
            />
          </InlineField>
        </div>

        <TimeRangePicker
          value={timeRange}
          onChange={setTimeRange}
          onMoveBackward={() => {}}
          onMoveForward={() => {}}
          onZoom={() => {}}
          timeZone={timeZone}
          onChangeTimeZone={setTimeZone}
        />
      </div>

      {error && (
        <Alert severity="warning" title={t('onboarding.flamegraph.error', 'Unable to load the sample flame graph')}>
          {error.message}
        </Alert>
      )}

      {isLoading && <Spinner />}

      {profile && (
        <div className={styles.flamegraph}>
          <FlameGraph profile={profile} />
        </div>
      )}
    </div>
  );
}
