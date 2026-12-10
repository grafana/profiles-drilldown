import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { PLUGIN_BASE_URL, ROUTES } from '../../../constants';
import { useOnboarding } from './domain/useOnboarding';
import { EmptyLoadingPage } from './ui/EmptyLoadingPage';

type OnboardingProps = {
  children: React.ReactNode;
};

/**
 * Redirects to the onboarding page whenever profiling data is not present, and back to the
 * exploration views once data is available. The onboarding page is reached by navigation (a
 * dedicated route) rather than shown as a dismissible overlay.
 */
export function Onboarding({ children }: OnboardingProps) {
  const { data } = useOnboarding();
  const { pathname } = useLocation();

  const isOnOnboardingPage = pathname.endsWith(ROUTES.ONBOARDING);

  if (data.shouldShowLoadingPage) {
    return <EmptyLoadingPage />;
  }

  if (data.shouldShowOnboardingPage && !isOnOnboardingPage) {
    return <Navigate to={`${PLUGIN_BASE_URL}${ROUTES.ONBOARDING}`} replace />;
  }

  if (!data.shouldShowOnboardingPage && isOnOnboardingPage) {
    return <Navigate to={`${PLUGIN_BASE_URL}${ROUTES.EXPLORE}`} replace />;
  }

  return <>{children}</>;
}
