import { RangoClient as SdkClient } from '@rango-dev/sdk';
import { buildIndexedDBPersistor } from '@rango-dev/sdk-persistor';

import { getQueuesManagerSwapsAndConvertToPersistedExecutions } from '../libs/queuesManagerSwaps';
import { getConfig } from '../utils/configs';

import { eventEmitter } from './eventEmitter';
import { getWallet } from './sdkWallets';

let sdkClient: SdkClient | undefined = undefined;

export const sdk = () => {
  if (!sdkClient) {
    sdkClient = new SdkClient({
      apiKey: getConfig('API_KEY'),
      baseUrl: getConfig('BASE_URL') || undefined,
      execution: {
        getWallet,
        emitter: eventEmitter,
        pauseOnStart: true,
        persistor: buildIndexedDBPersistor({
          getInitialData: getQueuesManagerSwapsAndConvertToPersistedExecutions,
        }),
      },
    });
  }
  return sdkClient;
};
