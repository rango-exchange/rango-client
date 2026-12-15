import type { WalletType } from '@hub3js/core';
import type { Namespace } from '@hub3js/namespaces';
import type { HistoryItem } from '@rango-dev/sdk';

export type ModalState =
  | 'connectWallet'
  | 'switchNetwork'
  | 'delete'
  | 'cancel'
  | null;

export type SwitchNetworkModalState = {
  type: 'success' | 'loading' | 'error';
  title: string;
  description: string;
};
export interface ModalPropTypes {
  isOpen: boolean;
  onClose: () => void;
  onCancel: () => void;
  onDelete: () => void;
  state: ModalState;
  switchNetworkModalState: SwitchNetworkModalState | null;
  item: HistoryItem;
  message: string;
  handleSwitchNetwork: () => void;
}

export interface CompleteModalPropTypes {
  open: boolean;
  onClose: () => void;
  status: 'success' | 'failed';
  priceValue: string;
  realValue: string;
  usdValue: string;
  realUsdValue: string;
  percentageChange: string;
  chain: {
    displayName?: string;
    image?: string;
  };
  token: {
    displayName: string;
    image?: string;
  };
  description?: React.ReactNode;
  diagnosisUrl?: string | null;
}

export interface WalletStateContentProps {
  item: HistoryItem;
  message: string;
  onClose: () => void;
}

export interface NetworkStateContentProps {
  message: string;
  switchNetworkModalState: SwitchNetworkModalState;
  handleSwitchNetwork: () => void;
}

export interface InstallWalletContentProps {
  walletType: WalletType;
}

export interface TargetNamespace {
  namespace: Namespace;
  network: string;
}

export interface ConnectWalletContentProps {
  wallet: {
    walletType: WalletType;
    address: string;
    derivationPath?: string;
  };
  namespace: TargetNamespace | null;
  onClose: () => void;
}

export interface CancelContentProps {
  onCancel: () => void;
  onClose: () => void;
}

export interface DeleteContentProps {
  onDelete: () => void;
  onClose: () => void;
}
