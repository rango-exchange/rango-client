import type { Context } from '@hub3js/core';
import type { SolanaActions } from '@hub3js/solana';
import type { CaipAccount } from '@hub3js/std/types';

import { Hub3Error, NamespaceBuilder } from '@hub3js/core';
import { builders, CAIP_NAMESPACE } from '@hub3js/solana';
import * as commonBuilders from '@hub3js/std/builders';
import { standardizeAndThrowError } from '@hub3js/std/operators';
import { AccountId } from 'caip';

import { WALLET_ID } from '../constants.js';
import { setDerivationPath } from '../state.js';
import { getSolanaAccounts } from '../utils.js';

const connect = builders
  .connect()
  .action(async function (
    _context: Context<SolanaActions>,
    options: Parameters<SolanaActions['connect']>[0]
  ) {
    if (!options?.derivationPath) {
      throw new Hub3Error(
        'PROVIDER_UNEXPECTED',
        'Derivation Path can not be empty.'
      );
    }

    setDerivationPath(options.derivationPath);

    const result = await getSolanaAccounts();

    const formatAccounts = result.accounts.map(
      (account) =>
        AccountId.format({
          address: account,
          chainId: {
            namespace: CAIP_NAMESPACE,
            reference: result.chainId,
          },
        }) as CaipAccount
    );

    return formatAccounts;
  })
  .or(standardizeAndThrowError)
  .build();

const disconnect = commonBuilders.disconnect<SolanaActions>().build();

const solana = new NamespaceBuilder<SolanaActions>('Solana', WALLET_ID)
  .action(connect)
  .action(disconnect)
  .build();

export { solana };
