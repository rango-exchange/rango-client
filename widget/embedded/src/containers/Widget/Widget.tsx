import type { WidgetProps } from './Widget.types';
import type { PropsWithChildren } from 'react';

import React, { useMemo } from 'react';

import { AppRouter } from '../../components/AppRouter';
import { DEFAULT_CONFIG } from '../../store/slices/config';
import { Main } from '../App';
import { WidgetProvider } from '../WidgetProvider';

export function Widget(props: PropsWithChildren<WidgetProps>) {
  const isExternalWalletsEnabled = props.config?.externalWallets;
  // Created once: a new config (e.g. new balances) reaches the widget through its stores, not by re-rendering it all.
  const main = useMemo(() => <Main />, []);

  return (
    <AppRouter>
      {isExternalWalletsEnabled ? (
        main
      ) : (
        <WidgetProvider config={props.config ?? DEFAULT_CONFIG}>
          {main}
        </WidgetProvider>
      )}
    </AppRouter>
  );
}
