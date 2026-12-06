# Introduction

A single interface for Web 3.0 wallets that seamlessly integrates 20+ wallets, bringing 50+ blockchains to handle complex tasks such as connecting wallets and performing transactions.

# Getting Started

First, you need to add `@rango-dev/wallets-react` to your project

```
yarn add @rango-dev/wallets-react

# or using NPM
npm install @rango-dev/wallets-react
```

You can only add some specific wallets you need or add all of them at once using:

```
yarn add @rango-dev/provider-all
```

If you need some specific wallets, take a look at `/wallets/` directory to see the list of available wallets (starts with `provider-*`).
For example, if you only need `phantom` and `metamask`, you can only add them separately using:

```
yarn add @rango-dev/provider-metamask
yarn add @rango-dev/provider-phantom
```

Then you need to pass them as a list to `wallets-react`. see next section.

# Usage

After adding the dependencies, you can use them. Using all supported wallets (`provider-all`):

```js
import { Provider } from '@rango-dev/wallets-react';
import { allProviders, toNamespacesRPCUrls } from '@rango-dev/provider-all';

// Optional. Wallets without an RPC of their own (Ledger, Trezor) read each EVM
// chain through these urls, keyed by chain id. No url is built in.
const rpcURLs = toNamespacesRPCUrls({
  evm: { 1: ['https://your-ethereum-rpc'], 56: ['https://your-bsc-rpc'] },
});
const providers = allProviders().map((build) => build(rpcURLs));

export function App() {
  const blockchains = [...] // An array of blockchains
  return (
    <Provider providers={providers} allBlockChains={blockchains}>
        ...
    </Provider>
  );
}

```

or some specific wallets:

```js
import { Provider } from '@rango-dev/wallets-react';
import { buildProvider as metamask } from '@rango-dev/provider-metamask';
import { buildProvider as phantom } from '@rango-dev/provider-phantom';
import { mainnet } from 'viem/chains';

// RPC endpoints per namespace, shared by every provider. They're optional:
// wallets with their own RPC (e.g. MetaMask) don't need them, while wallets
// without one (Ledger, Trezor) read from them and reject reads on chains
// without urls.
const rpcURLs = {
  evm: [{ chain: mainnet, rpcUrls: ['https://your-ethereum-rpc'] }],
};
const providers = [metamask(rpcURLs), phantom()];

export function App() {
  const blockchains = [...] // An array of blockchains
  return (
    <Provider providers={providers} allBlockChains={blockchains}>
        ...
    </Provider>
  );
}
```

and now you can access to wallets by using `useWallets`.

```js
import { useWallets } from '@rango-dev/wallets-react';

function Example() {
  const { connect, state, disconnect } = useWallets();
  const walletState = state('metamask');

  const handleConnectWallet = async () => {
    if (walletState.connecting) return;
    try {
      if (!walletState.connected) {
        if (walletState.installed) {
          await connect(type);
        }
      } else {
        disconnect('metamask');
      }
    } catch (err) {
      setError('Error: ' + (err.message || 'Failed to connect wallet'));
    }
  };

  return <button onClick={handleConnectWallet}>connect</button>;
}
```

# Auto-Connect

With the use of auto-connect, after reloading the app, wallet provider will automatically attempt to connect to the last connected wallets. To use the auto-connect feature, you need to pass the `autoConnect` property to wallet provider:

```js
import { Provider } from '@rango-dev/wallets-react';
import { allProviders } from '@rango-dev/provider-all';

const providers = allProviders().map((build) => build());

export function App() {
  const blockchains = [...] // An array of blockchains
  return (
    <Provider providers={providers} allBlockChains={blockchains} autoConnect>
        ...
    </Provider>
  );
}

```

For better user experience, wallet provider tries to connect to a wallet only when that wallet doesn’t need to open a confirmation pop-up. Please note that only some wallets support this feature for now.

# Example

- Demo for wallets: [Source](https://github.com/rango-exchange/rango-client/tree/next/wallets/demo)

# Wallets API Status

**Status:** ✅ Support, ⚠️ Partial Support, ❌ Unsupported, 🚧 Not Implemented

## By Group

| Wallet                                              | EVM | UTXO | Solana | TON | Tron | SUI | StarkNet | Stellar |
| --------------------------------------------------- | --- | ---- | ------ | --- | ---- | --- | -------- | ------- |
| [Binance](provider-binance/readme.md)               | ✅  | 🚧   | 🚧     | 🚧  | 🚧   | 🚧  | ❌       | ❌      |
| [Bitget](provider-bitget/readme.md)                 | ✅  | 🚧   | 🚧     | ❌  | ✅   | ❌  | ❌       | ❌      |
| [Braavos](provider-braavos/readme.md)               | ❌  | ❌   | ❌     | ❌  | ❌   | ❌  | ✅       |
| [Brave](provider-brave/readme.md)                   | ✅  | ❌   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [CoinBase](provider-coinbase/readme.md)             | ✅  | ❌   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Enkrypt](provider-enkrypt/readme.md)               | ✅  | 🚧   | 🚧     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Exodus](provider-exodus/readme.md)                 | ⚠️  | 🚧   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Ledger](provider-ledger/readme.md)                 | ⚠️  | ❌   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Ledger Wallet](provider-ledger-wallet/readme.md)   | ⚠️  | ❌   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [MathWallet](provider-math-wallet/readme.md)        | ✅  | 🚧   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [MetaMask](provider-metamask/readme.md)             | ✅  | ❌   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Phantom](provider-phantom/readme.md)               | ⚠️  | ❌   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [OKX](provider-okx/readme.md)                       | ⚠️  | ⚠️   | ✅     | ✅  | ✅   | ✅  | ❌       | ❌      |
| [Rabby](provider-rabby/readme.md)                   | ✅  | ❌   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Ready](provider-ready/readme.md)                   | ❌  | ❌   | ❌     | ❌  | ❌   | ❌  | ✅       |
| [Slush](provider-slush/readme.md)                   | ❌  | ❌   | ❌     | ❌  | ❌   | ✅  | ❌       | ❌      |
| [SafePal](provider-safepal/readme.md)               | ✅  | 🚧   | 🚧     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Solflare](provider-solflare/readme.md)             | ❌  | ❌   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Taho](provider-taho/readme.md)                     | ⚠️  | ❌   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Token Pocket](provider-tokenpocket/readme.md)      | ✅  | ❌   | 🚧     | ❌  | ❌   | 🚧  | ❌       | ❌      |
| [Tron Link](provider-tron-link/readme.md)           | 🚧  | ❌   | ❌     | ❌  | ❌   | ✅  | ❌       | ❌      |
| [Trust Wallet](provider-trust-wallet/readme.md)     | ✅  | ❌   | ✅     | 🚧  | ❌   | 🚧  | ❌       | ❌      |
| [UniSat](provider-unisat/readme.md)                 | ❌  | ⚠️   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Xverse](provider-xverse/readme.md)                 | ❌  | ⚠️   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Tomo](provider-tomo/readme.md)                     | ✅  | ❌   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Coin98](provider-coin98/readme.md)                 | ✅  | ❌   | ✅     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [GemWallet](provider-gemwallet/readme.md)           | ❌  | ❌   | ❌     | ❌  | ❌   | ✅  | ❌       | ❌      |
| [Vultisig](provider-vultisig/readme.md)             | ❌  | ⚠️   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [TonConnect](provider-tonconnect/readme.md)         | ❌  | ❌   | ❌     | ✅  | ❌   | ❌  | ❌       | ❌      |
| [Varial](provider-freighter/readme.md)              | ❌  | ❌   | ❌     | ❌  | ❌   | ❌  | ❌       | ✅      |
| [Trezor](provider-trezor/readme.md)                 | ⚠️  | ❌   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Safe](provider-safe/readme.md)                     | ✅  | ❌   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [Noir Wallet](provider-noir-wallet/readme.md)       | ❌  | ⚠️   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
| [WalletConnect](provider-walletconnect-2/readme.md) | ✅  | ⚠️   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |

## By Feature

| Wallet        | Switch Account | Switch Network | Auto Connect | Interface                 | Cross Browser |
| ------------- | -------------- | -------------- | ------------ | ------------------------- | ------------- |
| Binance       | ✅             | ✅             | ❌           | Injected                  | ❌            |
| Bitget        | ✅             | ✅             | ✅           | Injected                  | ❌            |
| Brave         | ✅             | ✅             | ✅           | Injected                  | ❌            |
| Braavos       | ✅             | ❌             | ✅           | Injected                  | ✅            |
| CoinBase      | ⚠️             | ✅             | ✅           | Injected                  | ❌            |
| Enkrypt       | ✅             | ✅             | ✅           | Injected                  | ✅            |
| Exodus        | ❌             | ✅             | ⚠️           | Injected                  | ❌            |
| Ledger        | ✅             | ❌             | ❌           | Transport                 | ✅            |
| Ledger Wallet | ✅             | ✅             | ⚠️           | Ledger Wallet             | ✅            |
| MathWallet    | ❌             | ❌             | ⚠️           | Injected                  | ❌            |
| MetaMask      | ✅             | ✅             | ✅           | Injected                  | ✅            |
| OKX           | ⚠️             | ✅             | ⚠️           | Wallet Standard, Injected | ✅            |
| Phantom       | ✅             | ✅             | ⚠️           | Wallet Standard, Injected | ✅            |
| Rabby         | ✅             | ✅             | ✅           | Injected                  | ✅            |
| Ready         | ✅             | ❌             | ✅           | Injected                  | ✅            |
| Slush         | ❌             | ❌             | ✅           | Wallet Standard           | ❌            |
| SafePal       | ✅             | ✅             | ❌           | Injected                  | ✅            |
| Solflare      | ⚠️             | ❌             | ✅           | Injected                  | ✅            |
| Taho          | ✅             | ✅             | ✅           | Injected                  | ✅            |
| Token Pocket  | ✅             | ✅             | ✅           | Injected                  | ❌            |
| Trust Wallet  | 🚧             | ✅             | ❌           | Injected                  | ✅            |
| TronLink      | ✅             | ❌             | ✅           | Injected                  | ❌            |
| Unisat        | ✅             | 🚧             | ❌           | Injected                  | ❌            |
| Xverse        | ⚠️             | 🚧             | ✅           | Injected                  | ❌            |
| Tomo          | ✅             | ✅             | ✅           | Injected                  | ❌            |
| Coin98        | ✅             | ✅             | ❌           | Injected                  | ❌            |
| GemWallet     | ✅             | ❌             | ⚠️           | Injected                  | ❌            |
| Vultisig      | ❌             | ❌             | ✅           | Injected                  | ❌            |
| TonConnect    | ❌             | ❌             | ✅           | TonConnect                | ❌            |
| Varial        | ✅             | ❌             | ✅           | Injected                  | ✅            |
| Trezor        | ❌             | ❌             | ❌           | Transport                 | ✅            |
| Safe          | ⚠️             | ⚠️             | ✅           | Safe App                  | ✅            |
| Noir Wallet   | ✅             | ❌             | ✅           | Injected                  | ❌            |
| WalletConnect | ✅             | ✅             | ✅           | Injected                  | ✅            |
