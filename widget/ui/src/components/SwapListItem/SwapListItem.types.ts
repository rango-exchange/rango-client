export type Status = 'running' | 'failed' | 'success';

/** The step a swap is on: only its source and destination blockchains are read. */
export interface CurrentStep {
  fromBlockchain: string;
  toBlockchain: string;
}

export interface SwapListItemProps {
  requestId: string;
  creationTime: string;
  status: Status;
  onClick: (requestId: string) => void;
  swapTokenData: SwapTokenData;
  onlyShowTime?: boolean;
  className: string;
  tooltipContainer?: HTMLElement;
  currentStep: CurrentStep | null;
}

export interface LoadingProps {
  isLoading: true;
}

export type SwapListItemPropTypes = SwapListItemProps | LoadingProps;

export const StatusColors = {
  failed: 'error500',
  running: 'info500',
  success: 'success500',
};

export interface SwapTokenData {
  from: {
    token: {
      image?: string;
      displayName: string;
    };
    blockchain: {
      image?: string;
    };
    amount: string;
    realAmount: string;
  };

  to: {
    token: {
      image?: string;
      displayName: string;
    };
    blockchain: {
      image?: string;
    };
    amount: string;
    realAmount: string;
  };
}
