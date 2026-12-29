import { i18n } from '@lingui/core';
import { Alert } from '@rango-dev/ui';
import React from 'react';
import { useParams } from 'react-router-dom';

import { SwapDetails } from '../components/SwapDetails';
import { SwapDetailsPlaceholder } from '../components/SwapDetails/SwapDetails.Placeholder';
import { useNavigateBack } from '../hooks/useNavigateBack';
import { sdk } from '../services/sdk';
import { useAppStore } from '../store/AppStore';
import { deleteSwaps, useSwapHistoryStore } from '../store/swapHistory';
import { UiEventTypes } from '../types';
import { emitUiEvent } from '../utils/events';

export function SwapDetailsPage() {
  const items = useSwapHistoryStore.use.swaps();
  const loading = useSwapHistoryStore.use.loading();
  const { requestId } = useParams<{ requestId: string }>();
  const navigateBack = useNavigateBack();
  const { fetchStatus: fetchMetaStatus } = useAppStore();

  if (!requestId) {
    return (
      <Alert
        containerStyles={{ margin: '20px' }}
        type="error"
        title={i18n.t(
          'The request ID is necessary to display the swap details.'
        )}
      />
    );
  }

  const showSkeleton = loading || fetchMetaStatus === 'loading';

  const item = items.find(({ _queue }) => _queue.id === requestId);

  const onCancel = () => {
    emitUiEvent({
      type: UiEventTypes.SWAP_CANCELLED,
      payload: { routeId: requestId },
    });
    void sdk().cancel(requestId);
  };

  const onDelete = async () => {
    try {
      await deleteSwaps([requestId]);
      navigateBack();
    } catch (e) {
      console.log(e);
    }
  };

  if (!item || showSkeleton) {
    return (
      <SwapDetailsPlaceholder
        requestId={requestId}
        showSkeleton={showSkeleton}
      />
    );
  }

  return (
    <SwapDetails
      item={item}
      requestId={requestId}
      onCancel={onCancel}
      onDelete={onDelete}
    />
  );
}
