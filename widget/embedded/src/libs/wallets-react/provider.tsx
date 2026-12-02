import type { ProviderProps } from './types';

import React from 'react';

import { WalletContext } from './context';
import { useHubAdapter } from './hub/mod';

function Provider(props: ProviderProps) {
  const api = useHubAdapter(props);

  return (
    <WalletContext.Provider value={api}>
      {props.children}
    </WalletContext.Provider>
  );
}

export default Provider;
