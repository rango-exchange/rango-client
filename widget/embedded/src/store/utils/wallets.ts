import type { AssetKey, BalanceKey } from '../slices/wallets';
import type { Asset } from 'rango-types';

import { BALANCE_SEPARATOR } from '../../constants/wallets';

/**
 * Note: We need to use `symbol` as well since native coins don't have `address`
 * output format: BlockchainId${BALANCE_SEPARATOR}TokenAddress${BALANCE_SEPARATOR}TokenSymbol
 */
export function createAssetKey(asset: Asset): AssetKey {
  return `${asset.blockchain}${BALANCE_SEPARATOR}${asset.address}${BALANCE_SEPARATOR}${asset.symbol}`;
}

/**
 * output format: BlockchainId${BALANCE_SEPARATOR}TokenAddress${BALANCE_SEPARATOR}TokenSymbol${BALANCE_SEPARATOR}WalletAddress
 */
export function createBalanceKey(
  accountAddress: string,
  asset: Asset
): BalanceKey {
  const assetKey = createAssetKey(asset);
  return `${assetKey}${BALANCE_SEPARATOR}${accountAddress}`;
}
