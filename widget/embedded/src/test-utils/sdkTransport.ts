import type { AxiosAdapter } from 'axios';

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export type SentRequest = {
  method: string;
  baseURL: string;
  url: string;
  body: unknown;
};

/*
 * `@rango-dev/sdk` sends its requests through legacy `rango-sdk`, which builds an
 * instance from its own copy of axios. The stub goes on that copy's defaults, so
 * it reaches every client created after this call.
 */
export async function stubSdkTransport(
  respond: (request: SentRequest) => unknown
): Promise<SentRequest[]> {
  const rangoSdk = createRequire(import.meta.url).resolve(
    'rango-sdk/package.json'
  );
  const axiosPackage = createRequire(rangoSdk).resolve('axios/package.json');
  const axiosUrl = pathToFileURL(join(dirname(axiosPackage), 'index.js')).href;
  const { default: axios } = await import(/* @vite-ignore */ axiosUrl);

  const sent: SentRequest[] = [];
  const adapter: AxiosAdapter = async (config) => {
    const request: SentRequest = {
      method: config.method ?? '',
      baseURL: config.baseURL ?? '',
      url: config.url ?? '',
      body: typeof config.data === 'string' ? JSON.parse(config.data) : null,
    };
    sent.push(request);
    return {
      data: respond(request),
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
      request: {},
    };
  };
  axios.defaults.adapter = adapter;
  return sent;
}
