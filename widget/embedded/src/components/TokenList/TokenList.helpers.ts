import type { TokenListHeader, TokenListRow } from './TokenList.types';
import type { Token } from 'rango-sdk';

import { containsText } from '../../utils/common';

export const filterTokens = (list: Token[], searchedFor: string) =>
  list.filter(
    (token) =>
      containsText(token.symbol, searchedFor) ||
      containsText(token.address || '', searchedFor) ||
      containsText(token.name || '', searchedFor)
  );

export function isHeaderRow(
  row: TokenListRow | undefined
): row is TokenListHeader {
  return typeof row === 'object' && 'kind' in row && row.kind === 'header';
}

export function startsWithHeaderRow(rows: TokenListRow[]) {
  return isHeaderRow(rows[0]);
}
