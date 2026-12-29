import { useContext, useEffect } from 'react';

import { WidgetContext } from '../../containers/Wallets';
import { globalFont } from '../../globalStyles';
import { unblockSwaps } from '../../services/sdkWallets';
import { useNotificationStore } from '../../store/notification';
import {
  unsubscribeRefuelQuoteStore,
  unsubscribeSwapQuoteStore,
} from '../../store/quote';
import { loadSwapHistory } from '../../store/swapHistory';
import { tabManager } from '../../store/ui';
import { useForceAutoConnect } from '../useForceAutoConnect';
import { useSubscribeToWidgetEvents } from '../useSubscribeToWidgetEvents';
import { useSyncNotifications } from '../useSyncNotifications';

export function useBootstrap() {
  useForceAutoConnect();
  globalFont();
  useSubscribeToWidgetEvents();
  useSyncNotifications();
  const widgetContext = useContext(WidgetContext);

  // Unsubscribe QuoteStore listeners
  useEffect(() => () => unsubscribeSwapQuoteStore(), []);
  useEffect(() => () => unsubscribeRefuelQuoteStore(), []);

  useEffect(() => {
    tabManager.init();
    void loadSwapHistory();

    if (!useNotificationStore.persist.hasHydrated()) {
      void useNotificationStore.persist.rehydrate();
    }

    /**
     * Add handlers to the widget context for connecting and disconnecting wallets.
     * A wallet connecting, changing network or disconnecting can unblock a BLOCKED Swap, so each one executes the blocked Swaps again.
     *
     * with this approch anyone who use the widget context can override these handlers and causes some bugs happens.
     * it the future we should add a safer soloution like considering array of handlers .
     * https://github.com/rango-exchange/rango-client/pull/630/files#r1518846728
     */
    widgetContext.onConnectWallet(() => {
      void unblockSwaps();
    });
    widgetContext.onDisconnectWallet(() => {
      void unblockSwaps();
    });

    return tabManager.destroy;
  }, []);
}
