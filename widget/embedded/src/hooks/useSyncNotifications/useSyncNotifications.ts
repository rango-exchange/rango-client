import { useEffect } from 'react';

import { useNotificationStore } from '../../store/notification';
import { useSwapHistoryStore } from '../../store/swapHistory';
import { UiEventTypes } from '../../types';
import { emitUiEvent } from '../../utils/events';
import { getCurrentStepIndex, hasRunningSwap } from '../../utils/historyItem';

export function useSyncNotifications() {
  const { isSynced, syncNotifications } = useNotificationStore();
  const items = useSwapHistoryStore.use.swaps();
  const loading = useSwapHistoryStore.use.loading();

  useEffect(() => {
    const shouldSyncNotifications =
      useNotificationStore.persist.hasHydrated() && !loading && !isSynced;

    if (shouldSyncNotifications) {
      syncNotifications(items);

      items.forEach((item) => {
        const { swaps } = item._storage.data.result;
        const isInProgressMultiStep =
          hasRunningSwap([item]) && swaps.length > 1;
        if (!isInProgressMultiStep) {
          return;
        }
        /*
         * The current step is the first one that hasn't finished yet. A
         * running swap should always have one; if not (every step already
         * finished), the state is transient, so skip it rather than report a
         * misleading step.
         */
        const currentStepIndex = getCurrentStepIndex(item);
        if (currentStepIndex >= swaps.length) {
          return;
        }

        emitUiEvent({
          type: UiEventTypes.SWAP_RESUMED,
          payload: {
            routeId: item._storage.data.requestId,
            stepCount: swaps.length,
            stepNumber: currentStepIndex + 1,
          },
        });
      });
    }
  }, [useNotificationStore.persist.hasHydrated(), loading, isSynced]);
}
