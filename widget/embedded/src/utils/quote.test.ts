import type { SdkWarning } from '@rango-dev/sdk';

import { describe, expect, it } from 'vitest';

import { createQuoteEntry } from '../test-utils/fakeSdk';
import { unknownSlippageError, WARNINGS } from '../test-utils/quoteMessages';

import { toSelectedQuote } from './quote';

const ALL_WARNINGS: SdkWarning[] = [
  { type: 'HIGH_FEE', message: 'sdk text', metadata: { totalFee: 50 } },
  WARNINGS.HIGH_VALUE_LOSS,
  {
    type: 'LONG_DURATION',
    message: 'sdk text',
    metadata: { estimatedTimeInSeconds: 7200 },
  },
];

describe('toSelectedQuote', () => {
  const entry = createQuoteEntry({ requestId: 'a' });

  it.each<[string, SdkWarning[]]>([
    ['no warnings', []],
    ['both highlight warnings and a high value loss', ALL_WARNINGS],
  ])('should keep %s unchanged', (_, warnings) => {
    const quote = toSelectedQuote({
      ...entry,
      metadata: { ...entry.metadata, warnings },
    });

    expect(quote.warnings).toBe(warnings);
  });

  it('should keep the warnings of an entry with an error', () => {
    const quote = toSelectedQuote({
      ...entry,
      metadata: {
        ...entry.metadata,
        warnings: ALL_WARNINGS,
        error: unknownSlippageError(0),
      },
    });

    expect(quote.warnings).toBe(ALL_WARNINGS);
  });
});
