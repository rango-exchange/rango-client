import type { TradingBlock } from '../../modes';

import { Alert } from '@rango-dev/ui';
import React from 'react';

type PropTypes = {
  id: string;
  tradingBlock: TradingBlock;
};

export function TradingBlockAlert(props: PropTypes) {
  return (
    <Alert
      id={props.id}
      type="warning"
      variant="alarm"
      title={props.tradingBlock.warning}
    />
  );
}
