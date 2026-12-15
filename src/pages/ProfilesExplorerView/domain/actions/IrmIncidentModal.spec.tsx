import { type GrafanaConfig, locationUtil } from '@grafana/data';
import { locationService, usePluginComponent } from '@grafana/runtime';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import pluginJson from '../../../../plugin.json';
import {
  ATTACH_TO_INCIDENT_COMPONENT_ID,
  DECLARE_INCIDENT_COMPONENT_ID,
  EventIrmAction,
  getIrmInvestigationContext,
  IrmIncidentModal,
  type IrmInvestigationContext,
  openDeclareIncident,
} from './IrmIncidentModal';

jest.mock('@grafana/runtime', () => ({
  ...jest.requireActual('@grafana/runtime'),
  usePluginComponent: jest.fn(),
}));

describe('IRM incident constants', () => {
  it('declares the IRM exposed components in plugin.json dependencies', () => {
    expect(pluginJson.dependencies?.extensions?.exposedComponents).toEqual(
      expect.arrayContaining([ATTACH_TO_INCIDENT_COMPONENT_ID, DECLARE_INCIDENT_COMPONENT_ID])
    );
  });
});

describe('EventIrmAction', () => {
  it('uses a fixed event type and carries the investigation link', () => {
    const context: IrmInvestigationContext = {
      url: 'https://grafana.example/investigation',
      caption: 'Profiles Drilldown investigation',
    };

    expect(EventIrmAction.type).toBe('irm-action');
    expect(new EventIrmAction(context).payload).toBe(context);
  });
});

describe('getIrmInvestigationContext', () => {
  const originalNow = Date.now;

  beforeEach(() => {
    Date.now = () => 1729252333247;
  });

  afterEach(() => {
    Date.now = originalNow;
  });

  it('returns the shareable investigation URL with an absolute time range', () => {
    setWindowLocation(
      new URL('http://localhost:3000/a/grafana-pyroscope-app/profiles-explorer?explorationType=all&from=now-30m&to=now')
    );

    expect(getIrmInvestigationContext()).toEqual({
      caption: 'Profiles Drilldown investigation',
      url: 'http://localhost:3000/a/grafana-pyroscope-app/profiles-explorer?explorationType=all&from=1729250533247&to=1729252333247',
    });
  });
});

describe('openDeclareIncident', () => {
  const context: IrmInvestigationContext = {
    url: 'https://grafana.example/investigation?from=1&to=2',
    caption: 'Profiles Drilldown investigation',
  };

  beforeEach(() => {
    locationUtil.initialize({
      config: { appSubUrl: '/grafana' } as GrafanaConfig,
      getTimeRangeForUrl: jest.fn(),
      getVariablesUrlParams: jest.fn(),
    });
  });

  it('navigates to the IRM declare form without prefixing appSubUrl', () => {
    const push = jest.spyOn(locationService, 'push').mockImplementation(() => {});

    openDeclareIncident(context);

    const url = new URL(String(push.mock.calls[0][0]), 'http://localhost:3000');
    expect(url.pathname).toBe('/a/grafana-irm-app/incidents');
    expect(url.searchParams.get('declare')).toBe('new');
    expect(url.searchParams.get('url')).toBe(context.url);
    expect(url.searchParams.get('caption')).toBe(context.caption);
  });
});

const attachContext: IrmInvestigationContext = {
  url: 'https://example.grafana.net/a/grafana-pyroscope-app/profiles-explorer?from=123&to=456',
  caption: 'Profiles Drilldown investigation',
};

function mockAttach(available: boolean, isLoading = false) {
  jest.mocked(usePluginComponent).mockReturnValue({
    isLoading,
    component: available
      ? (props: { attachURL?: string; defaultCaption?: string; onDismiss?: () => void }) => (
          <div>
            <span>{props.attachURL}</span>
            <span>{props.defaultCaption}</span>
            <button onClick={props.onDismiss}>Cancel</button>
          </div>
        )
      : null,
  });
}

describe('IRM incident modal', () => {
  it('hides the attach form when its component is unavailable', () => {
    mockAttach(false);
    render(<IrmIncidentModal data={attachContext} onDismiss={jest.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('hides the attach form while loading', () => {
    mockAttach(true, true);
    render(<IrmIncidentModal data={attachContext} onDismiss={jest.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders the attach form with the investigation context', () => {
    mockAttach(true);
    const onDismiss = jest.fn();
    render(<IrmIncidentModal data={attachContext} onDismiss={onDismiss} />);
    expect(screen.getByRole('dialog', { name: 'Attach to incident' })).toHaveTextContent(attachContext.url);
    expect(screen.getByRole('dialog', { name: 'Attach to incident' })).toHaveTextContent(attachContext.caption);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
