import { InProgressIcon } from '@rango-dev/ui';
import React from 'react';

import { useSwapHistory } from '../../hooks/useSwapHistory';
import { hasRunningSwap } from '../../utils/historyItem';

import { InProgressTransactionBadgeContainer } from './HeaderButtons.styles';

const InProgressTransactionBadge = () => {
  const { items } = useSwapHistory();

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
