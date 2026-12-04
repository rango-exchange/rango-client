import type { PropTypes as MessagesProps } from '../components/QuoteWarningsAndErrors/QuoteWarningsAndErrors.types';
import type { PropTypes as MetricsProps } from '../components/SwapMetrics/SwapMetrics.types';
import type { PropTypes as QuoteInfoProps } from '../containers/QuoteInfo/QuoteInfo.types';
import type { QuoteSdkWarning } from '../types';
import type { ComponentType, PropsWithChildren, ReactNode } from 'react';

import { fireEvent, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { useSwapQuoteStore } from '../store/quote';
import { useUiStore } from '../store/ui';
import { createFakeSdk, createQuoteEntry } from '../test-utils/fakeSdk';
import { swap } from '../test-utils/quoteMessageGoldens';
import {
  SDK_TOTAL_FEE,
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

import { Home } from './Home';

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

// The last props of each child; null when it has not rendered.
const props = vi.hoisted(
  (): {
    quoteInfo: QuoteInfoProps | null;
    metrics: MetricsProps | null;
    messages: MessagesProps | null;
  } => ({ quoteInfo: null, metrics: null, messages: null })
);

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

vi.mock('@rango-dev/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import('../test-utils/uiStubs')),
}));

// The real hook fetches on mount and replaces the quote.
vi.mock('../hooks/useSwapInput', () => ({
  useSwapInput: () => ({ fetch: vi.fn(), loading: false }),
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
vi.mock('../components/HeaderButtons', () => ({ HeaderButtons: () => null }));
vi.mock('../components/SameTokensWarning', () => ({
  SameTokensWarning: () => null,
}));
vi.mock('../containers/ExpandedQuotes', () => ({ ExpandedQuotes: () => null }));
vi.mock('../containers/Inputs', () => ({ Inputs: () => null }));

// These record their props and still render the real component.
vi.mock('../containers/QuoteInfo', async (importOriginal) => {
  const { QuoteInfo } = await importOriginal<{
    QuoteInfo: ComponentType<QuoteInfoProps>;
  }>();
  return {
    QuoteInfo: (quoteInfo: QuoteInfoProps) => {
      props.quoteInfo = quoteInfo;
      return <QuoteInfo {...quoteInfo} />;
    },
  };
});
vi.mock('../components/SwapMetrics', async (importOriginal) => {
  const { SwapMetrics } = await importOriginal<{
    SwapMetrics: ComponentType<MetricsProps>;
  }>();
  return {
    SwapMetrics: (metrics: MetricsProps) => {
      props.metrics = metrics;
      return <SwapMetrics {...metrics} />;
    },
  };
});
vi.mock('../components/QuoteWarningsAndErrors', async (importOriginal) => {
  const { QuoteWarningsAndErrors } = await importOriginal<{
    QuoteWarningsAndErrors: ComponentType<MessagesProps>;
  }>();
  return {
    QuoteWarningsAndErrors: (messages: MessagesProps) => {
      props.messages = messages;
      return <QuoteWarningsAndErrors {...messages} />;
    },
  };
});

const ROUTE = 'route-1';
const HIGH_SLIPPAGE = 10;
const LOCAL_WARNING = { type: 'HIGH_SLIPPAGE' };
const LOW_SLIPPAGE_TEXT =
  'We recommend you to increase slippage to at least 3 for this route.';

const fakeSdk = createFakeSdk();
fake.sdk = fakeSdk;
const initialQuoteState = useSwapQuoteStore.getState();
const initialUiState = useUiStore.getState();

beforeEach(() => {
  fakeSdk.clear();
  useSwapQuoteStore.setState(initialQuoteState, true);
  useUiStore.setState({ ...initialUiState, isActiveTab: true }, true);
  Object.assign(props, { quoteInfo: null, metrics: null, messages: null });
});

function renderHome(customSlippage: number, warning: QuoteSdkWarning | null) {
  const entry = createQuoteEntry({ requestId: 'a', swaps: [swap()] });
  fakeSdk.addQuotes(ROUTE, [
    {
      ...entry,
      metadata: { ...entry.metadata, warnings: warning ? [warning] : [] },
    },
  ]);
  const store = useSwapQuoteStore.getState();
  useSwapQuoteStore.setState({ fromToken: ETH_TOKEN, toToken: USDT_TOKEN });
  store.setInputAmount('1');
  store.setQuotesResult(ROUTE, 'a');

  renderWithStores(<Home />, {
    customSlippage,
    connectedWallets: [ETH_WALLET],
  });
}

const byId = (id: string) => document.getElementById(id);
const openModals = () =>
  screen.queryAllByRole('dialog').map((modal) => modal.id);
const getAlert = () => byId('widget-quote-warning-and-errors-alert');

describe('with a normal slippage', () => {
  test('every child gets the sdk warning, and its alert shows', () => {
    const warning = WARNINGS.INSUFFICIENT_SLIPPAGE;
    renderHome(1, warning);

    expect(byId('widget-home-expandable-quote-container')).toBeTruthy();
    expect(props.quoteInfo?.warning).toEqual(warning);
    expect(props.metrics?.quoteWarning).toEqual(warning);
    expect(props.messages?.warning).toEqual(warning);
    expect(props.messages?.settingsWarning).toBeNull();
    expect(props.messages?.skipAlerts).toBe(false);
    expect(getAlert()?.textContent).toContain(LOW_SLIPPAGE_TEXT);
  });

  test('the button opens the modal of the sdk warning', () => {
    renderHome(1, WARNINGS.UNKNOWN_PRICE);
    expect(openModals()).toEqual([]);

    fireEvent.click(byId('widget-swap-confirm-warning-btn') as HTMLElement);

    expect(openModals()).toEqual(['widget-unknown-price-warning-modal']);
  });

  test("the high value loss modal shows the sdk's fee", () => {
    renderHome(1, WARNINGS.HIGH_VALUE_LOSS);

    fireEvent.click(byId('widget-swap-confirm-warning-btn') as HTMLElement);

    expect(openModals()).toEqual(['widget-high-value-loss-warning-modal']);
    expect(screen.getByText('Gas cost').parentElement?.textContent).toBe(
      `Gas cost$${SDK_TOTAL_FEE}`
    );
  });

  test('no messages show without a warning or an error', () => {
    renderHome(1, null);

    expect(props.quoteInfo?.warning).toBeNull();
    expect(props.messages).toBeNull();
    expect(byId('widget-swap-confirm-swap-btn')).toBeTruthy();
  });

  test('messages show for a quote error alone', () => {
    useSwapQuoteStore.setState({ error: unknownSlippageError(0) });
    renderHome(1, null);

    expect(props.messages?.warning).toBeNull();
    expect(getAlert()?.textContent).toBe(UNKNOWN_SLIPPAGE_TEXT);
  });
});

describe('with a high slippage setting', () => {
  test('only the quote card loses the sdk warning, and its alert is skipped', () => {
    const warning = WARNINGS.UNKNOWN_PRICE;
    renderHome(HIGH_SLIPPAGE, warning);

    expect(props.quoteInfo?.warning).toBeNull();
    expect(props.metrics?.quoteWarning).toEqual(warning);
    expect(props.messages?.warning).toEqual(warning);
    expect(props.messages?.settingsWarning).toEqual(LOCAL_WARNING);
    expect(props.messages?.skipAlerts).toBe(true);
    expect(getAlert()).toBeNull();
    expect(screen.getByText('Caution, your slippage is high!')).toBeTruthy();
  });

  test('the button opens the slippage modal over the one of the sdk warning', () => {
    renderHome(HIGH_SLIPPAGE, WARNINGS.UNKNOWN_PRICE);

    fireEvent.click(byId('widget-swap-confirm-warning-btn') as HTMLElement);

    expect(openModals()).toEqual(['widget-slippage-warning-modal']);
    expect(screen.getByText('High slippage')).toBeTruthy();
  });

  test('the local warning alone shows the messages but never opens the modal', () => {
    renderHome(HIGH_SLIPPAGE, null);

    expect(props.metrics?.quoteWarning).toBeNull();
    expect(props.messages?.warning).toBeNull();
    expect(props.messages?.settingsWarning).toEqual(LOCAL_WARNING);

    fireEvent.click(byId('widget-swap-confirm-swap-btn') as HTMLElement);

    expect(props.messages?.showWarningModal).toBe(false);
    expect(openModals()).toEqual([]);
    expect(screen.getByTestId('location').textContent).toContain(
      'confirm-swap'
    );
  });
});

describe('at slippage 0', () => {
  test('every child keeps the sdk warning, and its alert is skipped', () => {
    const warning = WARNINGS.INSUFFICIENT_SLIPPAGE;
    renderHome(0, warning);

    expect(props.quoteInfo?.warning).toEqual(warning);
    expect(props.metrics?.quoteWarning).toEqual(warning);
    expect(props.messages?.warning).toEqual(warning);
    expect(props.messages?.settingsWarning).toBeNull();
    expect(props.messages?.skipAlerts).toBe(true);
    expect(getAlert()).toBeNull();
    expect(
      screen.getByText('Slippage cannot be set lower than 0.01%.')
    ).toBeTruthy();
  });

  test('the button opens the modal of the sdk warning', () => {
    renderHome(0, WARNINGS.UNKNOWN_PRICE);

    fireEvent.click(byId('widget-swap-confirm-warning-btn') as HTMLElement);

    expect(openModals()).toEqual(['widget-unknown-price-warning-modal']);
  });

  test('no messages show without a warning or an error', () => {
    renderHome(0, null);

    expect(props.messages).toBeNull();
  });
});
