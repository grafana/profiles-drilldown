import { advancedAnnotationQuery } from './kgAnnotations';

describe('advancedAnnotationQuery', () => {
  it('looks up a namespace-qualified service by its service segment and namespace', () => {
    expect(advancedAnnotationQuery('Service', 'alertmanager/alertmanager')).toEqual({
      filterCriteria: [
        {
          entityType: 'Service',
          propertyMatchers: [{ name: 'name', value: 'alertmanager', op: '=' }],
          havingAssertion: true,
        },
      ],
      scopeCriteria: { nameAndValues: { namespace: ['alertmanager'] } },
    });
  });

  it('keeps an unqualified service name', () => {
    expect(advancedAnnotationQuery('Service', 'checkout')).toEqual({
      filterCriteria: [
        {
          entityType: 'Service',
          propertyMatchers: [{ name: 'name', value: 'checkout', op: '=' }],
          havingAssertion: true,
        },
      ],
    });
  });

  it('sends a multi-segment service name whole', () => {
    expect(advancedAnnotationQuery('Service', 'team/app/worker').filterCriteria[0].propertyMatchers).toEqual([
      { name: 'name', value: 'team/app/worker', op: '=' },
    ]);
  });
});
