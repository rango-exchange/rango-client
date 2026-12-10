import { RangoClient as SdkClient } from '@rango-dev/sdk';

import { getConfig } from '../utils/configs';

let sdkClient: SdkClient | undefined = undefined;

export const sdk = () => {
  if (!sdkClient) {
    sdkClient = new SdkClient({
      apiKey: getConfig('API_KEY'),
      baseUrl: getConfig('BASE_URL') || undefined,
    });
  }
  return sdkClient;
};
