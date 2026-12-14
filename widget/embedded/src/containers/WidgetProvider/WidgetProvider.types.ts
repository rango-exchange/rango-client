import type { EventHandler } from '../../libs/wallets-react';
import type { WidgetConfig } from '../../types';

export type PropTypes = {
  onUpdateState?: EventHandler;
  config: WidgetConfig;
};
