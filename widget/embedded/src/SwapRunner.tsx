import type { PropsWithChildren } from 'react';

import React, { useEffect } from 'react';

import { eventEmitter } from './services/eventEmitter';
import { sdk } from './services/sdk';
import { unblockSwaps, useSdkWallets } from './services/sdkWallets';
import { useUiStore } from './store/ui';

export function SwapRunner(props: PropsWithChildren) {
  useSdkWallets();
  const isActiveTab = useUiStore.use.isActiveTab();

  useEffect(() => {
    eventEmitter.on('loaded', unblockSwaps);
    return () => eventEmitter.off('loaded', unblockSwaps);
  }, []);

  useEffect(() => {
    void (isActiveTab ? sdk().resume() : sdk().pause());
  }, [isActiveTab]);

  return <>{props.children}</>;
}
