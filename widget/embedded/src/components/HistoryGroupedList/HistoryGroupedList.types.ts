import type { HistoryItem } from '@rango-dev/sdk';

export type GroupBy = (list: HistoryItem[]) => {
  swaps: HistoryItem[];
  groups: string[];
  groupCounts: number[];
};

export interface PropTypes {
  list: HistoryItem[];
  onSwapClick: (requestId: string) => void;
  groupBy: GroupBy;
  isLoading: boolean;
}
