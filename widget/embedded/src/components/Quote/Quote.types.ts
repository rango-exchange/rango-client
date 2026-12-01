import type { QuoteSdkWarning, SelectedQuote } from '../../types';
import type { AnySdkError } from '@rango-dev/sdk';
import type { Step } from '@rango-dev/ui';
import type { ReactNode } from 'react';

export type QuoteProps = {
  type: 'basic' | 'list-item' | 'swap-preview';
  error: AnySdkError | null;
  warning: QuoteSdkWarning | null;
  quote: SelectedQuote;
  input: { value: string; usdValue: string };
  output: { value: string; usdValue?: string };
  expanded?: boolean;
  tagHidden?: boolean;
  selected?: boolean;
  showModalFee?: boolean;
  onClickAllRoutes?: () => void;
  fullExpandedMode?: boolean;
  container?: HTMLElement;
};

export type optionProps = {
  value: string;
  label: string;
};

export type QuoteTriggerProps = {
  type: QuoteProps['type'];
  quoteRef: React.MutableRefObject<HTMLButtonElement | null>;
  selected: boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean | undefined>>;
  steps: Step[];
  expanded?: boolean;
  container?: HTMLElement;
};

export type QuoteTriggerImagesProps = {
  content: ReactNode;
  state?: 'error' | 'warning' | undefined;
  src: string;
  open?: boolean;
  className?: string;
  container?: HTMLElement;
};

export type QuoteCostDetailsProps = {
  quote: SelectedQuote | null;
  steps: number;
  time: string;
  feeWarning?: boolean;
  timeWarning?: boolean;
  showModalFee: boolean;
  fullExpandedMode?: boolean;
};
