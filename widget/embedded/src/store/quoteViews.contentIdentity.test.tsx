import type { QuoteEntry } from '@rango-dev/sdk';

import { cleanup, render, screen } from '@testing-library/react';
import React from 'react';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { ConfirmWalletsModal } from '../components/ConfirmWalletsModal/ConfirmWalletsModal';
import {
  createConfirmResult,
  createFakeSdk,
  createQuoteEntry,
} from '../test-utils/fakeSdk';
import {
  expectListUnchanged,
  expectSelectedUnchanged,
  latest,
  mark,
  mountHost,
  selectedValues,
  unmountHost,
} from '../test-utils/quoteViewProbes';
import { toSelectedQuote } from '../utils/quote';

import { useRefuelQuoteStore, useSwapQuoteStore } from './quote';

/*
 * The quote view behaviours that changed on purpose when the views became
 * derived selectors on the quote store: a view is kept per content rather than
 * per store write or SDK read, and the cache is re-read on any store update.
 */

const fake = vi.hoisted((): { sdk: unknown } => ({ sdk: null }));

vi.mock('../services/httpService', () => ({
  sdk: () => fake.sdk,
  httpService: () => {
    throw new Error('legacy client is not used here');
  },
}));

// Every reference stays the same, so only the quote can re-render the modal.
vi.mock('./AppStore', async (importOriginal) => {
  const blockchains = [{ name: 'ETH', shortName: 'Ethereum' }];
  const appStore = {
    blockchains: () => blockchains,
    config: { customDestination: false },
    connectedWallets: [],
    setWalletsAsSelected: () => undefined,
  };
  return {
    ...(await importOriginal<object>()),
    useAppStore: () => appStore,
  };
});

// The UI package's modal can load its own copy of React, which breaks its hooks.
vi.mock('../components/common/WatermarkedModal', () => ({
  WatermarkedModal: (props: { open: boolean; children: React.ReactNode }) =>
    props.open ? <div>{props.children}</div> : null,
}));

// The wallet list needs the wallet providers.
vi.mock('../components/ConfirmWalletsModal/WalletList', () => ({
  WalletList: ({ chain }: { chain: string }) => (
    <div>{`wallets: ${chain}`}</div>
  ),
}));

const initialSwapState = useSwapQuoteStore.getState();
const initialRefuelState = useRefuelQuoteStore.getState();
const fakeSdk = createFakeSdk();
fake.sdk = fakeSdk;

const ROUTE = 'route-1';

function swap() {
  return useSwapQuoteStore.getState();
}

let defaultSwapQuote: QuoteEntry;
let otherSwapQuote: QuoteEntry;

beforeEach(() => {
  fakeSdk.clear();
  useSwapQuoteStore.setState(initialSwapState, true);
  useRefuelQuoteStore.setState(initialRefuelState, true);
  swap().setInputAmount('1');

  defaultSwapQuote = createQuoteEntry({ requestId: 'a', outputAmount: '2000' });
  otherSwapQuote = createQuoteEntry({ requestId: 'b', outputAmount: '1500' });
  fakeSdk.addQuotes(ROUTE, [defaultSwapQuote, otherSwapQuote]);
  swap().setQuotesResult(ROUTE, 'a');

  mountHost();
});

afterEach(() => {
  unmountHost();
});

describe('a new state object with the same content', () => {
  test('skips a render of both views when the same quote result is written again', () => {
    const stateBefore = swap();
    const before = mark();

    act(() => {
      swap().setQuotesResult(ROUTE, 'a');
    });

    expect(swap()).not.toBe(stateBefore);
    expect(swap().selectedQuoteId).toBe(stateBefore.selectedQuoteId);
    expectSelectedUnchanged(before);
    expect(latest(selectedValues)).toEqual(toSelectedQuote(defaultSwapQuote));
    expectListUnchanged(before);
  });

  test('skips a render of both views when the selected card is clicked again', () => {
    const stateBefore = swap();
    const before = mark();

    act(() => {
      swap().setSelectedQuoteId('a');
    });

    expect(swap()).not.toBe(stateBefore);
    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });

  test('keeps the confirmed view on a re-confirm without a new confirm result', () => {
    fakeSdk.addConfirmed(
      createConfirmResult({ requestId: 'a', outputAmount: '1990' })
    );
    act(() => {
      swap().setSelectedQuoteId('a');
    });
    const stateBefore = swap();
    const before = mark();
    expect(before.selected?.outputAmount).toBe('1990');

    act(() => {
      swap().setSelectedQuoteId('a');
    });

    expect(swap()).not.toBe(stateBefore);
    expectSelectedUnchanged(before);
    expectListUnchanged(before);
  });
});

describe('the confirm wallets modal', () => {
  const MAX_READS = 100;

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test('settles after mounting while every sdk read returns new objects', () => {
    const { readQuotes } = fakeSdk;
    let reads = 0;
    // A render loop inside `act` never ends, so it fails here instead.
    vi.spyOn(fakeSdk, 'readQuotes').mockImplementation((routeId) => {
      reads += 1;
      if (reads > MAX_READS) {
        throw new Error('the modal keeps re-rendering');
      }
      return readQuotes(routeId);
    });

    render(
      <MemoryRouter>
        <ConfirmWalletsModal
          open
          loading={false}
          onClose={vi.fn()}
          onCancel={vi.fn()}
          onCheckBalance={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('wallets: ETH')).toBeTruthy();
    expect(reads).toBeGreaterThan(0);
  });
});
