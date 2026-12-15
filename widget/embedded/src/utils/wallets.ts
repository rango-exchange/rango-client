import type { BalanceState, ConnectedWallet } from '../store/slices/wallets';
import type {
  Balance,
  SelectedQuote,
  Wallet,
  WalletInfoWithExtra,
} from '../types';
import type { WalletType } from '@hub3js/core';
import type { Namespace } from '@hub3js/namespaces';
import type { Network } from '@rango-dev/internal-blockchains';
import type {
  ExtendedWalletInfo,
  ProviderContext,
} from '@rango-dev/wallets-react';
import type { BlockchainMeta, Token } from 'rango-sdk';

import {
  getBlockChainNameFromId,
  HYPERLIQUID_SIGN_NETWORK,
  Networks,
  readAccountAddress,
} from '@rango-dev/internal-blockchains';
import {
  BlockchainCategories,
  detectInstallLink,
  WalletState as WalletStatus,
} from '@rango-dev/ui';
import BigNumber from 'bignumber.js';
import { isAddress as isEvmAddress } from 'ethers';
import { TransactionType } from 'rango-sdk';

import { ZERO } from '../constants/numbers';
import {
  BALANCE_MAX_DECIMALS,
  BALANCE_MIN_DECIMALS,
  USD_VALUE_MAX_DECIMALS,
  USD_VALUE_MIN_DECIMALS,
} from '../constants/routing';
import {
  EXCLUDED_WALLETS,
  HYPERLIQUID_SELECTED_WALLET_KEY,
} from '../constants/wallets';

import { isBlockchainTypeInCategory, removeDuplicateFrom } from './common';
import { numberToString } from './numbers';
import { formatThousandsWithCommas } from './sanitizers';

export type ExtendedModalWalletInfo = WalletInfoWithExtra &
  Pick<ExtendedWalletInfo, 'properties' | 'isHub'>;

function getConnectedEvmChainName(
  namespaces: ReturnType<ProviderContext['state']>['namespaces'],
  supportedChains: BlockchainMeta[]
): string | null {
  const evmNamespace = namespaces?.get('EVM');
  if (!!evmNamespace?.network) {
    return (
      getBlockChainNameFromId(evmNamespace.network, supportedChains) ??
      evmNamespace.network
    );
  }
  return null;
}

export function getWalletConnectionStatus(
  wallet: ExtendedWalletInfo,
  walletState: ReturnType<ProviderContext['state']>
): WalletStatus {
  if (checkIsWalletPartiallyConnected(wallet, walletState)) {
    return WalletStatus.PARTIALLY_CONNECTED;
  }
  if (walletState.connected) {
    return WalletStatus.CONNECTED;
  }
  if (walletState.connecting) {
    return WalletStatus.CONNECTING;
  }
  if (!walletState.installed) {
    return WalletStatus.NOT_INSTALLED;
  }
  return WalletStatus.DISCONNECTED;
}

export function mapWalletTypesToWalletInfo(
  getState: ProviderContext['state'],
  getWalletInfo: (type: WalletType) => ExtendedWalletInfo,
  list: WalletType[],
  chain?: string
): ExtendedModalWalletInfo[] {
  return list
    .filter((wallet) => !EXCLUDED_WALLETS.includes(wallet))
    .filter((wallet) => {
      const { supportedChains, isContractWallet } = getWalletInfo(wallet);

      const { installed, namespaces } = getState(wallet);
      const filterContractWallets =
        isContractWallet &&
        (!installed ||
          (!!chain &&
            getConnectedEvmChainName(namespaces, supportedChains) !== chain));
      if (filterContractWallets) {
        return false;
      }
      if (chain) {
        return !!supportedChains.find(
          (supportedChain) => supportedChain.name === chain
        );
      }
      return true;
    })
    .map((type) => {
      const {
        name,
        img: image,
        installLink,
        showOnMobile,
        needsNamespace,
        supportedChains,
        needsDerivationPath,
        properties,
        isHub,
      } = getWalletInfo(type);
      const blockchainTypes = removeDuplicateFrom(
        supportedChains.map((item) => item.type)
      );

      const state = getWalletConnectionStatus(
        getWalletInfo(type),
        getState(type)
      );
      return {
        title: name,
        image,
        link: detectInstallLink(installLink),
        state,
        type,
        showOnMobile,
        needsNamespace,
        blockchainTypes,
        needsDerivationPath,
        properties,
        isHub,
      };
    });
}

export function walletAndSupportedChainsNames(
  supportedBlockchains: BlockchainMeta[]
): Network[] | null {
  if (!supportedBlockchains) {
    return null;
  }
  let walletAndSupportedChainsNames: Network[] = [];
  walletAndSupportedChainsNames = supportedBlockchains.map(
    (blockchainMeta) => blockchainMeta.name
  );

  return walletAndSupportedChainsNames;
}

export function prepareAccountsForWalletStore(
  wallet: WalletType,
  accounts: string[],
  evmBasedChains: string[],
  supportedChainNames: Network[] | null,
  isContractWallet: boolean
): Wallet[] {
  const result: Wallet[] = [];

  function addAccount(
    network: Network,
    address: string,
    isContractWallet?: boolean
  ) {
    const accountForChainAlreadyExists = !!result.find(
      (account) => account.chain === network
    );
    if (!accountForChainAlreadyExists) {
      const newAccount: Wallet = {
        address,
        chain: network,
        walletType: wallet,
        isContractWallet: isContractWallet ?? false,
      };

      result.push(newAccount);
    }
  }

  const supportedBlockchains = supportedChainNames || [];

  accounts.forEach((account) => {
    const { address, network } = readAccountAddress(account);

    const hasLimitation = supportedBlockchains.length > 0;
    const isSupported = supportedBlockchains.includes(network);
    const isUnknown = network === Networks.Unknown;
    const notSupportedNetworkByWallet =
      hasLimitation && !isSupported && !isUnknown;

    /*
     * Here we check given `network` is not supported by wallet
     * And also the network is known.
     */
    if (notSupportedNetworkByWallet) {
      return;
    }

    /*
     * In some cases we can handle unknown network by checking its address
     * pattern and act on it.
     * Example: showing our evm compatible network when the unknown network is evm.
     * Otherwise, we stop executing this function.
     */
    const isUnknownAndEvmBased =
      network === Networks.Unknown && isEvmAddress(address);
    if (isUnknown && !isUnknownAndEvmBased) {
      return;
    }

    const isEvmBasedChain = evmBasedChains.includes(network);

    // If it's an evm network, we will add the address to all the evm chains.
    if (isEvmBasedChain || isUnknownAndEvmBased) {
      if (isContractWallet) {
        /*
         * for contract wallets like Safe wallet, we should add only account for the
         * current connected blockchain not all of the supported blockchains
         */
        addAccount(network, address.toLowerCase(), isContractWallet);
      } else {
        /*
         * all evm chains are not supported in wallets, so we are adding
         * only to those that are supported by wallet.
         */
        const evmChainsSupportedByWallet = supportedBlockchains.filter(
          (chain) => evmBasedChains.includes(chain)
        );

        evmChainsSupportedByWallet.forEach((network) => {
          /*
           * EVM addresses are not case sensitive.
           * Some wallets like Binance-chain return some letters in uppercase which produces bugs in our wallet state.
           */
          addAccount(network, address.toLowerCase());
        });

        const shouldAddHyperliquidAccount = evmChainsSupportedByWallet.includes(
          HYPERLIQUID_SIGN_NETWORK
        );

        if (shouldAddHyperliquidAccount) {
          addAccount(Networks.HYPERLIQUID, address.toLowerCase());
        }
      }
    } else {
      addAccount(network, address);
    }
  });

  return result;
}

export function getQuoteChains(params: {
  filter: 'all' | 'required';
  quote: Pick<SelectedQuote, 'swaps'> | null;
}): string[] {
  const { filter, quote } = params;
  const wallets = new Set<string>();

  quote?.swaps.forEach((swap, swapIndex) => {
    const currentStepFromBlockchain = swap.from.blockchain;
    const currentStepToBlockchain = swap.to.blockchain;
    wallets.add(currentStepFromBlockchain);

    // Check if internalSwaps array exists
    if (swap.internalSwaps) {
      const { internalSwaps } = swap;
      internalSwaps.forEach((internalSwap, internalSwapIndex) => {
        const internalStepFromBlockchain = internalSwap.from.blockchain;
        const internalStepToBlockchain = internalSwap.to.blockchain;
        const isLastStep = swapIndex === quote.swaps.length - 1;
        const isLastInternalStep =
          internalSwapIndex === internalSwaps.length - 1;

        if (
          (!isLastStep && !isLastInternalStep) ||
          (isLastStep &&
            currentStepToBlockchain !== internalStepFromBlockchain) ||
          filter === 'all'
        ) {
          wallets.add(internalStepFromBlockchain);
        }
        if (filter === 'all') {
          wallets.add(internalStepToBlockchain);
        }
      });
    }

    if (filter === 'all') {
      wallets.add(currentStepToBlockchain);
    }
  });
  return Array.from(wallets);
}

export function isAccountAndWalletMatched(
  account: Wallet,
  connectedWallet: ConnectedWallet
) {
  return (
    account.address === connectedWallet.address &&
    account.chain === connectedWallet.chain &&
    account.walletType === connectedWallet.walletType
  );
}

export function resetConnectedWalletState(
  connectedWallet: ConnectedWallet
): ConnectedWallet {
  return { ...connectedWallet, loading: false, error: true };
}

export const calculateWalletUsdValue = (balances: BalanceState) => {
  const total = Object.values(balances).reduce((prev, balance) => {
    const usdBalance = balance.usdValue
      ? representAmountInNumber(balance.usdValue, balance.decimals)
      : ZERO.toFixed();
    return prev.plus(usdBalance);
  }, new BigNumber(ZERO));

  return numberWithThousandSeparator(total.toString());
};

function numberWithThousandSeparator(number: string | number): string {
  const parts = number.toString().split('.');
  if (parts[0]) {
    parts[0] = formatThousandsWithCommas(parts[0]);
  }
  return parts.join('.');
}

function representAmountInNumber(amount: string, decimals: number): string {
  return new BigNumber(amount).shiftedBy(-decimals).toFixed();
}

export function formatBalance(balance: Balance | null): Balance | null {
  if (!balance) {
    return null;
  }

  const amount = representAmountInNumber(balance.amount, balance.decimals);
  const usdValue = balance.usdValue
    ? representAmountInNumber(balance.usdValue, balance.decimals)
    : null;
  const formattedAmount = numberToString(
    amount,
    BALANCE_MIN_DECIMALS,
    BALANCE_MAX_DECIMALS
  );
  // null is using for detecing uknown prices
  const formattedUsdValue = usdValue
    ? numberToString(usdValue, USD_VALUE_MIN_DECIMALS, USD_VALUE_MAX_DECIMALS)
    : null;

  const formattedBalance: Balance | null = balance
    ? {
        ...balance,
        amount: formattedAmount,
        usdValue: formattedUsdValue,
      }
    : null;

  return formattedBalance;
}

export function compareTokenBalance(
  token1Balance: Balance | null,
  token2Balance: Balance | null
): number {
  if (token1Balance?.usdValue || token2Balance?.usdValue) {
    const token1UsdValue =
      !!token1Balance && !!token1Balance.usdValue
        ? new BigNumber(token1Balance.usdValue).shiftedBy(
            -token1Balance.decimals
          )
        : ZERO;
    const token2UsdValue =
      !!token2Balance && !!token2Balance.usdValue
        ? new BigNumber(token2Balance.usdValue).shiftedBy(
            -token2Balance.decimals
          )
        : ZERO;

    if (token1UsdValue.isEqualTo(token2UsdValue)) {
      return 0;
    }
    return token1UsdValue.isGreaterThan(token2UsdValue) ? -1 : 1;
  }

  if (token1Balance?.amount || token2Balance?.amount) {
    const token1Amount =
      !!token1Balance && !!token1Balance.amount
        ? new BigNumber(token1Balance.amount).shiftedBy(-token1Balance.decimals)
        : ZERO;
    const token2Amount =
      !!token2Balance && !!token2Balance.amount
        ? new BigNumber(token2Balance.amount).shiftedBy(-token2Balance.decimals)
        : ZERO;

    if (token1Amount.isEqualTo(token2Amount)) {
      return 0;
    }
    return token1Amount.isGreaterThan(token2Amount) ? -1 : 1;
  }

  return 0;
}

export function areTokensEqual(
  tokenA: Pick<Token, 'blockchain' | 'symbol' | 'address'> | null,
  tokenB: Pick<Token, 'blockchain' | 'symbol' | 'address'> | null
) {
  return (
    tokenA?.blockchain === tokenB?.blockchain &&
    tokenA?.symbol.toLowerCase() === tokenB?.symbol.toLowerCase() &&
    tokenA?.address?.toLowerCase() === tokenB?.address?.toLowerCase()
  );
}

export function sortWalletsBasedOnConnectionState(
  wallets: ExtendedModalWalletInfo[]
): ExtendedModalWalletInfo[] {
  return wallets.sort(
    (a, b) =>
      Number(b.state === WalletStatus.CONNECTED) -
        Number(a.state === WalletStatus.CONNECTED) ||
      Number(b.state === WalletStatus.PARTIALLY_CONNECTED) -
        Number(a.state === WalletStatus.PARTIALLY_CONNECTED) ||
      Number(
        b.state === WalletStatus.DISCONNECTED ||
          b.state === WalletStatus.CONNECTING
      ) -
        Number(
          a.state === WalletStatus.DISCONNECTED ||
            a.state === WalletStatus.CONNECTING
        )
  );
}

export function getConciseAddress(
  address: string,
  // eslint-disable-next-line @typescript-eslint/no-magic-numbers
  maxChars = 8,
  // eslint-disable-next-line @typescript-eslint/no-magic-numbers
  ellipsisLength = 3
): string {
  if (address.length < 2 * maxChars + ellipsisLength) {
    return address;
  }
  const start = address.slice(0, maxChars);
  const end = address.slice(-maxChars);
  return `${start}${'.'.repeat(ellipsisLength)}${end}`;
}

export function getAddress({
  chain,
  connectedWallets,
  walletType,
}: {
  connectedWallets: ConnectedWallet[];
  walletType: string;
  chain: string;
}): string | undefined {
  return connectedWallets.find(
    (connectedWallet) =>
      connectedWallet.walletType === walletType &&
      connectedWallet.chain === chain
  )?.address;
}

export const isFetchingBalance = (
  connectedWallets: ConnectedWallet[],
  blockchain: string
) =>
  !!connectedWallets.find(
    (wallet) => wallet.chain === blockchain && wallet.loading
  );

export function hashWalletsState(walletsInfo: WalletInfoWithExtra[]) {
  return walletsInfo.map((w) => w.state).join('-');
}

export function filterBlockchainsByWalletTypes(
  wallets: WalletInfoWithExtra[],
  blockchains: BlockchainMeta[]
) {
  const uniqueBlockchainTypes = new Set<TransactionType>();
  wallets.forEach((wallet) => {
    wallet.blockchainTypes.forEach((type) => {
      uniqueBlockchainTypes.add(type);
    });
  });
  const filteredBlockchains = blockchains.filter((blockchain) =>
    uniqueBlockchainTypes.has(blockchain.type)
  );

  return filteredBlockchains;
}

export function filterWalletsByCategory(
  wallets: ExtendedModalWalletInfo[],
  category: string
) {
  if (category === BlockchainCategories.ALL) {
    return wallets;
  }

  return wallets.filter((wallet) => {
    for (const type of wallet.blockchainTypes) {
      if (isBlockchainTypeInCategory(type, category)) {
        return true;
      }
    }
    return false;
  });
}

export function checkIsWalletPartiallyConnected(
  wallet: ExtendedWalletInfo,
  walletState: ReturnType<ProviderContext['state']>
) {
  if (!wallet.needsNamespace || !walletState.connected) {
    return false;
  }
  const namespaces = wallet.needsNamespace.data;
  const supportedNamespaces = namespaces.filter(
    (namespace) => !namespace.unsupported
  );

  // If the wallet is connected to only a subset of namespaces, and the user has the option to connect to additional ones, we label the wallet as `Partially Connected`
  return (
    wallet.needsNamespace.selection === 'multiple' &&
    supportedNamespaces.some(
      (namespace) => !walletState.namespaces?.get(namespace.value)?.connected
    )
  );
}

export function getNamespaceOfBlockchain(
  blockchain: string,
  blockchainsMeta: BlockchainMeta[]
): Namespace | null {
  if (blockchain === HYPERLIQUID_SELECTED_WALLET_KEY) {
    return 'EVM';
  }
  const meta = blockchainsMeta.find(({ name }) => name === blockchain);
  switch (meta?.type) {
    case TransactionType.EVM:
    case TransactionType.HYPERLIQUID:
      return 'EVM';
    case TransactionType.TRANSFER:
      return 'UTXO';
    case TransactionType.SOLANA:
      return 'Solana';
    case TransactionType.TRON:
      return 'Tron';
    case TransactionType.STARKNET:
      return 'Starknet';
    case TransactionType.TON:
      return 'Ton';
    case TransactionType.SUI:
      return 'Sui';
    case TransactionType.XRPL:
      return 'XRPL';
    case TransactionType.STELLAR:
      return 'Stellar';
    case TransactionType.COSMOS:
    case undefined:
      return null;
  }
}
