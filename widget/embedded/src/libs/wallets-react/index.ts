export { default as Provider } from './provider';
export { useWallets } from './hooks';
export type * from './types';
export { WalletEventChannel, WalletEventTypes } from './events';
export type {
  Emitter,
  WalletConnectedEventPayload,
  WalletConnectFailedEventPayload,
  WalletConnectInitiatedEventPayload,
  WalletConnectOrigin,
  WalletDetectedEventPayload,
  WalletDisconnectedEventPayload,
  WalletEventData,
  WalletEvents,
} from './events';
export * from './legacy/types';
