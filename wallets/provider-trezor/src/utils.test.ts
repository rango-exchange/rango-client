import { describe, expect, it } from 'vitest';

import { throwTrezorConnectionError } from './utils.js';

describe('throwTrezorConnectionError', () => {
  it('maps cancellation codes to a user rejection', () => {
    expect(() =>
      throwTrezorConnectionError({ message: 'Canceled', code: 'Method_Cancel' })
    ).toThrow(
      expect.objectContaining({ type: 'PROVIDER_USER_REJECTED_REQUEST' })
    );
  });

  it('maps other codes to an unexpected error', () => {
    expect(() =>
      throwTrezorConnectionError({
        message: 'Device not found',
        code: 'Device_NotFound',
      })
    ).toThrow(expect.objectContaining({ type: 'PROVIDER_UNEXPECTED' }));
  });
});
