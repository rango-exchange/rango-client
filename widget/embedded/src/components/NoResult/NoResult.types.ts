import type { AnySdkError } from '@rango-dev/sdk';

export interface PropTypes {
  fetch: () => void;
  error: AnySdkError | null;
  size?: 'small' | 'large';
  skipAlerts?: boolean;
}

type AlertAction = {
  title: string;
  onClick: () => void;
};

type NotFoundAlert = {
  type: 'error' | 'warning';
  text: string;
  action: AlertAction | null;
};

export interface Info {
  alert: NotFoundAlert | null;
  description: string;
}
