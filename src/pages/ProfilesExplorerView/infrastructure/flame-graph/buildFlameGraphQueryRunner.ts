import { SceneQueryRunner } from '@grafana/scenes';
import { quoteLabelName } from '@shared/components/QueryBuilder/domain/helpers/quoteLabelName';

import { TimeSeriesQueryRunnerParams } from '../timeseries/TimeSeriesQueryRunnerParams';
import { withPreventInvalidQuery } from '../withPreventInvalidQuery';
import { FLAME_GRAPH_SOURCE } from './FlameGraphDataSource';

type FlameGraphQueryRunnerParams = TimeSeriesQueryRunnerParams & {
  maxNodes?: number;
  spanSelector?: string;
  profileIdSelector?: string;
};

export function buildFlameGraphQueryRunner({
  filters,
  maxNodes,
  spanSelector,
  profileIdSelector,
  extraFilterVariables,
}: FlameGraphQueryRunnerParams) {
  const completeFilters = filters ? [...filters] : [];
  completeFilters.unshift({ key: 'service_name', operator: '=', value: '$serviceName' });

  const filterVariable = (name: string) => `\${${name}.filterExpressionWithLeadingComma}`;
  const extraVars = extraFilterVariables?.map(filterVariable).join('') ?? '';
  const selector = completeFilters
    .map(({ key, operator, value }) => `${quoteLabelName(key)}${operator}"${value}"`)
    .join(',');

  const queryRunner = new SceneQueryRunner({
    datasource: FLAME_GRAPH_SOURCE,
    queries: [
      {
        refId: 'profile',
        sourceUid: '$dataSource',
        queryType: 'profile',
        profileTypeId: '$profileMetricId',
        labelSelector: `{${selector}${filterVariable('filters')}${extraVars}}`,
        maxNodes,
        ...(spanSelector && { spanSelector: [spanSelector] }),
        ...(profileIdSelector && { profileIdSelector: [profileIdSelector] }),
      },
    ],
  });

  return withPreventInvalidQuery(queryRunner);
}
