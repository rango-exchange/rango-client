import type { WalletStateContentProps } from './SwapDetailsModal.types';

import { WalletState } from '@rango-dev/ui';
import { useWallets } from '@rango-dev/wallets-react';
import React from 'react';

import { useAppStore } from '../../store/AppStore';
import { getBlockedWallet } from '../../utils/historyItem';
import {
  getNamespaceOfBlockchain,
  getWalletConnectionStatus,
} from '../../utils/wallets';

import { ConnectWalletContent } from './SwapDetailsModal.ConnectWallet';
import { InstallWalletContent } from './SwapDetailsModal.InstallWallet';

export const WalletStateContent = (props: WalletStateContentProps) => {
  const { item, onClose } = props;
  const { state, getWalletInfo } = useWallets();
  const blockchains = useAppStore().blockchains();

  const blocked = getBlockedWallet(item);
  const walletType = blocked?.walletId;
  const walletState = walletType
    ? getWalletConnectionStatus(getWalletInfo(walletType), state(walletType))
    : null;

  if (!blocked || !walletType) {
    return null;
  }

  if (walletState === WalletState.NOT_INSTALLED) {
    return <InstallWalletContent walletType={walletType} />;
  }

  const namespace = getNamespaceOfBlockchain(blocked.blockchain, blockchains);

  return (
    <ConnectWalletContent
      wallet={{
        walletType,
        address: blocked.address,
        derivationPath: blocked.derivationPath,
      }}
      namespace={namespace ? { namespace, network: blocked.blockchain } : null}
      onClose={onClose}
    />
  );
};
