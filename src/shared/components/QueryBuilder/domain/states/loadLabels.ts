import { assign, State, StateNodeConfig } from 'xstate';

import { getMessages } from '../../ui/constants';
import { defaultContext } from '../stateMachine';
import { QueryBuilderContext, QueryBuilderEvent, SuggestionKind, Suggestions } from '../types';

export const loadLabels: StateNodeConfig<
  QueryBuilderContext,
  State<QueryBuilderContext, QueryBuilderEvent>,
  QueryBuilderEvent
> = {
  entry: assign({
    suggestions: () => ({
      ...defaultContext.suggestions,
      isVisible: true,
      isLoading: true,
    }),
  }),
  always: 'displayLabels',
};

const invoke: NonNullable<typeof loadLabels.invoke> = {
  id: 'fetchLabels',
  src: 'fetchLabels',
  onDone: {
    actions: assign({
      suggestions: (context, event) => ({
        ...context.suggestions,
        items: (event.data as Suggestions).filter(
          ({ value }) => !context.filters.some((filter) => filter.attribute?.value === value)
        ),
        isLoading: false,
      }),
    }),
  },
  onError: {
    actions: assign({
      suggestions: (context, event) => ({
        ...context.suggestions,
        isLoading: false,
        error: event.data,
      }),
    }),
  },
};

export const displayLabels: StateNodeConfig<
  QueryBuilderContext,
  State<QueryBuilderContext, QueryBuilderEvent>,
  QueryBuilderEvent
> = {
  invoke,
  entry: assign({
    suggestions: (context) => ({
      ...context.suggestions,
      type: SuggestionKind.attribute,
      isVisible: true,
      placeholder: getMessages().SELECT_LABEL,
    }),
  }),
  on: {
    DISCARD_SUGGESTIONS: 'idle',
    SUGGESTIONS_PROGRESS: {
      actions: assign({
        suggestions: (context, event) => ({
          ...context.suggestions,
          items: event.data.filter(({ value }) => !context.filters.some((filter) => filter.attribute?.value === value)),
          isLoading: false,
        }),
      }),
    },
    SELECT_SUGGESTION: [
      {
        cond: 'isEditing',
        target: 'loadOperators',
        actions: ['editFilterAttribute'],
      },
      {
        target: 'loadOperators',
        actions: ['setFilterAttribute'],
      },
    ],
    REMOVE_LAST_FILTER: {
      target: 'idle',
      actions: ['removeLastFilter'],
    },
  },
};
