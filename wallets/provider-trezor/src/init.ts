import { getTrezorManifest } from './provider.js';
import { getTrezorModule } from './utils.js';

const LOCAL_NETWORK_BLOCKED_CODE = 'Browser_LocalNetworkPermissionMissing';

let isTrezorInitialized = false;

function isLocalNetworkBlocked(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    error.code === LOCAL_NETWORK_BLOCKED_CODE
  );
}

/*
 * Every namespace (EVM, UTXO) shares one initialization, because each `TrezorConnect.init`
 * call tries to connect to Trezor Suite again.
 */
export async function initTrezor() {
  if (isTrezorInitialized) {
    return;
  }
  const TrezorConnect = await getTrezorModule();
  const manifest = getTrezorManifest();

  try {
    await TrezorConnect.init({ manifest });
  } catch (error) {
    if (!isLocalNetworkBlocked(error)) {
      throw error;
    }
    /*
     * Trezor Connect first tries Suite desktop on `127.0.0.1` and falls back to Suite Web
     * when it isn't running. It throws instead when the browser denies local network access
     * (the user blocked it, or the widget is in an iframe without that permission).
     * Suite Web doesn't need that access, so use it directly.
     */
    await TrezorConnect.init({ manifest, coreMode: 'suite-web' });
  }
  isTrezorInitialized = true;
}
