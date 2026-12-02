import type { WalletAccount, WalletBalances } from './types';
import type { Asset, AssetAndAmount } from 'rango-types';

export const createWalletKey = ({ blockchain, address }: WalletAccount) =>
  `${blockchain}:${address}`;

export const createAssetKey = ({ blockchain, address, symbol }: Asset) =>
  `${blockchain}:${address}:${symbol}`;

export const toBalances = (
  balances: AssetAndAmount[] | null
): WalletBalances['balances'] =>
  (balances ?? []).map(({ asset, amount, price }) => ({
    asset,
    amount,
    usdPrice: price,
  }));
