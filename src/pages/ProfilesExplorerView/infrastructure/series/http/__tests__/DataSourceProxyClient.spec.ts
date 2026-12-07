import { mockGrafanaFetch } from '@shared/infrastructure/http/testing/mockGrafanaFetch';

import {
  DataSourceProxyClient,
  parseProxyRoute,
  removeLeadingSlash,
  splitPathAndQuery,
} from '../DataSourceProxyClient';

describe('splitPathAndQuery', () => {
  it('should split at the first question mark and exclude the fragment', () => {
    expect(splitPathAndQuery('/render?query=a?b#section')).toStrictEqual({ pathname: '/render', search: '?query=a?b' });
  });

  it('should return an empty search when the path has no query', () => {
    expect(splitPathAndQuery('/render')).toStrictEqual({ pathname: '/render', search: '' });
  });
});

describe('removeLeadingSlash', () => {
  it('should remove exactly one leading slash', () => {
    expect(removeLeadingSlash('//pyroscope/render')).toBe('/pyroscope/render');
  });

  it('should leave a relative path unchanged', () => {
    expect(removeLeadingSlash('pyroscope/render')).toBe('pyroscope/render');
  });
});

describe('parseProxyRoute', () => {
  it('should decode query values without decoding the path', () => {
    expect(parseProxyRoute('/profiles%20api?query=a..b%25%23')).toStrictEqual({
      routePath: 'profiles%20api',
      params: { query: 'a..b%#' },
    });
  });

  it('should omit params for a bare question mark', () => {
    expect(parseProxyRoute('/render?')).toStrictEqual({ routePath: 'render' });
  });

  it('should retain a query key with an empty value', () => {
    expect(parseProxyRoute('/render?query=')).toStrictEqual({ routePath: 'render', params: { query: '' } });
  });
});

describe('DataSourceProxyClient', () => {
  it('should send only the JSON content type by default', () => {
    const client = new DataSourceProxyClient({ dataSourceUid: 'pyroscope-abc' });

    expect(client.defaultHeaders).toEqual({
      'content-type': 'application/json',
    });
  });

  it('should separate the render path from decoded query values', async () => {
    const fetch = mockGrafanaFetch();
    const client = new DataSourceProxyClient({ dataSourceUid: 'pyroscope-abc' });
    const query = new URLSearchParams({ format: 'dot', query: 'cpu{pod=~"a..b%"}' });

    await client.fetch(`/pyroscope/render?${query}`, { headers: { accept: 'text/plain' } });

    expect(fetch).toHaveBeenCalledWith({
      pluginId: 'grafana-pyroscope-datasource',
      uid: 'pyroscope-abc',
      routePath: 'pyroscope/render',
      params: { format: 'dot', query: 'cpu{pod=~"a..b%"}' },
      options: expect.objectContaining({
        headers: { 'content-type': 'application/json', accept: 'text/plain' },
        signal: expect.any(AbortSignal),
      }),
    });
  });
});
