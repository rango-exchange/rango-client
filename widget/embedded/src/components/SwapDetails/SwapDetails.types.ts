import type { HistoryItem } from '@rango-dev/sdk';

export interface SwapDetailsProps {
  item: HistoryItem;
  requestId: string;
  onDelete: () => void;
  onCancel: () => void;
}
export interface RequestIdProps {
  requestId: string;
}
export interface SwapDateRowProps {
  date: string;
  isFinished: boolean;
}
export interface SwapDetailsPlaceholderPropTypes {
  requestId: string;
  showSkeleton: boolean;
}
