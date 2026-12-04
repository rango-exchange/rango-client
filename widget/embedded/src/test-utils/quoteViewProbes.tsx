import type { SwapMode } from '../hooks/useSwapMode';
import type { Root } from 'react-dom/client';

import React, { memo, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { expect } from 'vitest';

import { SwapModeContext } from '../hooks/useSwapMode';

import { useQuoteListView, useSelectedQuoteView } from './quoteViews';

/*
 * The shared harness of the quote view re-render tests. The probes read the
 * views only through `./quoteViews`. A test file still mocks the http service
 * itself, since `vi.mock` is hoisted per file.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/*
 * Every render of a probe pushes the view it read, so the array length is the
 * render count and the last item is the latest value.
 */
export const selectedValues: Array<ReturnType<typeof useSelectedQuoteView>> =
  [];
export const listValues: Array<ReturnType<typeof useQuoteListView>> = [];

/*
 * Each probe has its own local state, so a test can re-render it for a reason
 * outside the quote views while the views' inputs stay the same.
 */
export const probes: {
  rerenderSelected: () => void;
  rerenderList: () => void;
} = {
  rerenderSelected: () => undefined,
  rerenderList: () => undefined,
};

const SelectedQuoteProbe = memo(function SelectedQuoteProbe() {
  const [, setRenderCount] = useState(0);
  probes.rerenderSelected = () => setRenderCount((count) => count + 1);
  selectedValues.push(useSelectedQuoteView());
  return null;
});

const QuoteListProbe = memo(function QuoteListProbe() {
  const [, setRenderCount] = useState(0);
  probes.rerenderList = () => setRenderCount((count) => count + 1);
  listValues.push(useQuoteListView());
  return null;
});

export const host: {
  rerender: () => void;
  switchMode: (mode: SwapMode) => void;
} = {
  rerender: () => undefined,
  switchMode: () => undefined,
};

function Host() {
  const [swapMode, setSwapMode] = useState<SwapMode>('swap');
  const [, setRenderCount] = useState(0);
  host.rerender = () => setRenderCount((count) => count + 1);
  host.switchMode = setSwapMode;
  const swapModeValue = useMemo(
    () => ({ swapMode, isMultiMode: true }),
    [swapMode]
  );

  return (
    <SwapModeContext.Provider value={swapModeValue}>
      <SelectedQuoteProbe />
      <QuoteListProbe />
    </SwapModeContext.Provider>
  );
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

/** Clears the recorded renders and mounts the probes in swap mode. */
export function mountHost() {
  selectedValues.length = 0;
  listValues.length = 0;
  const mountedContainer = document.createElement('div');
  document.body.appendChild(mountedContainer);
  const mountedRoot = createRoot(mountedContainer);
  container = mountedContainer;
  root = mountedRoot;
  act(() => {
    mountedRoot.render(<Host />);
  });
}

export function unmountHost() {
  const mountedRoot = root;
  act(() => {
    mountedRoot?.unmount();
  });
  container?.remove();
  container = null;
  root = null;
}

export function latest<T>(values: T[]): T {
  if (values.length === 0) {
    throw new Error('the probe has not rendered');
  }
  return values[values.length - 1] as T;
}

/*
 * Captures the render counts and the latest values, so a test can assert what
 * one action changed.
 */
export function mark() {
  return {
    selectedRenders: selectedValues.length,
    listRenders: listValues.length,
    selected: latest(selectedValues),
    list: latest(listValues),
  };
}

export type Mark = ReturnType<typeof mark>;

export function selectedRendersSince(before: Mark) {
  return selectedValues.length - before.selectedRenders;
}

export function listRendersSince(before: Mark) {
  return listValues.length - before.listRenders;
}

export function expectSelectedUnchanged(before: Mark) {
  expect(selectedRendersSince(before)).toBe(0);
  expect(latest(selectedValues)).toBe(before.selected);
}

export function expectListUnchanged(before: Mark) {
  expect(listRendersSince(before)).toBe(0);
  expect(latest(listValues)).toBe(before.list);
}
