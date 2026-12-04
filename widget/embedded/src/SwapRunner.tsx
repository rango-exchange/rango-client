import type { PropsWithChildren } from 'react';

import React, { useEffect } from 'react';

import { eventEmitter } from './services/eventEmitter';
import { sdk } from './services/httpService';
import { unblockSwaps, useSdkWallets } from './services/sdkWallets';
import { useUiStore } from './store/ui';

/**
 * Runs Swaps through the SDK: gives it the wallets, unblocks BLOCKED Swaps after every load,
 * and runs Swaps only in the active tab.
 */
export function SwapRunner(props: PropsWithChildren) {
  useSdkWallets();
  const isActiveTab = useUiStore.use.isActiveTab();

  useEffect(() => {
    eventEmitter.on('loaded', unblockSwaps);
    return () => eventEmitter.off('loaded', unblockSwaps);
  }, []);

  // Tab activity starts false, so the first call builds the engine paused.
  useEffect(() => {
    void (isActiveTab ? sdk().resume() : sdk().pause());
  }, [isActiveTab]);

  return <>{props.children}</>;
}
