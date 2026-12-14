# Introduction

A single interface for Web 3.0 wallets that seamlessly integrates 20+ wallets, bringing 50+ blockchains to handle complex tasks such as connecting wallets and performing transactions.

# Getting Started

You can add all the wallets at once using:

```
yarn add @rango-dev/provider-all

# or using NPM
npm install @rango-dev/provider-all
```

If you need some specific wallets, take a look at `/wallets/` directory to see the list of available wallets (starts with `provider-*`).
For example, if you only need `phantom` and `metamask`, you can only add them separately using:

```
yarn add @rango-dev/provider-metamask
yarn add @rango-dev/provider-phantom
```

# Usage

Each wallet is a provider. Build them once and pass them to the widget as `wallets`; the widget connects them, keeps their state and auto connects to the last connected wallets.

Using all supported wallets (`provider-all`):

```js
import { allProviders, WalletTypes } from '@rango-dev/provider-all';
import { Widget } from '@rango-dev/widget-embedded';

// Wallets that need a setup (e.g. WalletConnect, Trezor) are only built when it is passed, keyed by wallet id:
// allProviders({ [WalletTypes.WALLET_CONNECT_2]: { WC_PROJECT_ID }, [WalletTypes.TREZOR]: { manifest } })
const providers = allProviders().map((build) => build());

export function App() {
  return <Widget config={{ apiKey, wallets: providers }} />;
}
```

or some specific wallets:

```js
import { buildProvider as metamask } from '@rango-dev/provider-metamask';
import { buildProvider as phantom } from '@rango-dev/provider-phantom';
import { Widget } from '@rango-dev/widget-embedded';

const providers = [metamask(), phantom()];

export function App() {
  return <Widget config={{ apiKey, wallets: providers }} />;
}
```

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
| [Ledger Wallet](provider-ledger-wallet/readme.md)   | ⚠️  | ❌   | ❌     | ❌  | ❌   | ❌  | ❌       | ❌      |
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
| [Freighter](provider-freighter/readme.md)           | ❌  | ❌   | ❌     | ❌  | ❌   | ❌  | ❌       | ✅      |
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
| Ledger Wallet | ✅             | ✅             | ✅           | Ledger Wallet             | ✅            |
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
| Freighter     | ✅             | ❌             | ✅           | Injected                  | ✅            |
| Trezor        | ❌             | ❌             | ❌           | Transport                 | ✅            |
| Safe          | ⚠️             | ⚠️             | ✅           | Safe App                  | ✅            |
| Noir Wallet   | ✅             | ❌             | ✅           | Injected                  | ❌            |
| WalletConnect | ✅             | ✅             | ✅           | Injected                  | ✅            |
