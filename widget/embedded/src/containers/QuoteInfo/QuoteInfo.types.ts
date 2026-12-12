import type { QuoteProps } from '../../components/Quote/Quote.types';
import type { QuoteSdkWarning, SelectedQuote } from '../../types';
import type { AnySdkError } from '@rango-dev/sdk';

export type PropTypes = {
  quote: SelectedQuote | null;
  type: QuoteProps['type'];
  onClick?: (quote: SelectedQuote) => void;
  loading: boolean;
  tagHidden?: boolean;
  error: AnySdkError | null;
  warning: QuoteSdkWarning | null;
  id: string;
  autoScrollOnExpanding?: boolean;
  expanded?: boolean;
  onClickAllRoutes?: () => void;
  selected?: boolean;
  showModalFee?: boolean;
  fullExpandedMode?: boolean;
  container?: HTMLElement;
};
