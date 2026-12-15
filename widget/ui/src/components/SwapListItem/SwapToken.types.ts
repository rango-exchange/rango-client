import type {
  CurrentStep,
  LoadingProps,
  Status,
  SwapTokenData,
} from './SwapListItem.types.js';

export interface SwapTokenProps {
  data: SwapTokenData;
  status: Status;
  tooltipContainer?: HTMLElement;
  currentStep: CurrentStep | null;
}

export type PropTypes = SwapTokenProps | LoadingProps;
