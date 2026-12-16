import type { WidgetConfig } from '@rango-dev/widget-embedded';

import { UNSAFE_URL_CONFIG_KEYS } from './constants';

export function isConfigObject(value: unknown): value is WidgetConfig {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function removeUnsafeConfigKeys(config: WidgetConfig): WidgetConfig {
  const safeConfig = { ...config };
  UNSAFE_URL_CONFIG_KEYS.forEach((key) => {
    if (key in safeConfig) {
      console.warn(
        `Widget config param "${key}" is not supported and ignored.`
      );
      delete safeConfig[key];
    }
  });
  return safeConfig;
}
