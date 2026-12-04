import type {
  ButtonPropTypes,
  ModalPropTypes,
  StepDetailsProps,
} from '@rango-dev/ui';
import type { PropsWithChildren, ReactNode } from 'react';

import React from 'react';

/*
 * Stand-ins for the UI package's exports that use hooks, for a partial `vi.mock` of `@rango-dev/ui`.
 * The package can load its own copy of React, which breaks its hooks. Everything else in it stays real.
 * They keep only what a test reads: ids, text, children, and the disabled and open states.
 */

type ButtonProps = PropsWithChildren<
  Pick<ButtonPropTypes, 'id' | 'disabled' | 'onClick'>
>;

export function Button({ id, disabled, onClick, children }: ButtonProps) {
  return (
    <button id={id} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}
// Stitches uses a component's string as a CSS selector.
Button.toString = () => '._button';

export function IconButton(props: ButtonProps) {
  // eslint-disable-next-line jsx-id-attribute-enforcement/missing-ids
  return <Button {...props} />;
}
IconButton.toString = () => '._icon-button';

export function Modal(props: PropsWithChildren<ModalPropTypes>) {
  const { id, open, children, footer } = props;
  return open ? (
    <div id={id} role="dialog">
      {children}
      {footer}
    </div>
  ) : null;
}

export function Tooltip({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}

export const NumericTooltip = Tooltip;

export function StepDetails({ className, state, step }: StepDetailsProps) {
  return (
    <div className={className} data-state={state}>
      {step.alerts}
    </div>
  );
}

export function TokenAmount() {
  return null;
}

export function QuoteCost() {
  return null;
}

export function useIsTruncated() {
  return false;
}
