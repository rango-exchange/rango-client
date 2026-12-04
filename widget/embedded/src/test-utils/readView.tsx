import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** Renders a view hook once and returns what it read. */
export function readView<T>(useView: () => T): T {
  const values: T[] = [];
  function Probe() {
    values.push(useView());
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => {
    root.render(<Probe />);
  });
  act(() => {
    root.unmount();
  });
  if (!values.length) {
    throw new Error('the probe has not rendered');
  }
  return values[0] as T;
}
