export const WC_PROJECT_ID = 'e24844c5deb5193c1c14840a7af6a40b';
export const TREZOR_MANIFEST = {
  appUrl: 'https://widget.rango.exchange/',
  email: 'hi+trezorwidget@rango.exchange',
};
export const TON_CONNECT_MANIFEST_URL =
  'https://raw.githubusercontent.com/rango-exchange/assets/refs/heads/main/manifests/tonconnect/manifest.json';

/**
 * RPC urls for wallets that can't read the chain through themselves, such as
 * Ledger and Trezor. Only Ethereum is configured here, on a public node.
 */
export const RPC_URLS = {
  evm: { 1: ['https://ethereum-rpc.publicnode.com'] },
};

/**
 * TEMPORARY: Ledger Wallet credentials so Ledger Wallet can be tested on this
 * PR's preview. Remove before merging.
 */
export const LEDGER_WALLET = {
  dAppIdentifier: 'rango-exchange',
  apiKey: '13ade4ea21f703f8bb27ebc8c0fd7f957959f721a3d17489c34d1c0b41585b1d',
};
