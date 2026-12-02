import { TimeRange } from '@grafana/data';
import { t } from '@grafana/i18n';
import { SceneComponentProps, SceneObjectBase, SceneObjectState } from '@grafana/scenes';
import { Button, Dropdown, Menu, Tooltip } from '@grafana/ui';
import { displayError } from '@shared/domain/displayStatus';
import { reportInteraction } from '@shared/domain/reportInteraction';
import { saveProfileJsonToFile } from '@shared/domain/saveProfileJsonToFile';
import { parseQuery } from '@shared/domain/url-params/parseQuery';
import { useMaxNodesFromUrl } from '@shared/domain/url-params/useMaxNodesFromUrl';
import { useIsFlameGraphCanvasPresent } from '@shared/domain/useIsFlameGraphCanvasPresent';
import { useDataSourceUid } from '@shared/infrastructure/datasource/DataSourceUidContext';
import {
  DrilldownQuerySession,
  useOptionalQuerySession,
} from '@shared/infrastructure/query-session/DrilldownQuerySession';
import { wireFlameGraphToFlamebearerProfile } from '@shared/infrastructure/query-session/stacktracesAdapters';
import { DEFAULT_SETTINGS } from '@shared/infrastructure/settings/PluginSettings';
import { useFetchPluginSettings } from '@shared/infrastructure/settings/useFetchPluginSettings';
import { DomainHookReturnValue } from '@shared/types/DomainHookReturnValue';
import { FlamebearerProfile } from '@shared/types/FlamebearerProfile';
import 'compression-streams-polyfill';
import saveAs from 'file-saver';
import React from 'react';

import { buildGcxPprofCommand } from '../../../../domain/buildGcxPprofCommand';
import { copyGcxCommandToClipboard } from '../../../../domain/copyGcxCommandToClipboard';
import { getExportFilename } from '../../../../domain/getExportFilename';
import { ProfileApiClient } from '../../../../infrastructure/profiles/ProfileApiClient';
import { DataSourceProxyClientBuilder } from '../../../../infrastructure/series/http/DataSourceProxyClientBuilder';
import { PprofApiClient } from '../../infrastructure/PprofApiClient';
import { flamegraphDotComApiClient } from './infrastructure/flamegraphDotComApiClient';

interface SceneExportMenuState extends SceneObjectState {}

type ExtraProps = {
  query: string;
  timeRange: TimeRange;
  profileIdSelector?: string;
  spanSelector?: string;
};

export class SceneExportMenu extends SceneObjectBase<SceneExportMenuState> {
  constructor() {
    super({ key: 'export-flame-graph-menu' });
  }

  private async fetchFlamebearerOverSession({
    dataSourceUid,
    query,
    timeRange,
    effectiveMaxNodes,
    profileIdSelector,
    spanSelector,
    querySession,
  }: ExtraProps & {
    dataSourceUid: string;
    effectiveMaxNodes: number;
    querySession: DrilldownQuerySession;
  }): Promise<FlamebearerProfile | null> {
    const { profileMetricId, labelsSelector } = parseQuery(query);
    if (!profileMetricId) {
      return null;
    }

    const response = await querySession.stacktraces(dataSourceUid, {
      profile_typeID: profileMetricId,
      label_selector: labelsSelector,
      start: String(timeRange.from.unix() * 1000),
      end: String(timeRange.to.unix() * 1000),
      format: 'PROFILE_FORMAT_FLAMEGRAPH',
      max_nodes: String(effectiveMaxNodes),
      ...(profileIdSelector ? { profile_id_selector: [profileIdSelector] } : {}),
      ...(spanSelector ? { span_selector: [spanSelector] } : {}),
    });

    return wireFlameGraphToFlamebearerProfile({
      flamegraph: response.flamegraph,
      profileTypeId: profileMetricId,
      query,
      timeRange,
      maxNodes: effectiveMaxNodes,
    });
  }

  async fetchFlamebearerProfile({
    dataSourceUid,
    query,
    timeRange,
    maxNodes,
    profileIdSelector,
    spanSelector,
    querySession,
  }: ExtraProps & {
    dataSourceUid: string;
    maxNodes: number | null;
    querySession?: DrilldownQuerySession;
  }): Promise<FlamebearerProfile | null> {
    const effectiveMaxNodes = maxNodes || DEFAULT_SETTINGS.maxNodes;

    try {
      if (querySession) {
        const sessionProfile = await this.fetchFlamebearerOverSession({
          dataSourceUid,
          query,
          timeRange,
          effectiveMaxNodes,
          profileIdSelector,
          spanSelector,
          querySession,
        });
        if (sessionProfile) {
          return sessionProfile;
        }
      }

      const profileApiClient = DataSourceProxyClientBuilder.build(dataSourceUid, ProfileApiClient);
      const profile = await profileApiClient.get({
        query,
        timeRange,
        format: 'json',
        maxNodes: effectiveMaxNodes,
      });
      return profile as FlamebearerProfile;
    } catch (error) {
      displayError(error as Error, [
        t('export-menu.error-loading-profile', 'Error while loading flamebearer profile data!'),
        (error as Error).message,
      ]);
      return null;
    }
  }

  async fetchPprofProfile({
    dataSourceUid,
    query,
    timeRange,
    maxNodes,
  }: ExtraProps & { dataSourceUid: string; maxNodes: number | null }): Promise<Blob | null> {
    const pprofApiClient = DataSourceProxyClientBuilder.build(dataSourceUid, PprofApiClient);

    let profile;

    try {
      const blob = await pprofApiClient.selectMergeProfile({
        query,
        timeRange,
        maxNodes: maxNodes || DEFAULT_SETTINGS.maxNodes,
      });
      profile = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
    } catch (error) {
      displayError(error as Error, [
        t('export-menu.error-pprof', 'Failed to export to pprof!'),
        (error as Error).message,
      ]);
      return null;
    }

    return profile;
  }

  useSceneExportMenu = ({ query, timeRange, profileIdSelector, spanSelector }: ExtraProps): DomainHookReturnValue => {
    const dataSourceUid = useDataSourceUid();
    const querySession = useOptionalQuerySession();

    const [maxNodes] = useMaxNodesFromUrl();
    const { settings } = useFetchPluginSettings();

    const downloadPng = () => {
      reportInteraction('g_pyroscope_app_export_profile', { format: 'png' });

      const filename = `${getExportFilename(query, timeRange)}.png`;

      const canvasElement = document.querySelector('canvas[data-testid="flameGraph"]') as HTMLCanvasElement | null;

      if (!canvasElement) {
        const error = new Error('No flame graph canvas found, the image cannot be created.');
        displayError(error, [
          t('export-menu.error-png', 'Failed to export to png!'),
          t('export-menu.error-png-no-canvas', 'Please ensure the flame graph is visible before exporting to png.'),
        ]);
        return;
      }

      canvasElement.toBlob((blob) => {
        if (!blob) {
          const error = new Error('Error while creating the image, no blob.');
          displayError(error, [t('export-menu.error-png', 'Failed to export to png!'), error.message]);
          return;
        }

        saveAs(blob, filename);
      }, 'image/png');
    };

    const downloadJson = async () => {
      reportInteraction('g_pyroscope_app_export_profile', { format: 'json' });

      const profile = await this.fetchFlamebearerProfile({
        dataSourceUid,
        query,
        timeRange,
        maxNodes,
        profileIdSelector,
        spanSelector,
        querySession,
      });
      if (!profile) {
        return;
      }

      const filename = `${getExportFilename(query, timeRange)}.json`;
      try {
        saveProfileJsonToFile(profile, filename);
      } catch (error) {
        displayError(error as Error, ['Failed to export to JSON!', (error as Error).message]);
      }
    };

    const downloadPprof = async () => {
      reportInteraction('g_pyroscope_app_export_profile', { format: 'pprof' });

      const profile = await this.fetchPprofProfile({ dataSourceUid, query, timeRange, maxNodes });
      if (!profile) {
        return;
      }

      const filename = `${getExportFilename(query, timeRange)}.pb.gz`;

      saveAs(profile, filename);
    };

    const copyGcxCommand = async () => {
      const filename = `${getExportFilename(query, timeRange)}.pb.gz`;
      const command = buildGcxPprofCommand({
        dataSourceUid,
        query,
        timeRange,
        maxNodes: maxNodes || DEFAULT_SETTINGS.maxNodes,
        filename,
        profileIds: profileIdSelector ? [profileIdSelector] : undefined,
        spanIds: spanSelector ? [spanSelector] : undefined,
      });

      await copyGcxCommandToClipboard(command, {
        success: t('export-menu.gcx-copied', 'gcx command copied to clipboard!'),
        error: t('export-menu.error-gcx-copy', 'Failed to copy gcx command to clipboard!'),
      });
    };

    const uploadToFlamegraphDotCom = async () => {
      reportInteraction('g_pyroscope_app_export_profile', { format: 'flamegraph.com' });

      const profile = await this.fetchFlamebearerProfile({
        dataSourceUid,
        query,
        timeRange,
        maxNodes,
        profileIdSelector,
        spanSelector,
        querySession,
      });
      if (!profile) {
        return;
      }

      try {
        const response = await flamegraphDotComApiClient.upload(getExportFilename(query, timeRange), profile);

        if (!response.url) {
          throw new Error('Empty URL received.');
        }

        const dlLink = document.createElement('a');
        dlLink.target = '_blank';
        dlLink.href = response.url;
        document.body.appendChild(dlLink);
        dlLink.click();
        document.body.removeChild(dlLink);
      } catch (error) {
        displayError(error as Error, [
          t('export-menu.error-flamegraph-com', 'Failed to export to flamegraph.com!'),
          (error as Error).message,
        ]);
        return;
      }
    };

    // png export captures the flame graph <canvas>, which is not rendered in the "Top table" view
    const isPngExportDisabled = !useIsFlameGraphCanvasPresent();

    return {
      data: {
        shouldDisplayFlamegraphDotCom: Boolean(settings?.enableFlameGraphDotComExport),
        isPngExportDisabled,
      },
      actions: {
        downloadPng,
        downloadJson,
        downloadPprof,
        copyGcxCommand,
        uploadToFlamegraphDotCom,
      },
    };
  };

  static Component = ({
    model,
    query,
    timeRange,
    profileIdSelector,
    spanSelector,
  }: SceneComponentProps<SceneExportMenu> & ExtraProps) => {
    const { data, actions } = model.useSceneExportMenu({ query, timeRange, profileIdSelector, spanSelector });

    return (
      <Dropdown
        overlay={
          <Menu>
            <Menu.Item
              label={t('export-menu.png', 'png')}
              disabled={data.isPngExportDisabled}
              description={
                data.isPngExportDisabled
                  ? t('export-menu.png-disabled-description', 'Switch to the flame graph view to export it as a png')
                  : undefined
              }
              onClick={actions.downloadPng}
            />
            <Menu.Item label={t('export-menu.json', 'json')} onClick={actions.downloadJson} />
            <Menu.Item label={t('export-menu.pprof', 'pprof')} onClick={actions.downloadPprof} />
            <Menu.Divider />
            <Tooltip
              content={t('export-menu.gcx-command-tooltip', 'Copy the gcx command to download this profile as pprof')}
            >
              <Menu.Item
                icon="copy"
                label={t('export-menu.gcx-command', 'gcx command')}
                onClick={actions.copyGcxCommand}
              />
            </Tooltip>
          </Menu>
        }
      >
        <Button
          icon="download-alt"
          size="sm"
          variant="secondary"
          fill="outline"
          aria-label={t('export-menu.aria-label', 'Export profile data')}
          tooltip={t('export-menu.tooltip', 'Export profile data')}
        />
      </Dropdown>
    );
  };
}
