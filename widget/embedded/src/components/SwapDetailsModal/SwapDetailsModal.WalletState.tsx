import type { WalletStateContentProps } from './SwapDetailsModal.types';

import { WalletState } from '@rango-dev/ui';
import { useWallets } from '@rango-dev/wallets-react';
import React from 'react';

import { getStepWallet } from '../../utils/historyItem';
import { getWalletConnectionStatus } from '../../utils/wallets';

import { ConnectWalletContent } from './SwapDetailsModal.ConnectWallet';
import { InstallWalletContent } from './SwapDetailsModal.InstallWallet';

export const WalletStateContent = (props: WalletStateContentProps) => {
  const { item, onClose } = props;
  const { state, getWalletInfo } = useWallets();

  const stepWallet = getStepWallet(item);
  const walletType = stepWallet?.walletId;
  const walletState = walletType
    ? getWalletConnectionStatus(getWalletInfo(walletType), state(walletType))
    : null;

  if (!stepWallet || !walletType) {
    return null;
  }

  if (walletState === WalletState.NOT_INSTALLED) {
    return <InstallWalletContent walletType={walletType} />;
  }

  // A HistoryItem carries no namespace; the wallet connects without one.
  return (
    <ConnectWalletContent
      wallet={{ walletType, address: stepWallet.address }}
      namespace={null}
      onClose={onClose}
    />
  );
};
