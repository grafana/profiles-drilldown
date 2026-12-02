import { SceneQueryRunner } from '@grafana/scenes';

import { TIMELINE_SOURCE } from '../../../../../infrastructure/timeseries/TimelineDataSource';
import { withPreventInvalidQuery } from '../../../../../infrastructure/withPreventInvalidQuery';

export function buildCompareTimeSeriesQueryRunner({
  filterKey,
}: {
  filterKey: 'filtersBaseline' | 'filtersComparison';
}) {
  const queryRunner = new SceneQueryRunner({
    datasource: TIMELINE_SOURCE,
    queries: [
      {
        refId: `$profileMetricId-$serviceName-${filterKey}}`,
        sourceUid: '$dataSource',
        queryType: 'metrics',
        profileTypeId: '$profileMetricId',
        labelSelector: `{service_name="$serviceName"\${${filterKey}.filterExpressionWithLeadingComma}}`,
      },
    ],
  });

  return withPreventInvalidQuery(queryRunner);
}
