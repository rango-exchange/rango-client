/*
 * TEMPORARY: `left-pad` is declared in package.json but missing from yarn.lock.
 * This test can only pass if `yarn install --frozen-lockfile` installed it anyway.
 * @ts-ignore no type definitions for left-pad
 */
import leftPad from 'left-pad';
import { expect, test } from 'vitest';

const PADDED_LENGTH = 3;

test('left-pad (not in yarn.lock) is installed and works', () => {
  expect(leftPad('7', PADDED_LENGTH, '0')).toBe('007');
});
