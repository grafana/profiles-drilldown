import type { FunctionTreeRequest, ProfileProjectionSource } from '@grafana/flamegraph';

import { DataSourceProxyClientBuilder } from '../series/http/DataSourceProxyClientBuilder';
import { normalizeFunctionsResponse, normalizeFunctionTreeResponse } from './normalize';
import { ProfileProjectionsApiClient } from './ProfileProjectionsApiClient';

export type ProfileSelection = {
  profileTypeId: string;
  labelSelector: string;
  start: number;
  end: number;
  spanSelector?: string[];
  profileIdSelector?: string[];
};

export type ProjectionSnapshot = {
  dataSourceUid: string;
  left: ProfileSelection;
  right?: ProfileSelection;
};

const SELECTIONS: Record<FunctionTreeRequest['selection'], string> = {
  rootPath: 'FUNCTION_TREE_SELECTION_ROOT_PATH',
  functionChain: 'FUNCTION_TREE_SELECTION_FUNCTION_CHAIN',
};

const DIRECTIONS: Record<FunctionTreeRequest['direction'], string> = {
  callees: 'FUNCTION_TREE_DIRECTION_CALLEES',
  callers: 'FUNCTION_TREE_DIRECTION_CALLERS',
  both: 'FUNCTION_TREE_DIRECTION_BOTH',
};

export type RetirableProjectionSource = ProfileProjectionSource & {
  retire: () => void;
};

export function createProfileProjectionSource(snapshot: ProjectionSnapshot): RetirableProjectionSource {
  const client = DataSourceProxyClientBuilder.build(snapshot.dataSourceUid, ProfileProjectionsApiClient);
  const { left, right } = snapshot;
  const retirement = new AbortController();

  const select = (options: object, extra: object = {}) =>
    right
      ? { left: { ...toRequest(left), ...extra, ...options }, right: { ...toRequest(right), ...extra } }
      : { ...toRequest(left), ...extra, ...options };

  const send = (body: object, signal: AbortSignal) => {
    const combined = AbortSignal.any([signal, retirement.signal]);
    combined.throwIfAborted();
    return right ? client.diff(body, combined) : client.selectMergeStacktraces(body, combined);
  };

  return {
    retire: () => retirement.abort(new Error('The profile was replaced')),

    async getFunctionTree(request, signal) {
      const options = {
        format: 'PROFILE_FORMAT_FUNCTION_TREE',
        formatOptions: {
          functionTree: {
            selection: SELECTIONS[request.selection],
            direction: DIRECTIONS[request.direction],
            maxDepth: request.depth,
          },
        },
      };
      const extra = request.path.length
        ? { stackTraceSelector: { callSite: request.path.map((name) => ({ name })) } }
        : {};
      const json = await send(select(options, extra), signal);
      return normalizeFunctionTreeResponse(json, Boolean(right));
    },

    async getFunctions(signal) {
      const json = await send(select({ format: 'PROFILE_FORMAT_FUNCTIONS' }), signal);
      return normalizeFunctionsResponse(json, Boolean(right));
    },
  };
}

function toRequest(selection: ProfileSelection) {
  return {
    profileTypeID: selection.profileTypeId,
    labelSelector: selection.labelSelector,
    start: String(selection.start),
    end: String(selection.end),
    ...(selection.spanSelector?.length && { spanSelector: selection.spanSelector }),
    ...(selection.profileIdSelector?.length && { profileIdSelector: selection.profileIdSelector }),
  };
}
