import { useRef, useState } from 'react';

import { isRetryableError } from '../utils/sdkErrorsAndWarnings';

type UseFetchOptions<TRequest, TResponse> = {
  request: (
    requestBody: TRequest,
    options: { signal: AbortSignal }
  ) => Promise<TResponse>;
};
export type UseFetchResult<TRequest, TResponse> = {
  fetch: (requestBody: TRequest, retryOnFail?: boolean) => Promise<TResponse>;
  cancelFetch: () => void;
  loading: boolean;
};

const RETRY_DELAY = 2_000;

export function useFetch<TRequest, TResponse>({
  request,
}: UseFetchOptions<TRequest, TResponse>): UseFetchResult<TRequest, TResponse> {
  const [loading, setLoading] = useState(false);
  const abortController = useRef<AbortController | null>(null);

  const cancelFetch = () => abortController.current?.abort();

  const retryFetch = async (requestBody: TRequest) => {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY));
    return await fetch(requestBody, false);
  };

  const fetch: UseFetchResult<TRequest, TResponse>['fetch'] = async (
    requestBody,
    retryOnFail = false
  ) => {
    cancelFetch();
    abortController.current = new AbortController();

    setLoading(true);
    try {
      const res = await request(requestBody, {
        signal: abortController.current.signal,
      });

      abortController.current = null;
      return res;
    } catch (error) {
      if (retryOnFail && isRetryableError(error)) {
        return await retryFetch(requestBody);
      }
      throw error;
    } finally {
      setLoading(false);
    }
  };

  return { fetch, loading, cancelFetch };
}
