import type { AllProxiedNamespaces, ExtensionLink } from './types.js';
import type {
  ConnectResult,
  EventHandler,
  NamespaceInputForConnect,
  WalletInfo,
} from '../legacy/mod.js';
import type { ProviderContext, ProviderProps } from '../types.js';
import type { Provider, WalletType } from '@hub3js/core';
import type { Event } from '@hub3js/core/store';
import type { Accounts, AccountsWithActiveChain } from '@hub3js/std/types';

import { Hub3Error } from '@hub3js/core';
import {
  getSupportedChainsFromNamespace,
  getSupportedChainsFromProvider,
} from '@rango-dev/internal-blockchains';
import { useEffect, useRef, useState } from 'react';
import { Ok, Result } from 'ts-results';

import {
  emitWalletDetectedOnce,
  toBlockchainName,
  WalletEventChannel,
  WalletEventTypes,
} from '../events.js';
import { Events } from '../legacy/mod.js';

import { autoConnect } from './autoConnect.js';
import { HUB_LAST_CONNECTED_WALLETS } from './constants.js';
import { reportConnectionFailure } from './errors.js';
import { createQueue, fromAccountIdToLegacyAddressFormat } from './helpers.js';
import { LastConnectedWalletsFromStorage } from './lastConnectedWallets.js';
import { useAutoConnect } from './useAutoConnect.js';
import { useHubRefs } from './useHubRefs.js';
import {
  isEvmNamespace,
  isSolanaNamespace,
  isUtxoNamespace,
  mapHubEventsToLegacy,
  transformHubResultToLegacyResult,
  tryConvertNamespaceNetworkToChainInfo,
} from './utils.js';

export type UseAdapterParams = Omit<ProviderProps, 'providers'> & {
  providers: Provider[];
};

export function useHubAdapter(params: UseAdapterParams): ProviderContext {
  const { getStore, getHub } = useHubRefs(params.providers);
  const [, rerender] = useState(0);
  // useEffect will run `subscribe` once, so we need a reference and mutate the value if it's changes.
  const dataRef = useRef({
    onUpdateState: params.onUpdateState,
    allBlockChains: params.allBlockChains,
    emitter: params.emitter,
  });
  const hubInitiated = useRef(false);

  /*
   * Params of each connection attempt for each wallet type are stored here.
   * Derivation path from params is used in `mapHubEventsToLegacy` to be added to the payload of connect events.
   */
  const lastConnectAttemptParamsRef = useRef<{
    [type: WalletType]: NamespaceInputForConnect[];
  }>({});

  const updateLastConnectAttemptParams = (
    type: WalletType,
    namespaces: NamespaceInputForConnect[] | undefined
  ) => {
    lastConnectAttemptParamsRef.current[type] = namespaces || [];
  };

  const queueTask = createQueue({
    // Once the user rejects one of a wallet's namespaces, or the wallet is locked, its remaining queued namespaces are abandoned.
    onError: (error, actions) => {
      if (error instanceof Hub3Error && error.type !== 'PROVIDER_UNEXPECTED') {
        actions.removeCurrentKeyFromQueue();
      }
    },
  });

  useEffect(() => {
    dataRef.current = {
      onUpdateState: params.onUpdateState,
      allBlockChains: params.allBlockChains,
      emitter: params.emitter,
    };
  }, [params]);

  useEffect(() => {
    const onUpdateState: EventHandler = (type, event, value, state, info) => {
      if (event === Events.INSTALLED && state.installed) {
        emitWalletDetectedOnce(type, dataRef.current.emitter);
      }
      dataRef.current.onUpdateState?.(type, event, value, state, info);
    };

    const onStoreEvent = (event: Event) => {
      try {
        mapHubEventsToLegacy(getHub(), event, onUpdateState, {
          allBlockChains: dataRef.current.allBlockChains,
          lastConnectAttemptParams: lastConnectAttemptParamsRef.current,
        });
      } catch (e) {
        console.error(e);
      }
      rerender((currentRender) => currentRender + 1);
    };

    getStore().subscribe(onStoreEvent).flushEvents();
  }, []);

  // Initialize hub only after blockchain meta is available (e.g. WalletConnect needs it at init).
  useEffect(() => {
    if (hubInitiated.current || !params.allBlockChains?.length) {
      return;
    }

    getHub().init(params.configs?.walletOptions);
    rerender((currentRender) => currentRender + 1);
    hubInitiated.current = true;
  }, [params.allBlockChains, params.configs?.walletOptions]);

  useAutoConnect({
    allBlockChains: params.allBlockChains,
    autoConnectHandler: () => {
      void autoConnect({
        allBlockChains: params.allBlockChains,
        getHub,
        wallets: params.configs?.wallets,
        emitter: dataRef.current.emitter,
      });
    },
  });

  const lastConnectedWalletsFromStorage = new LastConnectedWalletsFromStorage(
    HUB_LAST_CONNECTED_WALLETS
  );

  const api: ProviderContext = {
    canSwitchNetworkTo(type, network, namespace) {
      const provider = getHub().get(type);

      if (!provider) {
        // TODO: should throw an error
        return false;
      }

      if (!namespace) {
        throw new Error(
          'Passing namespace to `canSwitchNetworkTo` is required.'
        );
      }

      const proxiedNamespace = provider.findByNamespace(namespace.namespace);
      if (!proxiedNamespace) {
        throw new Error(
          `We couldn't find any matched namespace on your request provider. (requested namespace: ${namespace.namespace})`
        );
      }
      if (!('canSwitchNetwork' in proxiedNamespace)) {
        return false;
      }
      const namespacesProperty = provider
        .info()
        ?.metadata?.properties?.find(
          (property) => property.name === 'namespaces'
        );

      if (!dataRef.current.allBlockChains) {
        throw new Error(`Blockchains are not available`);
      }

      const namespaceMeta = namespacesProperty?.value.data.find(
        (providerNamespace) => providerNamespace.value === namespace.namespace
      );

      if (!namespaceMeta) {
        throw new Error(
          `NamespaceMeta is not defined for requested namespace: ${namespace.namespace}`
        );
      }

      const supportedChains = getSupportedChainsFromNamespace(
        namespaceMeta,
        dataRef.current.allBlockChains
      );

      return proxiedNamespace.canSwitchNetwork({
        network,
        supportedChains,
      });
    },
    async connect(type, namespaces) {
      const wallet = getHub().get(type);
      if (!wallet) {
        throw new Error(
          `You should add ${type} to provider first then call 'connect'.`
        );
      }

      if (!namespaces) {
        throw new Error('Passing namespace to `connect` is required.');
      }

      updateLastConnectAttemptParams(type, namespaces);

      // Check `namespace` and look into hub to see how it can match given namespace to hub namespace.
      const targetNamespaces: [
        NamespaceInputForConnect,
        AllProxiedNamespaces
      ][] = [];
      namespaces.forEach((namespace) => {
        const targetNamespace = namespace.namespace;

        const result = wallet.findByNamespace(targetNamespace);
        if (!result) {
          throw new Error(
            `We couldn't find any provider matched with your request namespace. (requested namespace: ${namespace.namespace})`
          );
        }

        targetNamespaces.push([namespace, result]);
      });

      // Try to run `connect` on matched namespaces
      const connectResultFromTargetNamespaces = targetNamespaces.map(
        async ([namespaceInput, namespace]) => {
          const network = tryConvertNamespaceNetworkToChainInfo(
            namespaceInput,
            params.allBlockChains || []
          );

          let connectNamespacePromise: () => Promise<
            Accounts | AccountsWithActiveChain
          >;

          if (isSolanaNamespace(namespace)) {
            connectNamespacePromise = async () =>
              namespace.connect({
                derivationPath: namespaceInput.derivationPath,
              });
          } else if (isEvmNamespace(namespace)) {
            connectNamespacePromise = async () =>
              namespace.connect(network, {
                derivationPath: namespaceInput.derivationPath,
              });
          } else if (isUtxoNamespace(namespace)) {
            connectNamespacePromise = async () =>
              namespace.connect({
                derivationPath: namespaceInput.derivationPath,
              });
          } else {
            connectNamespacePromise = async () => namespace.connect();
          }

          const connectNamespaceProcess = async () =>
            connectNamespacePromise()
              .catch((error: unknown) => {
                reportConnectionFailure(error, {
                  walletType: type,
                  namespace: namespaceInput.namespace,
                  origin: 'manual',
                });
                throw error;
              })
              .then<ConnectResult>(transformHubResultToLegacyResult)
              .then((connectResult) => {
                return {
                  response: connectResult,
                  input: {
                    namespace: namespaceInput.namespace,
                    network: namespaceInput.network,
                    supportsEagerConnect: 'canEagerConnect' in namespace,
                  },
                };
              });

          // Reconnecting an already connected namespace (e.g. only to switch its network) isn't reported.
          const connectNamespaceProcessWithEvents = async () => {
            if (namespace.state()[0]().connected) {
              return connectNamespaceProcess();
            }

            const eventPayload = {
              walletName: type,
              namespace: namespaceInput.namespace,
              origin: 'manual' as const,
            };
            const requestedChain = namespaceInput.network || null;

            dataRef.current.emitter?.emit(WalletEventChannel, {
              type: WalletEventTypes.WALLET_CONNECT_INITIATED,
              payload: { ...eventPayload, chain: requestedChain },
            });
            try {
              const result = await connectNamespaceProcess();
              dataRef.current.emitter?.emit(WalletEventChannel, {
                type: WalletEventTypes.WALLET_CONNECTED,
                payload: {
                  ...eventPayload,
                  chain: toBlockchainName(
                    result.response.network,
                    params.allBlockChains
                  ),
                },
              });
              return result;
            } catch (error) {
              dataRef.current.emitter?.emit(WalletEventChannel, {
                type: WalletEventTypes.WALLET_CONNECT_FAILED,
                payload: { ...eventPayload, chain: requestedChain },
              });
              throw error;
            }
          };
          return queueTask(connectNamespaceProcessWithEvents, type);
        }
      );

      /*
       * We need to connect to namespace one after another, sending multiple requests at the same time may be failed.
       * e.g. when wallet popup opens and asking for the password from the user, it should be resolved first, then other request will be resolved.
       */
      const connectResultWithLegacyFormat = await Promise.all(
        connectResultFromTargetNamespaces
      );

      // Keeping only namespaces that connected successfully and support eager connect, then we'll store them on storage for auto connect functionality.
      const successfullyConnectedSupportingEagerConnectNamespaces =
        connectResultWithLegacyFormat
          .filter(<T, E>(result: Result<T, E>): result is Ok<T> => result.ok)
          .filter((result) => result.val.input.supportsEagerConnect)
          .map((result) => ({
            namespace: result.val.input.namespace,
            network: result.val.input.network,
          }));

      if (successfullyConnectedSupportingEagerConnectNamespaces.length > 0) {
        lastConnectedWalletsFromStorage.addWallet(
          type,
          successfullyConnectedSupportingEagerConnectNamespaces
        );
      }

      // Getting rid of `input` from Result
      const connectResults = connectResultWithLegacyFormat.map((result) =>
        result.andThen((okResult) => new Ok(okResult.response))
      );

      const allResult = Result.all(...connectResults);
      if (allResult.err) {
        throw allResult.val;
      }

      return allResult.unwrap();
    },
    async disconnect(type, namespaces) {
      const wallet = getHub().get(type);
      if (!wallet) {
        throw new Error(
          `You should add ${type} to provider first then call 'disconnect'.`
        );
      }

      /*
       * Wait for every namespace to finish disconnecting, so callers (e.g.
       * single-namespace wallets switching namespace) don't start a new
       * connect while the previous disconnect is still in flight.
       */
      const disconnectPromises = Array.from(wallet.getAll().values())
        .filter((namespace) => {
          const namespaceShouldBeDisconnected =
            !namespaces || namespaces.includes(namespace.namespaceId);
          const namespaceIsConnected = namespace.state()[0]().connected;
          return namespaceShouldBeDisconnected && namespaceIsConnected;
        })
        .map(async (namespace) => {
          dataRef.current.emitter?.emit(WalletEventChannel, {
            type: WalletEventTypes.WALLET_DISCONNECTED,
            payload: { walletName: type, namespace: namespace.namespaceId },
          });
          return namespace.disconnect();
        });

      /*
       * `allSettled` keeps a failing namespace from rejecting the whole call
       * or skipping the storage cleanup below.
       */
      await Promise.allSettled(disconnectPromises);

      if (namespaces) {
        lastConnectedWalletsFromStorage.removeNamespacesFromWallet(
          type,
          namespaces
        );
      } else {
        lastConnectedWalletsFromStorage.removeWallets([type]);
      }
    },
    async disconnectAll() {
      const disconnectPromises: Promise<void>[] = Array.from(
        getHub().getAll().values()
      ).map(async (provider) => this.disconnect(provider.id));

      return await Promise.allSettled(disconnectPromises);
    },
    async getSigners(type) {
      const wallet = getHub().get(type);
      if (!wallet) {
        throw new Error(`You should add ${type} to provider first.`);
      }

      const info = wallet.info();
      if (!info) {
        throw new Error('Your provider should have required `info`.');
      }

      const providerProperties = info.metadata.properties;

      const signerProperty = providerProperties?.find(
        (property) => property.name === 'signers'
      );
      if (!signerProperty) {
        throw new Error('Your provider should contain signers property.');
      }

      return signerProperty.value.getSigners();
    },
    getWalletInfo(type) {
      const wallet = getHub().get(type);
      if (!wallet) {
        throw new Error(`You should add ${type} to provider first.`);
      }

      const info = wallet.info();
      if (!info) {
        throw new Error('Your provider should have required `info`.');
      }

      const installLink: Exclude<WalletInfo['installLink'], string> = {
        DEFAULT: '',
      };

      const { metadata } = info;
      const { extensions } = metadata;
      // `extensions` in legacy format was uppercase and also `DEFAULT` was used instead of `homepage`
      Object.keys(extensions).forEach((k) => {
        const key = k as ExtensionLink;

        if (key === 'homepage') {
          installLink.DEFAULT = extensions[key] || '';
        }

        const allowedKeys: ExtensionLink[] = [
          'firefox',
          'chrome',
          'brave',
          'edge',
        ];
        if (allowedKeys.includes(key)) {
          const upperCasedKey = key.toUpperCase() as keyof Exclude<
            WalletInfo['installLink'],
            string
          >;
          installLink[upperCasedKey] = extensions[key] || '';
        }
      });

      const providerProperties = metadata.properties;

      const namespacesProperty = providerProperties?.find(
        (property) => property.name === 'namespaces'
      );
      const derivationPathProperty = providerProperties?.find(
        (property) => property.name === 'derivationPath'
      );
      const detailsProperty = providerProperties?.find(
        (property) => property.name === 'details'
      );

      return {
        name: metadata.name,
        img: metadata.icon,
        installLink: installLink,
        // We don't have this values anymore, fill them with some values that communicate this.
        color: 'red',
        supportedChains: getSupportedChainsFromProvider(
          wallet,
          dataRef.current.allBlockChains
        ),
        isContractWallet: detailsProperty?.value?.isContractWallet,
        mobileWallet: detailsProperty?.value?.mobileWallet,
        // if set to false here, it will not show the wallet in mobile in anyways. to be compatible with old behavior, undefined is more appropirate.
        showOnMobile: detailsProperty?.value?.showOnMobile,
        needsNamespace: namespacesProperty?.value,
        needsDerivationPath: derivationPathProperty?.value,
        isHub: true,
        properties: metadata.properties,
      };
    },
    state(type) {
      const hubState = getHub().state();
      const wallet = getHub().get(type);
      const walletState = hubState[type];

      if (!walletState || !wallet) {
        // TODO: should throw an error
        return {
          connected: false,
          connecting: false,
          installed: false,
          reachable: false,
          accounts: null,
          network: null,
          namespaces: new Map(),
        };
      }

      const accounts = walletState.namespaces
        .filter((namespace) => namespace.connected)
        .flatMap((namespace) =>
          namespace.accounts?.map((accounts) =>
            fromAccountIdToLegacyAddressFormat(accounts)
          )
        )
        .filter((account): account is string => !!account);

      const namespacesState = new Map(
        Array.from(wallet.getAll(), ([_, value]) => [
          value.namespaceId,
          value.state()[0](),
        ])
      );

      const coreState = {
        connected: walletState.connected,
        connecting: walletState.connecting,
        installed: walletState.installed,
        reachable: true,
        accounts: accounts,
        network: null,
        namespaces: namespacesState,
      };
      return coreState;
    },
    async suggestAndConnect(type, namespace): Promise<ConnectResult> {
      const provider = getHub().get(type);

      if (!provider) {
        throw new Error(
          `You should add ${type} to provider first then call 'suggestAndConnect'.`
        );
      }
      const proxiedNamespace = provider.findByNamespace(namespace.namespace);
      if (!proxiedNamespace) {
        throw new Error(
          `We couldn't find any matched namespace on your request provider. (requested namespace: ${namespace.namespace})`
        );
      }
      if (!('suggest' in proxiedNamespace)) {
        throw new Error('Suggest is not implemented on the provider');
      }
      if (!namespace.network) {
        throw new Error('You should pass network to the suggest and connect');
      }
      throw new Error(
        `Suggest has not been implemented for given chain: ${namespace.network}`
      );
    },
    hubProvider(type) {
      /*
       * Return the instance registered in the hub, which holds the store. A
       * provider list can be rebuilt with the same ids, and the hub keeps the
       * instances it registered first, so a rebuilt one would have no store.
       */
      const provider = getHub().get(type);

      if (!provider) {
        throw new Error(
          `You're trying to access ${type} provider which is not found in hub providers. it may not be registered yet.`
        );
      }

      return provider;
    },
  };

  return api;
}
