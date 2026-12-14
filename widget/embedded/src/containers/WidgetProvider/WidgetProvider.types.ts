import type { EventHandler } from '../../libs/walletsReact';
import type { WidgetConfig } from '../../types';

export type PropTypes = {
  onUpdateState?: EventHandler;
  config: WidgetConfig;
};
