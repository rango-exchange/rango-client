import type { QuoteSdkWarning } from '../types';
import type { AnySdkError, QuoteResult } from '@rango-dev/sdk';
import type { PropsWithChildren, ReactNode } from 'react';

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { useSwapQuoteStore } from '../store/quote';
import { useUiStore } from '../store/ui';
import {
  createConfirmResult,
  createFakeSdk,
  createQuoteEntry,
} from '../test-utils/fakeSdk';
import { swap } from '../test-utils/quoteMessageGoldens';
import {
  UNKNOWN_SLIPPAGE_TEXT,
  unknownSlippageError,
  WARNINGS,
} from '../test-utils/quoteMessages';
import {
  ETH_TOKEN,
  ETH_WALLET,
  renderWithStores,
  USDT_TOKEN,
} from '../test-utils/renderWithStores';

import { ConfirmSwapPage } from './ConfirmSwapPage';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

vi.mock('@rango-dev/logging-core', () => ({ warn: vi.fn() }));

vi.mock('@rango-dev/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import('../test-utils/uiStubs')),
}));

// The wallet list needs the wallet providers.
vi.mock('../components/ConfirmWalletsModal/WalletList', () => ({
  WalletList: () => null,
}));

// The rest of the page has no part in the messages.
vi.mock('../components/Layout', () => ({
  Layout: (props: PropsWithChildren<{ footer: ReactNode }>) => (
    <>
      {props.children}
      {props.footer}
    </>
  ),
  PageContainer: (props: PropsWithChildren) => <>{props.children}</>,
}));
vi.mock('../components/HeaderButtons/RefreshButton', () => ({
  RefreshButton: () => null,
}));

const ROUTE = 'route-1';
const INDEX_OUT_OF_RANGE = 5;
const QUOTE = { requestId: 'a', swaps: [swap()] };

const confirm = vi.fn<() => Promise<QuoteResult>>();
const fakeSdk = Object.assign(createFakeSdk(), { confirm });
fake.sdk = fakeSdk;
const initialQuoteState = useSwapQuoteStore.getState();
const initialUiState = useUiStore.getState();

beforeEach(() => {
  fakeSdk.clear();
  fakeSdk.execute.mockClear();
  confirm.mockReset();
  useSwapQuoteStore.setState(initialQuoteState, true);
  useUiStore.setState({ ...initialUiState, isActiveTab: true }, true);
});

function renderConfirm(quoteWalletsConfirmed: boolean) {
  fakeSdk.addQuotes(ROUTE, [createQuoteEntry(QUOTE)]);
  const store = useSwapQuoteStore.getState();
  useSwapQuoteStore.setState({
    fromToken: ETH_TOKEN,
    toToken: USDT_TOKEN,
    quoteWalletsConfirmed,
    selectedWallets: [ETH_WALLET],
  });
  store.setInputAmount('1');
  store.setQuotesResult(ROUTE, 'a');

  // The page leaves the tree once it navigates away, as in the app.
  renderWithStores(
    <Routes>
      <Route path="/" element={<ConfirmSwapPage />} />
      <Route path="/swaps/:requestId" element={null} />
    </Routes>,
    {
      config: { customDestination: false },
      connectedWallets: [ETH_WALLET],
      customSlippage: 1,
    } as Parameters<typeof renderWithStores>[1]
  );
}

function failConfirm(error: AnySdkError) {
  confirm.mockRejectedValue(error);
}

function confirmWith(warning: QuoteSdkWarning) {
  confirm.mockImplementation(async () => {
    const result = createConfirmResult(QUOTE);
    const confirmed = {
      ...result,
      metadata: { ...result.metadata, warnings: [warning] },
    };
    fakeSdk.addConfirmed(confirmed);
    return confirmed;
  });
}

const byId = (id: string) => document.getElementById(id);
const getAlert = () => byId('widget-quote-warning-and-errors-alert');
const getCard = () =>
  byId('widget-confirm-swap-quote-container') as HTMLElement;
const getStep = () =>
  getCard().querySelector<HTMLElement>('.widget-quote-step-details-container');

describe('a confirm that fails with an unknown slippage', () => {
  test('shows the alert above the card and marks the matching step', async () => {
    failConfirm(unknownSlippageError(0));
    renderConfirm(true);

    await waitFor(() =>
      expect(getAlert()?.textContent).toBe(UNKNOWN_SLIPPAGE_TEXT)
    );
    const order = getAlert()?.compareDocumentPosition(getCard()) ?? 0;
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(getAlert()?.querySelector('button')).toBeNull();
    expect(getStep()?.dataset.state).toBe('error');
    expect(getStep()?.textContent).toContain(UNKNOWN_SLIPPAGE_TEXT);
  });

  test('still shows the alert when no step has its index', async () => {
    failConfirm(unknownSlippageError(INDEX_OUT_OF_RANGE));
    renderConfirm(true);

    await waitFor(() =>
      expect(getAlert()?.textContent).toBe(UNKNOWN_SLIPPAGE_TEXT)
    );
    const order = getAlert()?.compareDocumentPosition(getCard()) ?? 0;
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(getStep()).toBeTruthy();
    expect(getStep()?.dataset.state).toBeUndefined();
    expect(getCard().textContent).not.toContain(UNKNOWN_SLIPPAGE_TEXT);
  });

  test('shows its text in the wallets modal', async () => {
    failConfirm(unknownSlippageError(0));
    renderConfirm(false);

    const confirmButton = byId(
      'widget-confirm-wallet-modal-confirm-btn'
    ) as HTMLElement;
    fireEvent.click(confirmButton);

    await waitFor(() =>
      expect(byId('widget-confirm-wallet-modal-error-alert')?.textContent).toBe(
        UNKNOWN_SLIPPAGE_TEXT
      )
    );
    expect(byId('widget-confirm-wallets-modal')).toBeTruthy();
  });
});

describe('a confirm with a warning', () => {
  test('shows a low slippage on its step only, without the alert', async () => {
    confirmWith(WARNINGS.INSUFFICIENT_SLIPPAGE);
    renderConfirm(true);

    await waitFor(() => expect(getStep()?.dataset.state).toBe('warning'));
    expect(screen.getByText('Minimum suggested slippage: 3')).toBeTruthy();
    expect(getAlert()).toBeNull();

    fireEvent.click(byId('widget-confirm-swap-start-btn') as HTMLElement);

    expect(screen.getByRole('dialog').id).toBe('widget-slippage-warning-modal');
    expect(screen.getByText('Low slippage')).toBeTruthy();
  });

  test('shows the alert of any other warning', async () => {
    confirmWith(WARNINGS.UNKNOWN_PRICE);
    renderConfirm(true);

    await waitFor(() =>
      expect(getAlert()?.textContent).toBe(
        'USD Price Unknown, Cannot calculate Price Impact.'
      )
    );
    expect(getStep()?.dataset.state).toBeUndefined();
  });
});

describe('starting the swap', () => {
  function confirmQuote() {
    confirm.mockImplementation(async () => {
      const result = createConfirmResult(QUOTE);
      fakeSdk.addConfirmed(result);
      return result;
    });
  }

  async function renderConfirmed() {
    confirmQuote();
    renderConfirm(true);
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    // Lets the page store the confirm result.
    await act(async () => undefined);
  }

  const getStartButton = () =>
    byId('widget-confirm-swap-start-btn') as HTMLButtonElement;
  const getLocation = () => screen.getByTestId('location').textContent;

  test('starts the swap with execute, then opens its details', async () => {
    let finishExecute = () => {};
    fakeSdk.execute.mockImplementationOnce(
      async () =>
        new Promise<undefined>((resolve) => {
          finishExecute = () => resolve(undefined);
        })
    );
    await renderConfirmed();

    fireEvent.click(getStartButton());

    await waitFor(() =>
      expect(fakeSdk.execute).toHaveBeenCalledWith('a', {
        transactionOptions: {
          slippage: '1',
          validations: { balance: true, fee: true },
        },
        swapMode: 'swap',
      })
    );
    expect(getLocation()).toBe('/');

    await act(async () => finishExecute());

    await waitFor(() => expect(getLocation()).toBe('/swaps/a'));
    expect(fakeSdk.execute).toHaveBeenCalledTimes(1);
  });

  test('keeps the start button disabled in an inactive tab', async () => {
    useUiStore.setState({ isActiveTab: false });
    await renderConfirmed();

    expect(getStartButton().disabled).toBe(true);
    fireEvent.click(getStartButton());

    await act(async () => undefined);
    expect(fakeSdk.execute).not.toHaveBeenCalled();
    expect(getLocation()).toBe('/');
  });
});
