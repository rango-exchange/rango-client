import type { UseFetchResult } from './useFetch';
import type { QuoteResult, SelectedWallets } from '@rango-dev/sdk';

import { sdk } from '../services/httpService';

import { useFetch } from './useFetch';

export type ConfirmRequest = {
  requestId: string;
  selectedWallets: SelectedWallets;
  destination?: string;
};

export function useFetchConfirmQuote(): UseFetchResult<
  ConfirmRequest,
  QuoteResult
> {
  const { fetch, loading, cancelFetch } = useFetch<ConfirmRequest, QuoteResult>(
    {
      request: async (request, options) => {
        const { requestId, selectedWallets, destination } = request;
        return await sdk().confirm(requestId, selectedWallets, {
          req: destination ? { destination } : {},
          signal: options.signal,
        });
      },
    }
  );

  return { fetch, loading, cancelFetch };
}
