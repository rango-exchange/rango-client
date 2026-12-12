import type { HighSlippageSettingsWarning, QuoteSdkWarning } from '../../types';
import type { AnySdkError } from '@rango-dev/sdk';

export interface PropTypes {
  error: AnySdkError | null;
  warning: QuoteSdkWarning | null;
  settingsWarning?: HighSlippageSettingsWarning | null;
  showWarningModal: boolean;
  confirmationDisabled: boolean;
  couldChangeSettings: boolean;
  skipAlerts?: boolean;
  refetchQuote: () => void;
  onOpenWarningModal: () => void;
  onCloseWarningModal: () => void;
  onConfirmWarningModal: () => void;
  onChangeSettings: () => void;
  onChangeSlippage?: (slippage: number | null) => void;
}

type ModalPropTypesKeys = keyof Omit<PropTypes, 'extraSpace' | 'loading'>;

export type ModalPropTypes = Pick<PropTypes, ModalPropTypesKeys> & {
  open: boolean;
};

export interface ModalContentData {
  title: string;
  value: string;
  valueColor?: string;
}
