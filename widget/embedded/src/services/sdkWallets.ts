import type { Bip122NetworkName } from '@hub3js/bip122';
import type { Provider, WalletType } from '@hub3js/core';
import type { GetWallet, Namespace, WalletByNamespace } from '@rango-dev/sdk';

import { hub3Bip122Adapter } from '@rango-dev/sdk-adapter-hub3/bip122';
import { hub3EvmAdapter } from '@rango-dev/sdk-adapter-hub3/evm';
import { hub3SolanaAdapter } from '@rango-dev/sdk-adapter-hub3/solana';
import { hub3StarknetAdapter } from '@rango-dev/sdk-adapter-hub3/starknet';
import { hub3StellarAdapter } from '@rango-dev/sdk-adapter-hub3/stellar';
import { hub3SuiAdapter } from '@rango-dev/sdk-adapter-hub3/sui';
import { hub3TonAdapter } from '@rango-dev/sdk-adapter-hub3/ton';
import { hub3TronAdapter } from '@rango-dev/sdk-adapter-hub3/tron';
import { hub3XrplAdapter } from '@rango-dev/sdk-adapter-hub3/xrpl';
import { useWallets } from '@rango-dev/wallets-react';

import { sdk } from './httpService';

// wallets-react's providers are reachable only through React context, so a hook copies `hubProvider` here.
let hubProvider: ((type: WalletType) => Provider) | undefined;

export function useSdkWallets() {
  hubProvider = useWallets().hubProvider;
}

const adapters: {
  [N in Namespace]: (
    provider: Provider,
    blockchain: string
  ) => WalletByNamespace[N];
} = {
  evm: (provider) => hub3EvmAdapter(provider),
  bip122: (provider, blockchain) =>
    hub3Bip122Adapter(provider, blockchain as Bip122NetworkName),
  tron: (provider) => hub3TronAdapter(provider),
  xrpl: (provider) => hub3XrplAdapter(provider),
  stellar: (provider) => hub3StellarAdapter(provider),
  solana: (provider) => hub3SolanaAdapter(provider),
  starknet: (provider) => hub3StarknetAdapter(provider),
  ton: (provider) => hub3TonAdapter(provider),
  sui: (provider) => hub3SuiAdapter(provider),
};

export const getWallet: GetWallet = ({ namespace, blockchain, walletId }) =>
  adapters[namespace](hubProvider!(walletId), blockchain);

/*
 * The SDK doesn't unblock BLOCKED Swaps on its own: execute each one again, after a load and when a wallet connects or disconnects.
 * No tab check, because `execute` on a stored Swap does nothing while the SDK is paused.
 */
export async function unblockSwaps() {
  const swapHistory = await sdk().history.getAll();
  await Promise.all(
    swapHistory
      .filter(({ _queue }) => _queue.status === 'BLOCKED')
      .map(async ({ _queue }) => sdk().execute(_queue.id))
  );
}
