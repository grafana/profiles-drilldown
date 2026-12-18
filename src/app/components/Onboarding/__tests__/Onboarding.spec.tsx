import { useFlagPyroscopeOnboardingV2 } from '@shared/infrastructure/featureFlags/featureFlags';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';

import { PLUGIN_BASE_URL, ROUTES } from '../../../../constants';
import { Onboarding } from '../Onboarding';
import { useOnboarding } from '../domain/useOnboarding';

jest.mock('@shared/infrastructure/featureFlags/featureFlags', () => ({
  useFlagPyroscopeOnboardingV2: jest.fn(),
}));
jest.mock('../domain/useOnboarding', () => ({ useOnboarding: jest.fn() }));
jest.mock('../ui/EmptyLoadingPage', () => ({ EmptyLoadingPage: () => <div data-testid="loading-page" /> }));
jest.mock('../ui/NoDataSourcePage', () => ({ NoDataSourcePage: () => <div data-testid="no-datasource-page" /> }));
jest.mock('../ui/OnboardingModalPage', () => ({
  OnboardingModalPage: () => <div data-testid="legacy-modal-page" />,
}));

const useFlagMock = jest.mocked(useFlagPyroscopeOnboardingV2);
const useOnboardingMock = jest.mocked(useOnboarding);

function LocationProbe() {
  const { pathname } = useLocation();
  return <div data-testid="pathname">{pathname}</div>;
}

function renderOnboarding(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Onboarding>
        <div data-testid="app-children" />
      </Onboarding>
      <LocationProbe />
    </MemoryRouter>
  );
}

function mockOnboardingData(data: {
  shouldShowLoadingPage?: boolean;
  shouldShowOnboardingPage?: boolean;
  shouldShowNoDataSourceBanner?: boolean;
}) {
  useOnboardingMock.mockReturnValue({
    data: {
      shouldShowLoadingPage: false,
      shouldShowOnboardingPage: false,
      shouldShowNoDataSourceBanner: false,
      ...data,
    },
    actions: { closeModal: jest.fn() },
  });
}

const onboardingPath = `${PLUGIN_BASE_URL}${ROUTES.ONBOARDING}`;
const explorePath = `${PLUGIN_BASE_URL}${ROUTES.EXPLORE}`;

describe('Onboarding', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the loading page while onboarding state resolves', () => {
    useFlagMock.mockReturnValue(false);
    mockOnboardingData({ shouldShowLoadingPage: true });

    renderOnboarding(explorePath);

    expect(screen.getByTestId('loading-page')).toBeInTheDocument();
  });

  describe('when the sample-data flag is off (default)', () => {
    beforeEach(() => useFlagMock.mockReturnValue(false));

    it('renders the legacy modal inline when there is no data', () => {
      mockOnboardingData({ shouldShowOnboardingPage: true });

      renderOnboarding(explorePath);

      expect(screen.getByTestId('legacy-modal-page')).toBeInTheDocument();
      expect(screen.queryByTestId('app-children')).not.toBeInTheDocument();
      expect(screen.getByTestId('pathname')).toHaveTextContent(explorePath);
    });

    it('renders the no-data-source page when there is a datasource but data exists elsewhere', () => {
      mockOnboardingData({ shouldShowNoDataSourceBanner: true });

      renderOnboarding(explorePath);

      expect(screen.getByTestId('no-datasource-page')).toBeInTheDocument();
    });

    it('redirects away from the sample-data route (it does not exist when the flag is off)', () => {
      mockOnboardingData({ shouldShowOnboardingPage: true });

      renderOnboarding(onboardingPath);

      // The deep link lands back on explore, then the legacy modal takes over.
      expect(screen.getByTestId('pathname')).toHaveTextContent(explorePath);
      expect(screen.getByTestId('legacy-modal-page')).toBeInTheDocument();
    });

    it('renders children when there is data', () => {
      mockOnboardingData({});

      renderOnboarding(explorePath);

      expect(screen.getByTestId('app-children')).toBeInTheDocument();
    });
  });

  describe('when the sample-data flag is on', () => {
    beforeEach(() => useFlagMock.mockReturnValue(true));

    it('redirects to the sample-data onboarding route when there is no data', () => {
      mockOnboardingData({ shouldShowOnboardingPage: true });

      renderOnboarding(explorePath);

      expect(screen.getByTestId('pathname')).toHaveTextContent(onboardingPath);
      expect(screen.getByTestId('app-children')).toBeInTheDocument();
      expect(screen.queryByTestId('legacy-modal-page')).not.toBeInTheDocument();
    });

    it('redirects back to explore from the onboarding route once data is available', () => {
      mockOnboardingData({});

      renderOnboarding(onboardingPath);

      expect(screen.getByTestId('pathname')).toHaveTextContent(explorePath);
    });
  });
});
