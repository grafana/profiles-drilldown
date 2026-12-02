import { SceneQueryRunner } from '@grafana/scenes';

import { TIMELINE_SOURCE } from '../../../../../../../infrastructure/timeseries/TimelineDataSource';

export function buildLabelValuesGridQueryRunner({ label }: { label: string }) {
  const selector = 'service_name="$serviceName"${filters.filterExpressionWithLeadingComma}';

  return new SceneQueryRunner({
    datasource: TIMELINE_SOURCE,
    queries: [
      {
        refId: `$profileMetricId-${selector}-${label}`,
        sourceUid: '$dataSource',
        queryType: 'metrics',
        profileTypeId: '$profileMetricId',
        labelSelector: `{${selector}}`,
        groupBy: [label],
      },
    ],
  });
}
