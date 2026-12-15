import type { RouteEventData, StepEventData } from '../types';
import type { Notification, NotificationSeverity } from '../types/notification';
import type { HistoryItem } from '@rango-dev/sdk';

import { create } from 'zustand';
import { persist, subscribeWithSelector } from 'zustand/middleware';

import {
  getRouteEventMessage,
  getStepEventMessage,
} from '../utils/notifications';

import createSelectors from './selectors';

const EVENT_STATUSES: Record<string, string[] | null> = {
  started: null,
  succeeded: null,
  failed: null,
  check_status: null,
  output_revealed: null,
  approval_tx_succeeded: null,
  tx_execution: ['create_tx', 'switch_network', 'send_tx', 'tx_sent'],
  tx_execution_blocked: [
    'waiting_for_wallet_connect',
    'waiting_for_change_wallet_account',
    'waiting_for_network_change',
  ],
};

const SEVERITIES: NotificationSeverity[] = [
  'error',
  'success',
  'warning',
  'info',
];

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined;
}

function toAsset(value: unknown): Notification['route']['from'] | null {
  const asset = asRecord(value);
  if (
    typeof asset?.blockchain !== 'string' ||
    typeof asset.symbol !== 'string' ||
    (asset.address !== null && typeof asset.address !== 'string')
  ) {
    return null;
  }
  return {
    blockchain: asset.blockchain,
    symbol: asset.symbol,
    address: asset.address,
  };
}

function toEvent(value: unknown): Notification['event'] | null {
  const event = asRecord(value);
  const type = event?.type;
  if (
    typeof type !== 'string' ||
    !Object.prototype.hasOwnProperty.call(EVENT_STATUSES, type) ||
    typeof event?.message !== 'string' ||
    !SEVERITIES.includes(event.messageSeverity as NotificationSeverity)
  ) {
    return null;
  }
  const message = event.message;
  const messageSeverity = event.messageSeverity as NotificationSeverity;
  const statuses = EVENT_STATUSES[type];
  if (!statuses) {
    return { type, message, messageSeverity } as Notification['event'];
  }
  if (!statuses.includes(event.status as string)) {
    return null;
  }
  return {
    type,
    status: event.status,
    message,
    messageSeverity,
  } as Notification['event'];
}

function toV2Notification(value: unknown): Notification[] {
  const notification = asRecord(value);
  const route = asRecord(notification?.route);
  const event = toEvent(notification?.event);
  const from = toAsset(route?.from);
  const to = toAsset(route?.to);
  if (
    typeof notification?.requestId !== 'string' ||
    typeof notification.creationTime !== 'number' ||
    typeof route?.creationTime !== 'number' ||
    !event ||
    !from ||
    !to
  ) {
    return [];
  }
  return [
    {
      requestId: notification.requestId,
      creationTime: notification.creationTime,
      event,
      route: { creationTime: route.creationTime, from, to },
    },
  ];
}

export interface NotificationState {
  isSynced: boolean;
  notifications: Notification[];
  setNotification: (data: StepEventData | RouteEventData) => void;
  removeNotification: (requestId: Notification['requestId']) => void;
  getNotifications: () => Notification[];
  syncNotifications: (items: HistoryItem[]) => void;
  clearNotifications: () => void;
}

export const useNotificationStore = createSelectors(
  create<NotificationState>()(
    persist(
      subscribeWithSelector((set, get) => ({
        isSynced: false,
        notifications: [],
        setNotification: (data) => {
          const { view } = data;
          const { requestId, result } = view._storage.data;
          const fromSwap = result.swaps[0];
          const toSwap = result.swaps[result.swaps.length - 1];
          if (!fromSwap || !toSwap) {
            return;
          }
          const message =
            'step' in data
              ? getStepEventMessage(data)
              : getRouteEventMessage(data);
          if (!message) {
            return;
          }
          const notification: Notification = {
            event: { ...data.event, ...message },
            creationTime: Date.now(),
            requestId,
            route: {
              creationTime: view._queue.createdAt,
              from: {
                blockchain: fromSwap.from.blockchain,
                address: fromSwap.from.address,
                symbol: fromSwap.from.symbol,
              },
              to: {
                blockchain: toSwap.to.blockchain,
                address: toSwap.to.address,
                symbol: toSwap.to.symbol,
              },
            },
          };

          const excludedList = get().notifications.filter(
            (notificationItem) => notificationItem.requestId !== requestId
          );

          set(() => ({
            notifications: [...excludedList, notification],
          }));
        },
        removeNotification: (requestId) => {
          set((state) => ({
            notifications: state.notifications.filter(
              (notification) => notification.requestId !== requestId
            ),
          }));
        },
        getNotifications: () => {
          const { isSynced, notifications } = get();
          return isSynced
            ? notifications.sort((a, b) => {
                if (a.route.creationTime && !b.route.creationTime) {
                  return -1;
                }
                if (!a.route.creationTime && b.route.creationTime) {
                  return 1;
                }
                if (!a.route.creationTime && !b.route.creationTime) {
                  return b.creationTime - a.creationTime;
                }
                return b.route.creationTime - a.route.creationTime;
              })
            : [];
        },
        syncNotifications: (items) => {
          const { isSynced, notifications } = get();

          if (!isSynced) {
            const nextNotifications: Notification[] = [];
            notifications.forEach((notification) => {
              const swapExist = items.some(
                ({ _queue }) => _queue.id === notification.requestId
              );
              if (swapExist) {
                nextNotifications.push(notification);
              }
            });

            set({ isSynced: true, notifications: nextNotifications });
          }
        },
        clearNotifications: () => set({ notifications: [] }),
      })),

      {
        name: 'notification',
        skipHydration: true,
        partialize: ({ isSynced, ...otherProps }) => otherProps,
        version: 2,
        migrate: (persistedState, version) => {
          if (version === 0) {
            return { notifications: [] } as unknown as NotificationState;
          }
          if (version === 1) {
            const { notifications } = (persistedState ?? {}) as {
              notifications?: unknown;
            };
            return {
              notifications: Array.isArray(notifications)
                ? notifications.flatMap(toV2Notification)
                : [],
            } as unknown as NotificationState;
          }

          return persistedState as NotificationState;
        },
      }
    )
  )
);
