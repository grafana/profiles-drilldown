import { locationService, usePluginComponent } from '@grafana/runtime';
import { VizPanelMenu } from '@grafana/scenes';
import { reportInteraction as reportTrackedInteraction } from '@shared/domain/reportInteraction';
import { render } from '@testing-library/react';
import React from 'react';

import { ADD_TO_DASHBOARD_COMPONENT_ID } from '../../domain/actions/addToDashboard';
import { ATTACH_TO_INCIDENT_COMPONENT_ID, DECLARE_INCIDENT_COMPONENT_ID } from '../../domain/actions/IrmIncidentModal';
import { getShareableUrlText } from '../SceneProfilesExplorer/components/domain/builsShareableUrl';
import { SceneTimeseriesMenu } from './SceneTimeseriesMenu';

jest.mock('./SceneLabelValuesTimeseries', () => ({
  SceneLabelValuesTimeseries: class SceneLabelValuesTimeseries {},
}));

jest.mock('@grafana/runtime', () => ({
  ...jest.requireActual('@grafana/runtime'),
  reportInteraction: jest.fn(),
  usePluginComponent: jest.fn(),
}));

jest.mock('@shared/domain/reportInteraction', () => ({
  reportInteraction: jest.fn(),
}));

jest.mock('../SceneProfilesExplorer/components/domain/builsShareableUrl', () => ({
  getShareableUrlText: jest.fn(),
}));

function mockComponents({
  attach = false,
  declare = false,
  attachLoading = false,
  declareLoading = false,
}: {
  attach?: boolean;
  declare?: boolean;
  attachLoading?: boolean;
  declareLoading?: boolean;
}) {
  jest.mocked(usePluginComponent).mockImplementation((id) => {
    if (id === ATTACH_TO_INCIDENT_COMPONENT_ID) {
      return { component: attach ? () => null : null, isLoading: attachLoading };
    }
    if (id === DECLARE_INCIDENT_COMPONENT_ID) {
      return { component: declare ? () => null : null, isLoading: declareLoading };
    }
    if (id === ADD_TO_DASHBOARD_COMPONENT_ID) {
      return { component: null, isLoading: false };
    }
    return { component: null, isLoading: false };
  });
}

const INVESTIGATION_URL = 'https://grafana.example/investigation?from=123&to=456';

describe('SceneTimeseriesMenu incident actions', () => {
  beforeEach(() => {
    jest.mocked(getShareableUrlText).mockReturnValue(INVESTIGATION_URL);
    jest.spyOn(VizPanelMenu, 'Component').mockImplementation(() => <></>);
  });

  function setup() {
    const menu = new SceneTimeseriesMenu({});
    const publish = jest.spyOn(menu, 'publishEvent');
    menu.activate();
    return { menu, publish };
  }

  it('publishes the investigation context for attach', () => {
    mockComponents({ attach: true, declare: true });
    const { menu, publish } = setup();
    render(<SceneTimeseriesMenu.Component model={menu} />);

    const item = menu.state.items?.find((entry) => entry.text === 'Attach to incident');
    item?.onClick?.({} as React.MouseEvent);

    expect(reportTrackedInteraction).toHaveBeenCalledWith('g_pyroscope_app_irm_attach_to_incident_clicked');
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: {
          url: INVESTIGATION_URL,
          caption: 'Profiles Drilldown investigation',
        },
      }),
      true
    );
  });

  it('opens the IRM declare form instead of rendering its exposed modal', () => {
    mockComponents({ attach: true, declare: true });
    const push = jest.spyOn(locationService, 'push').mockImplementation(() => {});
    const { menu, publish } = setup();
    render(<SceneTimeseriesMenu.Component model={menu} />);

    const item = menu.state.items?.find((entry) => entry.text === 'Declare incident');
    publish.mockClear();
    item?.onClick?.({} as React.MouseEvent);

    expect(reportTrackedInteraction).toHaveBeenCalledWith('g_pyroscope_app_irm_declare_incident_clicked');
    expect(publish).not.toHaveBeenCalled();
    const target = new URL(String(push.mock.calls[0][0]), 'http://localhost:3000');
    expect(target.pathname).toBe('/a/grafana-irm-app/incidents');
    expect(target.searchParams.get('declare')).toBe('new');
    expect(target.searchParams.get('url')).toBe(INVESTIGATION_URL);
    expect(target.searchParams.get('caption')).toBe('Profiles Drilldown investigation');
  });

  it.each([false, true])('hides unavailable incident components (loading: %s)', (isLoading) => {
    mockComponents({ attachLoading: isLoading, declareLoading: isLoading });
    const { menu } = setup();
    render(<SceneTimeseriesMenu.Component model={menu} />);
    expect(menu.state.items?.filter((entry) => entry.iconClassName === 'fire')).toHaveLength(0);
  });

  it('does not duplicate attach when declaration finishes loading later', () => {
    mockComponents({ attach: true, declare: true, declareLoading: true });
    const { menu } = setup();
    const view = render(<SceneTimeseriesMenu.Component model={menu} />);

    mockComponents({ attach: true, declare: true, declareLoading: false });
    view.rerender(<SceneTimeseriesMenu.Component model={menu} />);

    expect(menu.state.items?.filter((entry) => entry.text === 'Attach to incident')).toHaveLength(1);
    expect(menu.state.items?.filter((entry) => entry.text === 'Declare incident')).toHaveLength(1);
  });
});
