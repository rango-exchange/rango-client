import type { SwapMessages } from '../../utils/swap';
import type { ModalState } from '../SwapDetailsModal';
import type { BlockReason, HistoryItem } from '@rango-dev/sdk';
import type { BlockchainMeta, SwapperMeta } from 'rango-sdk';

export interface SwapAlertsProps extends WaningAlertsProps {
  item: HistoryItem;
  index: number;
}

export interface WaningAlertsProps extends FailedAlertsProps {
  switchNetworkIsAvailable: boolean;
  isSwitchingNetwork: boolean;
  handleSwitchNetworkClick: () => void;
  blockReason: BlockReason['reason'] | null;
  setNetworkModal: (network: ModalState) => void;
}

export interface FailedAlertsProps {
  message: SwapMessages;
}

export type GetStep = {
  item: HistoryItem;
  blockchains: BlockchainMeta[];
  swappers: SwapperMeta[];
} & Omit<SwapAlertsProps, 'item' | 'index'>;
