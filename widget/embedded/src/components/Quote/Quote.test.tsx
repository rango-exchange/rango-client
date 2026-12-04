import type { QuoteProps } from './Quote.types';
import type { SdkWarning } from '@rango-dev/sdk';
import type { QuoteCost } from '@rango-dev/ui';
import type { ComponentProps, ReactNode } from 'react';

import { screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, test, vi } from 'vitest';

import { createQuoteEntry } from '../../test-utils/fakeSdk';
import { swap, USDT } from '../../test-utils/quoteMessageGoldens';
import {
  bridgeLimitError,
  insufficientSlippage,
  UNKNOWN_SLIPPAGE_TEXT,
  unknownSlippageError,
  WARNINGS,
} from '../../test-utils/quoteMessages';
import { renderWithStores } from '../../test-utils/renderWithStores';
import { toSelectedQuote } from '../../utils/quote';

import { Quote } from './Quote';

vi.mock('@rango-dev/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import('../../test-utils/uiStubs')),
  QuoteCost: ({
    feeWarning,
    timeWarning,
  }: ComponentProps<typeof QuoteCost>) => (
    <div
      data-testid="quote-cost"
      data-fee-warning={feeWarning}
      data-time-warning={timeWarning}
    />
  ),
  FullExpandedQuote: ({ quoteCost }: { quoteCost: ReactNode }) => (
    <>{quoteCost}</>
  ),
}));

// A bridge limit finds its step by swapper, so each step has its own.
const FIRST_SWAP = { ...swap(), swapperId: 'SwapperA' };
const SECOND_SWAP = {
  ...swap({ from: USDT, fromAmount: '2.5' }),
  swapperId: 'SwapperB',
};
const THIRD_SWAP = { ...swap({ from: USDT }), swapperId: 'SwapperC' };

const QUOTE = toSelectedQuote(
  createQuoteEntry({
    requestId: 'a',
    swaps: [FIRST_SWAP, SECOND_SWAP, THIRD_SWAP],
  })
);

const USER_SLIPPAGE = 1.5;
const INDEX_OUT_OF_RANGE = 3;
const NO_MESSAGE = { state: undefined, texts: [] };

const HIGH_FEE: SdkWarning = {
  type: 'HIGH_FEE',
  message: 'sdk text',
  metadata: { totalFee: 50 },
};
const LONG_DURATION: SdkWarning = {
  type: 'LONG_DURATION',
  message: 'sdk text',
  metadata: { estimatedTimeInSeconds: 7200 },
};

/** Each step's state, with its alert's title and then its lines. */
function renderSteps(messages: Pick<QuoteProps, 'error' | 'warning'>) {
  renderWithStores(
    <Quote
      type="swap-preview"
      expanded
      quote={QUOTE}
      input={{ value: '1', usdValue: '3000' }}
      output={{ value: '2000', usdValue: '2000' }}
      {...messages}
    />,
    { customSlippage: USER_SLIPPAGE }
  );
  const steps = document.querySelectorAll<HTMLElement>(
    '.widget-quote-step-details-container'
  );
  return Array.from(steps, (step) => {
    const alerts = step.querySelectorAll(
      '#widget-quote-footer-step-alarm-alert'
    );
    expect(alerts.length).toBeLessThanOrEqual(1);
    const texts = step.querySelectorAll('._typography');
    return {
      state: step.dataset.state,
      texts: Array.from(texts, (text) => text.textContent),
    };
  });
}

/** The fee and time highlights passed to the quote's cost. */
function renderHighlights(warnings: SdkWarning[], fullExpandedMode: boolean) {
  renderWithStores(
    <Quote
      type="swap-preview"
      quote={{ ...QUOTE, warnings }}
      input={{ value: '1', usdValue: '3000' }}
      output={{ value: '2000', usdValue: '2000' }}
      error={null}
      warning={null}
      fullExpandedMode={fullExpandedMode}
    />
  );
  const { feeWarning, timeWarning } = screen.getByTestId('quote-cost').dataset;
  return { fee: feeWarning, time: timeWarning };
}

describe('the messages on the quote card steps', () => {
  test('are not shown without an error or a warning', () => {
    expect(renderSteps({ error: null, warning: null })).toEqual([
      NO_MESSAGE,
      NO_MESSAGE,
      NO_MESSAGE,
    ]);
  });

  test('show only the slippage error text on the step at its index', () => {
    expect(
      renderSteps({ error: unknownSlippageError(1), warning: null })
    ).toEqual([
      NO_MESSAGE,
      { state: 'error', texts: ['Slippage Error', UNKNOWN_SLIPPAGE_TEXT] },
      NO_MESSAGE,
    ]);
  });

  test('are not shown for a slippage error outside the steps', () => {
    expect(
      renderSteps({
        error: unknownSlippageError(INDEX_OUT_OF_RANGE),
        warning: null,
      })
    ).toEqual([NO_MESSAGE, NO_MESSAGE, NO_MESSAGE]);
  });

  test('show each recommended slippage on its own step', () => {
    const warning = insufficientSlippage(
      [
        { swapIndex: 0, slippage: '3' },
        { swapIndex: 2, slippage: '2' },
      ],
      '3'
    );

    expect(renderSteps({ error: null, warning })).toEqual([
      {
        state: 'warning',
        texts: [
          'Slippage Warning',
          'Minimum suggested slippage: 3',
          'Yours: 1.5',
        ],
      },
      NO_MESSAGE,
      {
        state: 'warning',
        texts: [
          'Slippage Warning',
          'Minimum suggested slippage: 2',
          'Yours: 1.5',
        ],
      },
    ]);
  });

  test('show the slippage error over a warning on the same step', () => {
    expect(
      renderSteps({
        error: unknownSlippageError(1),
        warning: insufficientSlippage([{ swapIndex: 1, slippage: '3' }], '3'),
      })
    ).toEqual([
      NO_MESSAGE,
      { state: 'error', texts: ['Slippage Error', UNKNOWN_SLIPPAGE_TEXT] },
      NO_MESSAGE,
    ]);
  });

  test('show an error and a warning on separate steps', () => {
    expect(
      renderSteps({
        error: unknownSlippageError(0),
        warning: insufficientSlippage([{ swapIndex: 2, slippage: '3' }], '3'),
      })
    ).toEqual([
      { state: 'error', texts: ['Slippage Error', UNKNOWN_SLIPPAGE_TEXT] },
      NO_MESSAGE,
      {
        state: 'warning',
        texts: [
          'Slippage Warning',
          'Minimum suggested slippage: 3',
          'Yours: 1.5',
        ],
      },
    ]);
  });

  test.each([
    ['MIN', false, 'Required: >= 4.5 USDT'],
    ['MIN', true, 'Required: > 4.5 USDT'],
    ['MAX', false, 'Required: <= 4.5 USDT'],
    ['MAX', true, 'Required: < 4.5 USDT'],
  ] as const)(
    'show the %s bridge limit (exclusive: %s) over a warning on the same step',
    (limit, exclusive, rangeText) => {
      expect(
        renderSteps({
          error: bridgeLimitError(SECOND_SWAP, limit, '4.5', exclusive),
          warning: insufficientSlippage([{ swapIndex: 1, slippage: '3' }], '3'),
        })
      ).toEqual([
        NO_MESSAGE,
        {
          state: 'error',
          texts: ['Bridge Limit Error', rangeText, 'Yours: 2.5 USDT'],
        },
        NO_MESSAGE,
      ]);
    }
  );
});

describe.each([
  ['summary', false],
  ['full-expanded', true],
])('the highlights in the %s view', (_, fullExpandedMode) => {
  test.each<[string, SdkWarning[], { fee: string; time: string }]>([
    ['no warnings', [], { fee: 'false', time: 'false' }],
    ['a high fee', [HIGH_FEE], { fee: 'true', time: 'false' }],
    ['a long duration', [LONG_DURATION], { fee: 'false', time: 'true' }],
    [
      'both with a high value loss',
      [WARNINGS.HIGH_VALUE_LOSS, HIGH_FEE, LONG_DURATION],
      { fee: 'true', time: 'true' },
    ],
  ])('match %s', (_, warnings, highlights) => {
    expect(renderHighlights(warnings, fullExpandedMode)).toEqual(highlights);
  });
});
