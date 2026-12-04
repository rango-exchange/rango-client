/* eslint-disable @typescript-eslint/no-magic-numbers */
import { describe, expect, test } from 'vitest';

import { getSlippageValidation } from './settings';

describe('getSlippageValidation', () => {
  test('is an error without a local warning at 0', () => {
    expect(getSlippageValidation(0)).toStrictEqual({
      type: 'error',
      message: 'Slippage must be greater than or equal to 0.01',
    });
  });

  test.each([5.01, 10, 30])(
    'is a warning with a local high slippage warning at %s',
    (slippage) => {
      expect(getSlippageValidation(slippage)).toStrictEqual({
        type: 'warning',
        message:
          'Your transaction is at risk of being frontrun due to high slippage tolerance.',
        quoteValidation: { type: 'HIGH_SLIPPAGE' },
      });
    }
  );

  test.each([0.01, 1, 5, 30.01])('is null at %s', (slippage) => {
    expect(getSlippageValidation(slippage)).toBeNull();
  });
});
