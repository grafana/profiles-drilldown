import { MultiValueVariableState } from '@grafana/scenes';
import { firstValueFrom, Subject } from 'rxjs';

import { ProfileMetricVariable } from './ProfileMetricVariable';

type InterceptFn = (stateUpdate: Partial<MultiValueVariableState>) => void;

function callIntercept(model: ProfileMetricVariable, stateUpdate: Partial<MultiValueVariableState>) {
  (model as unknown as { interceptStateUpdateAfterValidation: InterceptFn }).interceptStateUpdateAfterValidation(
    stateUpdate
  );
}

describe('ProfileMetricVariable', () => {
  describe('interceptStateUpdateAfterValidation', () => {
    it('uses the default profile type when URL sync sets an empty value', () => {
      const model = new ProfileMetricVariable();
      const stateUpdate: Partial<MultiValueVariableState> = { value: '' };

      callIntercept(model, stateUpdate);

      expect(stateUpdate.value).toBe(ProfileMetricVariable.DEFAULT_VALUE);
    });

    it('does not override the value when only options are updated', () => {
      const model = new ProfileMetricVariable();
      model.setState({ value: 'block:delay:nanoseconds:contentions:count' });

      const stateUpdate: Partial<MultiValueVariableState> = {
        options: [{ value: 'process_cpu:cpu:nanoseconds:cpu:nanoseconds', label: 'CPU' }],
      };

      callIntercept(model, stateUpdate);

      expect(stateUpdate.value).toBeUndefined();
    });
  });

  describe('non-blocking catalog refresh when profileMetricId is already set', () => {
    it('completes validateAndUpdate immediately without setting loading=true and updates options in background', async () => {
      const optionsStream = new Subject<Array<{ value: string; label: string }>>();
      const model = new ProfileMetricVariable();
      model.setState({ value: ProfileMetricVariable.DEFAULT_VALUE });
      jest.spyOn(model, 'getValueOptions').mockReturnValue(optionsStream);

      const validationResult = await firstValueFrom(model.validateAndUpdate());
      expect(validationResult).toEqual({});
      expect(model.state.loading).toBe(false);

      optionsStream.next([{ value: ProfileMetricVariable.DEFAULT_VALUE, label: 'CPU' }]);
      optionsStream.complete();
      await Promise.resolve();
      await Promise.resolve();

      expect(model.state.options).toEqual([{ value: ProfileMetricVariable.DEFAULT_VALUE, label: 'CPU' }]);
      expect(model.state.loading).toBe(false);
    });
  });
});
