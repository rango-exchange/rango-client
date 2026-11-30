import type { UseFetchResult } from './useFetch';
import type { QuotesOptions, QuotesResult } from '@rango-dev/sdk';
import type { Asset } from 'rango-sdk';

import { sdk } from '../services/httpService';

import { useFetch } from './useFetch';

export type QuotesRequest = {
  from: Asset;
  to: Asset;
  amount: string;
  req: NonNullable<QuotesOptions['req']>;
};

export function useFetchAllQuotes(): UseFetchResult<
  QuotesRequest,
  QuotesResult
> {
  const { fetch, loading, cancelFetch } = useFetch<QuotesRequest, QuotesResult>(
    {
      request: async (request, options) => {
        const { from, to, amount, req } = request;
        return await sdk().quotes(from, to, amount, {
          req,
          signal: options.signal,
        });
      },
    }
  );

  return { fetch, loading, cancelFetch };
}
