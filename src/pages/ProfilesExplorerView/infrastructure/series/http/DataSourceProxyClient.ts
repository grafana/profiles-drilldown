import { grafanaFetch } from '@shared/infrastructure/http/grafanaFetch';
import { HttpClient } from '@shared/infrastructure/http/HttpClient';
import type { HttpRequestInput } from '@shared/infrastructure/types';
import { PYROSCOPE_DATA_SOURCES_TYPE } from 'src/constants';

export function splitPathAndQuery(url: string) {
  const [target = ''] = url.split('#', 1);
  const start = target.indexOf('?');
  if (start === -1) {
    return { pathname: target, search: '' };
  }

  return { pathname: target.slice(0, start), search: target.slice(start) };
}

export function removeLeadingSlash(path: string) {
  return path.startsWith('/') ? path.slice(1) : path;
}

export function parseProxyRoute(url: string) {
  const { pathname, search } = splitPathAndQuery(url);
  const routePath = removeLeadingSlash(pathname);

  if (!search || search === '?') {
    return { routePath };
  }

  return { routePath, params: Object.fromEntries(new URLSearchParams(search)) };
}

export class DataSourceProxyClient extends HttpClient {
  dataSourceUid: string;

  constructor({ dataSourceUid }: { dataSourceUid: string }) {
    super('', { 'content-type': 'application/json' });
    this.dataSourceUid = dataSourceUid;
  }

  protected request({ url, options }: HttpRequestInput): Promise<Response> {
    return grafanaFetch({
      pluginId: PYROSCOPE_DATA_SOURCES_TYPE,
      uid: this.dataSourceUid,
      ...parseProxyRoute(url),
      options,
    });
  }
}
