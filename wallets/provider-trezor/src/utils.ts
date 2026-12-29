import { Hub3Error } from '@hub3js/core';

import {
  ETHEREUM_CHAIN_ID,
  TREZOR_USER_CANCELLATION_CODES,
} from './constants.js';
import { getDerivationPath } from './state.js';

type DeviceAccounts = {
  accounts: string[];
  chainId: string;
  derivationPath: string;
};

// Trezor resolves a failed connect call instead of throwing; its `code`, not its `message` text, says whether the user cancelled.
export function throwTrezorConnectionError(error: {
  message: string;
  code?: string;
}): never {
  const type =
    error.code && TREZOR_USER_CANCELLATION_CODES.includes(error.code)
      ? 'PROVIDER_USER_REJECTED_REQUEST'
      : 'PROVIDER_UNEXPECTED';
  throw new Hub3Error(type, error.message, { cause: error });
}

export const trezorErrorMessages: { [statusCode: string]: string } = {
  Failure_ActionCancelled: 'User rejected the transaction.',
};

export async function getTrezorModule() {
  const { default: TrezorConnect } = await import('@trezor/connect-web');
  return TrezorConnect;
}

export async function getEthereumAccounts(): Promise<DeviceAccounts> {
  const TrezorConnect = await getTrezorModule();
  const derivationPath = getDerivationPath();
  const result = await TrezorConnect.ethereumGetAddress({
    path: derivationPath,
  });

  if (!result.success) {
    throwTrezorConnectionError(result.error);
  }

  return {
    accounts: [result.payload.address],
    chainId: ETHEREUM_CHAIN_ID,
    derivationPath,
  };
}

export const getTrezorNormalizedDerivationPath = (
  path: string // TrezorConnect needs master node to be added to derivation path
) => (path && !path.startsWith('m/') ? 'm/' + path : path);
