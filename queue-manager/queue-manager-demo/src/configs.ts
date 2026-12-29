export interface Configs {
  API_KEY: string;
}

/*
 * this API key is limited and
 * it is only for test purpose
 */
const RANGO_PUBLIC_API_KEY = 'c6381a79-2817-4602-83bf-6a641a409e32';
export const WC_PROJECT_ID = 'e24844c5deb5193c1c14840a7af6a40b';
export const TREZOR_MANIFEST = {
  appUrl: 'https://widget.rango.exchange/',
  email: 'hi+trezorwidget@rango.exchange',
  appName: 'Rango Exchange',
  appIcon:
    'https://raw.githubusercontent.com/rango-exchange/assets/main/branding/icons/icon.png',
};
export const TON_CONNECT_MANIFEST_URL =
  'https://raw.githubusercontent.com/rango-exchange/assets/refs/heads/main/manifests/tonconnect/manifest.json';
let configs: Configs = {
  API_KEY: RANGO_PUBLIC_API_KEY,
};

export function getConfig(name: keyof Configs) {
  return configs[name];
}

export function setConfig<K extends keyof Configs>(name: K, value: Configs[K]) {
  configs[name] = value;

  return value;
}

export function initConfig(nextConfigs: Configs) {
  configs = structuredClone(nextConfigs);
  return configs;
}

/**
 * RPC urls for wallets that can't read the chain through themselves, such as
 * Ledger and Trezor. Only Ethereum is configured here, on a public node.
 */
export const RPC_URLS = {
  evm: { 1: ['https://ethereum-rpc.publicnode.com'] },
};
