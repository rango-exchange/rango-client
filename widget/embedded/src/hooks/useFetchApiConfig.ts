import { useUiStore } from '../store/ui';
import { getConfig } from '../utils/configs';

export type Watermark = 'NONE' | 'FULL';

type ConfigResponse = {
  config: {
    watermark: Watermark;
    banners: {
      profile: boolean;
    };
  };
};

interface UseFetchApiConfig {
  fetchApiConfig: () => Promise<void>;
}

export function useFetchApiConfig(): UseFetchApiConfig {
  const { setWatermark, setShowProfileBanner } = useUiStore();

  const fetchApiConfig: UseFetchApiConfig['fetchApiConfig'] = async () => {
    const response = await fetch(
      `${getConfig('BASE_URL')}/meta/dapp/config?apiKey=${getConfig(
        'API_KEY'
      )}`,
      {
        // Plain fetch doesn't go through httpService, so mirror its withCredentials for 'next' mode.
        credentials:
          getConfig('APP_MODE') === 'next' ? 'include' : 'same-origin',
      }
    );

    if (!response.ok) {
      throw new Error(`Request failed with status: ${response.status} `);
    }

    const data: ConfigResponse = await response.json();

    setWatermark(data.config.watermark);
    setShowProfileBanner(data.config.banners.profile);
  };
  return { fetchApiConfig };
}
