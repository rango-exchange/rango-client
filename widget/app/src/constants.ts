export const WC_PROJECT_ID = 'e24844c5deb5193c1c14840a7af6a40b';
export const TREZOR_MANIFEST = {
  appUrl: 'https://widget.rango.exchange/',
  email: 'hi+trezorwidget@rango.exchange',
};
export const TON_CONNECT_MANIFEST_URL =
  'https://raw.githubusercontent.com/rango-exchange/assets/refs/heads/main/manifests/tonconnect/manifest.json';

/*
 * The config is read from the url, so anyone can craft a link with arbitrary values.
 * These fields can be abused (e.g. pointing the widget to a malicious api or prefilling
 * an attacker's destination address), so we never accept them from the url.
 */
export const UNSAFE_URL_CONFIG_KEYS = [
  'apiUrl',
  'defaultCustomDestinations',
  '__UNSTABLE_OR_INTERNAL__',
] as const;
