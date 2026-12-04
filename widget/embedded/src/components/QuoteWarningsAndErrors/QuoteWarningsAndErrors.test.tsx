import type { PropTypes } from './QuoteWarningsAndErrors.types';
import type { QuoteSdkWarning } from '../../types';

import { fireEvent, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, test, vi } from 'vitest';

import { swap } from '../../test-utils/quoteMessageGoldens';
import {
  bridgeLimitError,
  insufficientSlippage,
  noResultError,
  UNKNOWN_SLIPPAGE_TEXT,
  unknownSlippageError,
  WARNINGS,
} from '../../test-utils/quoteMessages';
import { renderWithStores } from '../../test-utils/renderWithStores';

import { QuoteWarningsAndErrors } from './QuoteWarningsAndErrors';

vi.mock('@rango-dev/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import('../../test-utils/uiStubs')),
}));

const MIN_REQUIRED_SLIPPAGE = 3.5;
const SLIPPAGE_MODAL = 'widget-slippage-warning-modal';

// The modal each SDK warning opens on its own.
const MODALS: Record<QuoteSdkWarning['type'], string | null> = {
  HIGH_VALUE_LOSS: 'widget-high-value-loss-warning-modal',
  UNKNOWN_PRICE: 'widget-unknown-price-warning-modal',
  INSUFFICIENT_SLIPPAGE: SLIPPAGE_MODAL,
  HIGH_SLIPPAGE: SLIPPAGE_MODAL,
  EXCESSIVE_OUTPUT_AMOUNT_CHANGE: null,
};

const CASES = Object.values(WARNINGS).map(
  (warning): [string, QuoteSdkWarning] => [warning.type, warning]
);

function renderMessages(props: Partial<PropTypes>) {
  const handlers = {
    refetchQuote: vi.fn(),
    onOpenWarningModal: vi.fn(),
    onCloseWarningModal: vi.fn(),
    onConfirmWarningModal: vi.fn(),
    onChangeSettings: vi.fn(),
    onChangeSlippage: vi.fn(),
  };
  renderWithStores(
    <QuoteWarningsAndErrors
      error={null}
      warning={null}
      showWarningModal={false}
      confirmationDisabled={false}
      couldChangeSettings={true}
      {...handlers}
      {...props}
    />
  );
  return handlers;
}

const getAlert = () =>
  document.getElementById('widget-quote-warning-and-errors-alert');
const getAlertButton = () =>
  document.getElementById('widget-quote-warning-error-change-settings-btn');
const openModals = () =>
  screen.queryAllByRole('dialog').map((modal) => modal.id);

describe('the alert', () => {
  test('shows the slippage error without a button', () => {
    renderMessages({ error: unknownSlippageError(0) });

    expect(getAlert()?.textContent).toBe(UNKNOWN_SLIPPAGE_TEXT);
    expect(getAlert()?.querySelector('button')).toBeNull();
  });

  test.each(CASES)('shows the slippage error over %s', (_type, warning) => {
    renderMessages({ error: unknownSlippageError(0), warning });

    expect(getAlert()?.textContent).toBe(UNKNOWN_SLIPPAGE_TEXT);
    expect(getAlert()?.querySelector('button')).toBeNull();
  });

  test.each([
    ['MIN', 'Bridge Limit Error: Please increase your amount.'],
    ['MAX', 'Bridge Limit Error: Please decrease your amount.'],
  ] as const)(
    'shows the %s bridge limit error over a warning, without a button',
    (limit, text) => {
      renderMessages({
        error: bridgeLimitError(swap(), limit, '1.5'),
        warning: WARNINGS.INSUFFICIENT_SLIPPAGE,
      });

      expect(getAlert()?.textContent).toBe(text);
      expect(getAlert()?.querySelector('button')).toBeNull();
    }
  );

  test('shows the warning for any other error', () => {
    renderMessages({
      error: noResultError(),
      warning: WARNINGS.UNKNOWN_PRICE,
    });

    expect(getAlert()?.textContent).toBe(
      'USD Price Unknown, Cannot calculate Price Impact.'
    );
  });

  test('is not shown for any other error without a warning', () => {
    renderMessages({ error: noResultError() });

    expect(getAlert()).toBeNull();
  });

  test('increases the slippage to the minimum the warning asks for', () => {
    const { onChangeSlippage } = renderMessages({
      warning: insufficientSlippage(
        [{ swapIndex: 0, slippage: '2' }],
        String(MIN_REQUIRED_SLIPPAGE)
      ),
    });

    expect(getAlert()?.textContent).toContain(
      'We recommend you to increase slippage to at least 3.5 for this route.'
    );
    expect(getAlertButton()?.textContent).toBe('Increase');
    fireEvent.click(getAlertButton() as HTMLElement);
    expect(onChangeSlippage).toHaveBeenCalledExactlyOnceWith(
      MIN_REQUIRED_SLIPPAGE
    );
  });

  test('stays on the sdk warning next to a settings warning', () => {
    renderMessages({
      warning: WARNINGS.UNKNOWN_PRICE,
      settingsWarning: { type: 'HIGH_SLIPPAGE' },
    });

    expect(getAlert()?.textContent).toBe(
      'USD Price Unknown, Cannot calculate Price Impact.'
    );
  });
});

describe('the warning modal', () => {
  test.each(CASES)('follows the sdk warning for %s', (_type, warning) => {
    renderMessages({ warning, showWarningModal: true });

    const modal = MODALS[warning.type];
    expect(openModals()).toEqual(modal ? [modal] : []);
  });

  test.each([...CASES, ['no SDK warning', null] as const])(
    'is only the high slippage one with a settings warning and %s',
    (_type, warning) => {
      renderMessages({
        warning,
        settingsWarning: { type: 'HIGH_SLIPPAGE' },
        showWarningModal: true,
      });

      expect(openModals()).toEqual([SLIPPAGE_MODAL]);
      expect(screen.getByText('High slippage')).toBeTruthy();
      expect(screen.queryByText('Low slippage')).toBeNull();
      expect(
        screen.getByText(
          'Caution, your slippage is high. Your trade may be front run.'
        )
      ).toBeTruthy();
    }
  );

  test('shows the fee and values from the high value loss metadata', () => {
    renderMessages({
      warning: WARNINGS.HIGH_VALUE_LOSS,
      showWarningModal: true,
    });

    const row = (title: string) =>
      screen.getByText(title).parentElement?.textContent;
    expect(row('Swapping')).toBe('Swapping$3,000');
    expect(row('Gas cost')).toBe('Gas cost$7.25');
    expect(row('Receiving')).toBe('Receiving$2,000');
    expect(row('Price impact')).toBe('Price impact%-33.33');
  });
});
