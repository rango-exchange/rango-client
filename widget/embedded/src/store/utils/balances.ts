import type { AssetKey, BalanceKey } from '../balances';
import type { Asset } from 'rango-types';

import { BALANCE_SEPARATOR } from '../../constants/wallets';

/**
 * Note: We need to use `symbol` as well since native coins don't have `address`
 * output format: BlockchainId${BALANCE_SEPARATOR}TokenAddress${BALANCE_SEPARATOR}TokenSymbol
 */
export function createAssetKey(asset: Asset): AssetKey {
  return `${asset.blockchain}${BALANCE_SEPARATOR}${asset.address}${BALANCE_SEPARATOR}${asset.symbol}`;
}

export function createBalanceKey(
  walletAddress: string,
  assetKey: AssetKey
): BalanceKey {
  return `${assetKey}${BALANCE_SEPARATOR}${walletAddress}`;
}
