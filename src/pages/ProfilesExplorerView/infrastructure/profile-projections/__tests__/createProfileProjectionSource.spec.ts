import type { FunctionTreeRequest } from '@grafana/flamegraph';
import { mockGrafanaFetch } from '@shared/infrastructure/http/testing/mockGrafanaFetch';

import { createProfileProjectionSource, ProjectionSnapshot } from '../createProfileProjectionSource';

const left = {
  profileTypeId: 'process_cpu:cpu:nanoseconds:cpu:nanoseconds',
  labelSelector: '{service_name="svc"}',
  start: 1790089200000,
  end: 1790100000000,
};

const right = { ...left, labelSelector: '{service_name="svc", pod="b"}', start: 1790094600000 };

function mockFetch(json: unknown) {
  return mockGrafanaFetch(() => json);
}

function requestOf(fetch: jest.Mock) {
  const [url, options] = fetch.mock.calls[0];
  return { url, body: JSON.parse(options.body), signal: options.signal };
}

describe('createProfileProjectionSource', () => {
  describe('single profiles', () => {
    const snapshot: ProjectionSnapshot = {
      dataSourceUid: 'uid-single',
      left: { ...left, spanSelector: ['span'], profileIdSelector: [] },
    };

    it('requests root-path trees for a call site with an explicit depth and no node budget', async () => {
      const fetch = mockFetch({
        functionTree: {
          callees: {
            root: {
              name: 'b',
              total: '40',
              self: '5',
              hasChildren: true,
              children: [{ name: 'c', total: '35', self: '35' }],
            },
          },
        },
      });
      const controller = new AbortController();

      const response = await createProfileProjectionSource(snapshot).getFunctionTree(
        { selection: 'rootPath', path: ['a', 'b'], direction: 'callees', depth: 4 },
        controller.signal
      );

      const request = requestOf(fetch);
      expect(request.url).toBe(
        '/api/datasources/proxy/uid/uid-single/querier.v1.QuerierService/SelectMergeStacktraces'
      );
      expect(request.signal.aborted).toBe(false);
      controller.abort();
      expect(request.signal.aborted).toBe(true);
      expect(request.body).toEqual({
        profileTypeID: left.profileTypeId,
        labelSelector: left.labelSelector,
        start: '1790089200000',
        end: '1790100000000',
        spanSelector: ['span'],
        stackTraceSelector: { callSite: [{ name: 'a' }, { name: 'b' }] },
        format: 'PROFILE_FORMAT_FUNCTION_TREE',
        formatOptions: {
          functionTree: {
            selection: 'FUNCTION_TREE_SELECTION_ROOT_PATH',
            direction: 'FUNCTION_TREE_DIRECTION_CALLEES',
            maxDepth: 4,
          },
        },
      });
      expect(response).toEqual({
        left: {
          callees: {
            name: 'b',
            total: 40,
            self: 5,
            hasChildren: true,
            children: [{ name: 'c', total: 35, self: 35, hasChildren: false, children: [] }],
          },
        },
      });
    });

    it('selects the profile root without a call site', async () => {
      const fetch = mockFetch({ functionTree: { callees: { root: { total: '10' } } } });

      const response = await createProfileProjectionSource(snapshot).getFunctionTree(
        { selection: 'rootPath', path: [], direction: 'callees', depth: 4 },
        new AbortController().signal
      );

      expect(requestOf(fetch).body.stackTraceSelector).toBeUndefined();
      expect(response.left.callees).toEqual({ name: '', total: 10, self: 0, hasChildren: false, children: [] });
    });

    it('reports requested directions without samples as empty', async () => {
      mockFetch({ functionTree: { callers: {}, callees: {} } });

      const response = await createProfileProjectionSource(snapshot).getFunctionTree(
        { selection: 'functionChain', path: ['missing'], direction: 'both', depth: 4 },
        new AbortController().signal
      );

      expect(response).toEqual({ left: { callers: null, callees: null } });
    });

    it('requests all functions without a limit', async () => {
      const fetch = mockFetch({
        functions: { total: '100', totalFunctions: '1', functions: [{ name: 'f', total: '10', self: '2' }] },
      });

      const response = await createProfileProjectionSource(snapshot).getFunctions(new AbortController().signal);

      expect(requestOf(fetch).body).toEqual({
        profileTypeID: left.profileTypeId,
        labelSelector: left.labelSelector,
        start: '1790089200000',
        end: '1790100000000',
        spanSelector: ['span'],
        format: 'PROFILE_FORMAT_FUNCTIONS',
      });
      expect(response).toEqual({ left: { total: 100, functions: [{ name: 'f', total: 10, self: 2 }] } });
    });

    it('rejects responses without the requested projection', async () => {
      mockFetch({ flamegraph: {} });

      await expect(
        createProfileProjectionSource(snapshot).getFunctionTree(
          { selection: 'rootPath', path: [], direction: 'callees', depth: 4 },
          new AbortController().signal
        )
      ).rejects.toThrow('no function tree');
    });

    it('rejects values that cannot be represented exactly', async () => {
      mockFetch({ functionTree: { callees: { root: { total: '9007199254740993' } } } });

      await expect(
        createProfileProjectionSource(snapshot).getFunctionTree(
          { selection: 'rootPath', path: [], direction: 'callees', depth: 4 },
          new AbortController().signal
        )
      ).rejects.toThrow('Invalid value');
    });
  });

  describe('retirement', () => {
    const snapshot: ProjectionSnapshot = { dataSourceUid: 'uid-retired', left };
    const request: FunctionTreeRequest = { selection: 'rootPath', path: [], direction: 'callees', depth: 4 };

    it('aborts requests in flight', async () => {
      mockGrafanaFetch().mockImplementation(
        (_url, options) =>
          new Promise((_resolve, reject) =>
            options!.signal!.addEventListener('abort', () => reject(options!.signal!.reason))
          )
      );
      const source = createProfileProjectionSource(snapshot);

      const pending = source.getFunctionTree(request, new AbortController().signal);
      source.retire();

      await expect(pending).rejects.toThrow('The profile was replaced');
    });

    it('rejects later requests without sending them', async () => {
      const fetch = mockFetch({});
      const source = createProfileProjectionSource(snapshot);
      source.retire();

      await expect(source.getFunctions(new AbortController().signal)).rejects.toThrow('The profile was replaced');
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('diff profiles', () => {
    const snapshot: ProjectionSnapshot = { dataSourceUid: 'uid-diff', left, right };

    it('sends the format with the left side and the call site with both sides', async () => {
      const fetch = mockFetch({
        functionTree: {
          left: { callers: { root: { name: 'f', total: '3' } } },
          right: { callers: {} },
        },
      });

      const response = await createProfileProjectionSource(snapshot).getFunctionTree(
        { selection: 'functionChain', path: ['c', 'f'], direction: 'callers', depth: 4 },
        new AbortController().signal
      );

      const request = requestOf(fetch);
      expect(request.url).toBe('/api/datasources/proxy/uid/uid-diff/querier.v1.QuerierService/Diff');
      const callSite = { callSite: [{ name: 'c' }, { name: 'f' }] };
      expect(request.body).toEqual({
        left: {
          profileTypeID: left.profileTypeId,
          labelSelector: left.labelSelector,
          start: '1790089200000',
          end: '1790100000000',
          stackTraceSelector: callSite,
          format: 'PROFILE_FORMAT_FUNCTION_TREE',
          formatOptions: {
            functionTree: {
              selection: 'FUNCTION_TREE_SELECTION_FUNCTION_CHAIN',
              direction: 'FUNCTION_TREE_DIRECTION_CALLERS',
              maxDepth: 4,
            },
          },
        },
        right: {
          profileTypeID: right.profileTypeId,
          labelSelector: right.labelSelector,
          start: '1790094600000',
          end: '1790100000000',
          stackTraceSelector: callSite,
        },
      });
      expect(response).toEqual({
        left: { callers: { name: 'f', total: 3, self: 0, hasChildren: false, children: [] } },
        right: { callers: null },
      });
    });

    it('keeps both function tables with their own totals', async () => {
      mockFetch({
        functions: {
          left: { total: '100', functions: [{ name: 'f', total: '10' }] },
          right: { total: '50', functions: [{ name: 'f' }] },
        },
      });

      const response = await createProfileProjectionSource(snapshot).getFunctions(new AbortController().signal);

      expect(response).toEqual({
        left: { total: 100, functions: [{ name: 'f', total: 10, self: 0 }] },
        right: { total: 50, functions: [{ name: 'f', total: 0, self: 0 }] },
      });
    });
  });
});
