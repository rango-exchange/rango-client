import type { TokenBalance, WalletAccount } from './types';
import type { Asset, AssetAndAmount } from 'rango-types';

export const createWalletKey = ({ blockchain, address }: WalletAccount) =>
  `${blockchain}:${address}`;

export const createTokenKey = ({ blockchain, address, symbol }: Asset) =>
  `${blockchain}:${address}:${symbol}`;

export const toTokenBalances = (
  account: WalletAccount,
  balances: AssetAndAmount[] | null,
  getUsdPrice: (asset: Asset) => number
): TokenBalance[] =>
  (balances ?? []).map(({ asset, amount, price }) => ({
    address: account.address,
    blockchain: account.blockchain,
    tokenAddress: asset.address,
    symbol: asset.symbol,
    amount: amount.amount,
    decimals: amount.decimals,
    usdPrice: price ?? getUsdPrice(asset),
  }));
