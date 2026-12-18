import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { t, Trans } from '@grafana/i18n';
import { Icon, IconName, LinkButton, useStyles2 } from '@grafana/ui';
import React from 'react';

const PYROSCOPE_SETUP_DOCS_URL = 'https://grafana.com/docs/pyroscope/latest/configure-client/';

type Benefit = {
  icon: IconName;
  title: string;
  description: string;
};

function useBenefits(): Benefit[] {
  return [
    {
      icon: 'dollar-alt',
      title: t('onboarding.banner.reduce-costs.title', 'Reduce costs'),
      description: t('onboarding.banner.reduce-costs.description', 'Spot CPU spikes and memory leaks, then optimize the code.'),
    },
    {
      icon: 'clock-nine',
      title: t('onboarding.banner.decrease-latency.title', 'Decrease latency'),
      description: t('onboarding.banner.decrease-latency.description', 'Find the code that slows requests down.'),
    },
    {
      icon: 'heart-rate',
      title: t('onboarding.banner.resolve-incidents.title', 'Resolve incidents faster'),
      description: t('onboarding.banner.resolve-incidents.description', 'Go from a metric, log or trace to the code behind it.'),
    },
  ];
}

export function OnboardingBanner() {
  const styles = useStyles2(getStyles);
  const benefits = useBenefits();

  return (
    <div className={styles.banner} data-testid="onboarding-banner">
      <h2 className={styles.title}>
        <Trans i18nKey="onboarding.banner.title">See this for your real services</Trans>
      </h2>
      <p className={styles.subtitle}>
        <Trans i18nKey="onboarding.banner.subtitle">
          These graphs come from your metrics. Flame graphs need real profiles, which show exactly which lines of code
          use your CPU and memory.
        </Trans>
      </p>

      <div className={styles.benefits}>
        {benefits.map((benefit) => (
          <div key={benefit.title} className={styles.benefit}>
            <span className={styles.benefitIcon}>
              <Icon name={benefit.icon} size="lg" />
            </span>
            <div>
              <div className={styles.benefitTitle}>{benefit.title}</div>
              <div className={styles.benefitDescription}>{benefit.description}</div>
            </div>
          </div>
        ))}
      </div>

      <div className={styles.adaptive}>
        <Icon name="shield-exclamation" className={styles.adaptiveIcon} />
        <span>
          <Trans i18nKey="onboarding.banner.adaptive">
            <strong>Turn on Adaptive Profiling</strong> and Grafana manages how much profile data you ingest, so you
            never get a surprise bill for it.
          </Trans>
        </span>
      </div>

      <div className={styles.footer}>
        <span className={styles.footerText}>
          <Trans i18nKey="onboarding.banner.setup">
            Setup takes three steps. eBPF profiling with Alloy needs no code changes and no restarts on Kubernetes or
            Linux hosts.
          </Trans>
        </span>
        <LinkButton variant="primary" icon="arrow-right" href={PYROSCOPE_SETUP_DOCS_URL} target="_blank">
          {t('onboarding.banner.setup-button', 'Set up profiling')}
        </LinkButton>
      </div>
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  banner: css`
    border: 1px solid ${theme.colors.warning.border};
    border-radius: ${theme.shape.radius.default};
    background-color: ${theme.colors.background.primary};
    padding: ${theme.spacing(2)};
  `,
  title: css`
    margin-bottom: ${theme.spacing(0.5)};
    font-size: ${theme.typography.h4.fontSize};
  `,
  subtitle: css`
    color: ${theme.colors.text.secondary};
    margin-bottom: ${theme.spacing(2)};
  `,
  benefits: css`
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: ${theme.spacing(2)};
    margin-bottom: ${theme.spacing(2)};
  `,
  benefit: css`
    display: flex;
    gap: ${theme.spacing(1.5)};
    align-items: flex-start;
  `,
  benefitIcon: css`
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: ${theme.spacing(4)};
    height: ${theme.spacing(4)};
    border-radius: ${theme.shape.radius.default};
    background-color: ${theme.colors.background.secondary};
    color: ${theme.colors.warning.text};
  `,
  benefitTitle: css`
    font-weight: ${theme.typography.fontWeightMedium};
  `,
  benefitDescription: css`
    color: ${theme.colors.text.secondary};
  `,
  adaptive: css`
    display: flex;
    gap: ${theme.spacing(1)};
    align-items: center;
    padding: ${theme.spacing(1.5)};
    border-radius: ${theme.shape.radius.default};
    background-color: ${theme.colors.background.secondary};
    margin-bottom: ${theme.spacing(2)};
  `,
  adaptiveIcon: css`
    flex-shrink: 0;
    color: ${theme.colors.success.text};
  `,
  footer: css`
    display: flex;
    gap: ${theme.spacing(2)};
    align-items: center;
    justify-content: space-between;
  `,
  footerText: css`
    color: ${theme.colors.text.secondary};
  `,
});
