import { RangoClient as SdkClient } from '@rango-dev/sdk';
import { RangoClient } from 'rango-sdk';

import { getConfig } from '../utils/configs';

import { eventEmitter } from './eventEmitter';
import { getWallet } from './sdkWallets';

let rango: RangoClient | undefined = undefined;
let sdkClient: SdkClient | undefined = undefined;

export const httpService = () => {
  if (rango) {
    return rango;
  }
  rango = new RangoClient(getConfig('API_KEY'), getConfig('BASE_URL'));
  return rango;
};

export const sdk = () => {
  if (!sdkClient) {
    sdkClient = new SdkClient({
      apiKey: getConfig('API_KEY'),
      baseUrl: getConfig('BASE_URL') || undefined,
      execution: { getWallet, emitter: eventEmitter, pauseOnStart: true },
    });
  }
  return sdkClient;
};
