import type { HistoryItem } from '../index';

import { describe, expect, expectTypeOf, test, vi } from 'vitest';

import { createHistoryItem } from '../test-utils/fakeSdk';

import { eventEmitter, widgetEventEmitter } from './eventEmitter';

describe('widgetEventEmitter', () => {
  test('passes the sdk changed event to a host handler with its history item', () => {
    const item = createHistoryItem({ requestId: 'r1' });
    const handler = vi.fn((event: HistoryItem) => {
      expectTypeOf(event).toEqualTypeOf<HistoryItem>();
    });

    widgetEventEmitter.on('changed', handler);
    eventEmitter.emit('changed', item);
    widgetEventEmitter.off('changed', handler);
    eventEmitter.emit('changed', item);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(item);
  });

  test('passes the sdk loaded event to a host handler', () => {
    const handler = vi.fn((event: undefined) => {
      expectTypeOf(event).toEqualTypeOf<undefined>();
    });

    widgetEventEmitter.on('loaded', handler);
    eventEmitter.emit('loaded', undefined);
    widgetEventEmitter.off('loaded', handler);
    eventEmitter.emit('loaded', undefined);

    expect(handler).toHaveBeenCalledTimes(1);
  });
});
