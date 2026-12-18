import { useFlagPyroscopeOnboardingV2 } from '@shared/infrastructure/featureFlags/featureFlags';
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { PLUGIN_BASE_URL, ROUTES } from '../../../constants';
import { useOnboarding } from './domain/useOnboarding';
import { EmptyLoadingPage } from './ui/EmptyLoadingPage';
import { NoDataSourcePage } from './ui/NoDataSourcePage';
import { OnboardingModalPage } from './ui/OnboardingModalPage';

type OnboardingProps = {
  children: React.ReactNode;
};

type OnboardingData = {
  shouldShowOnboardingPage: boolean;
  shouldShowNoDataSourceBanner: boolean;
};

const explorePath = `${PLUGIN_BASE_URL}${ROUTES.EXPLORE}`;
const onboardingPath = `${PLUGIN_BASE_URL}${ROUTES.ONBOARDING}`;

// Flag on: redirect to the dedicated sample-data onboarding page. Returns null to render children.
function sampleModeElement(data: OnboardingData, isOnOnboardingPage: boolean): React.ReactElement | null {
  if (data.shouldShowOnboardingPage && !isOnOnboardingPage) {
    return <Navigate to={onboardingPath} replace />;
  }

  if (!data.shouldShowOnboardingPage && isOnOnboardingPage) {
    return <Navigate to={explorePath} replace />;
  }

  return null;
}

// Flag off (default): the legacy dismissible modal; the sample-data route does not exist.
function legacyModeElement(
  data: OnboardingData,
  isOnOnboardingPage: boolean,
  onCloseModal: () => void
): React.ReactElement | null {
  if (isOnOnboardingPage) {
    return <Navigate to={explorePath} replace />;
  }

  if (data.shouldShowOnboardingPage) {
    return <OnboardingModalPage onCloseModal={onCloseModal} />;
  }

  if (data.shouldShowNoDataSourceBanner) {
    return <NoDataSourcePage />;
  }

  return null;
}

/**
 * Entry point for the onboarding experience shown when there is no profiling data to query.
 *
 * The `pyroscopeOnboardingV2` feature flag selects the experience at this single seam:
 * - on: the dedicated sample-data onboarding page (`ROUTES.ONBOARDING`).
 * - off (default): the legacy dismissible onboarding modal, rendered inline.
 */
export function Onboarding({ children }: OnboardingProps) {
  const sampleDataEnabled = useFlagPyroscopeOnboardingV2();
  const { data, actions } = useOnboarding();
  const { pathname } = useLocation();
  const isOnOnboardingPage = pathname.endsWith(ROUTES.ONBOARDING);

  if (data.shouldShowLoadingPage) {
    return <EmptyLoadingPage />;
  }

  const element = sampleDataEnabled
    ? sampleModeElement(data as OnboardingData, isOnOnboardingPage)
    : legacyModeElement(data as OnboardingData, isOnOnboardingPage, actions.closeModal);

  return element ?? <>{children}</>;
}
