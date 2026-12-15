import type { RouteEvent, StepEvent } from '@rango-dev/sdk';
import type { Asset } from 'rango-types';

type NotificationAsset = Pick<Asset, 'blockchain' | 'symbol' | 'address'>;

type NotificationRoute = {
  creationTime: number;
  from: NotificationAsset;
  to: NotificationAsset;
};

export type NotificationSeverity = 'error' | 'success' | 'warning' | 'info';

export type NotificationMessage = {
  message: string;
  messageSeverity: NotificationSeverity;
};

export type Notification = {
  requestId: string;
  event: (RouteEvent | StepEvent) & NotificationMessage;
  creationTime: number;
  route: NotificationRoute;
};
