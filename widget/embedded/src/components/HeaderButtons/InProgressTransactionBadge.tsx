import { InProgressIcon } from '@rango-dev/ui';
import React from 'react';

import { useSwapHistoryStore } from '../../store/swapHistory';
import { hasRunningSwap } from '../../utils/historyItem';

import { InProgressTransactionBadgeContainer } from './HeaderButtons.styles';

const InProgressTransactionBadge = () => {
  const items = useSwapHistoryStore.use.swaps();

  if (!hasRunningSwap(items)) {
    return null;
  }

  return (
    <InProgressTransactionBadgeContainer id="widget-header-history-badge-container">
      <InProgressIcon color="info" size={6} />
    </InProgressTransactionBadgeContainer>
  );
};

export default InProgressTransactionBadge;
