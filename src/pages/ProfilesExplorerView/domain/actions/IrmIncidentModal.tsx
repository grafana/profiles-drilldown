import { BusEventWithPayload } from '@grafana/data';
import { t } from '@grafana/i18n';
import { locationService, usePluginComponent } from '@grafana/runtime';
import { Modal } from '@grafana/ui';
import React from 'react';

import { getShareableUrlText } from '../../components/SceneProfilesExplorer/components/domain/builsShareableUrl';

const IRM_INCIDENTS_PATH = '/a/grafana-irm-app/incidents';

export const ATTACH_TO_INCIDENT_COMPONENT_ID = 'grafana-irm-app/attach-to-incident-modal/v1';
export const DECLARE_INCIDENT_COMPONENT_ID = 'grafana-irm-app/declare-incident-modal/v1';

export interface IrmInvestigationContext {
  caption: string;
  url: string;
}

interface AttachIncidentProps {
  attachURL: string;
  defaultCaption: string;
  onDismiss: () => void;
}

export class EventIrmAction extends BusEventWithPayload<IrmInvestigationContext> {
  public static readonly type = 'irm-action';
}

/** Link to the current investigation with an absolute time range, matching Copy shareable link. */
export function getIrmInvestigationContext(): IrmInvestigationContext {
  return {
    url: getShareableUrlText(),
    caption: t('irm.query-caption', 'Profiles Drilldown investigation'),
  };
}

/**
 * Opens IRM's declare page. The exposed declare modal throws without IRM's OpenFeature provider.
 * Leave the path unprefixed: locationService's history basename adds appSubUrl.
 */
export function openDeclareIncident(context: IrmInvestigationContext): void {
  const url = new URL(IRM_INCIDENTS_PATH, window.location.origin);
  url.searchParams.set('declare', 'new');
  url.searchParams.set('url', context.url);
  url.searchParams.set('caption', context.caption);
  locationService.push(`${url.pathname}${url.search}`);
}

export function IrmIncidentModal({ data, onDismiss }: { data: IrmInvestigationContext; onDismiss: () => void }) {
  const { component: Attach, isLoading } = usePluginComponent<AttachIncidentProps>(ATTACH_TO_INCIDENT_COMPONENT_ID);

  if (isLoading || !Attach) {
    return null;
  }

  return (
    <Modal title={t('irm.attach', 'Attach to incident')} isOpen onDismiss={onDismiss}>
      <Attach attachURL={data.url} defaultCaption={data.caption} onDismiss={onDismiss} />
    </Modal>
  );
}
