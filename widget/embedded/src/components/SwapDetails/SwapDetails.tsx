import type { SwapDetailsProps } from './SwapDetails.types';
import type { ModalState } from '../SwapDetailsModal';
import type { SwitchNetworkModalState } from '../SwapDetailsModal/SwapDetailsModal.types';

import { i18n } from '@lingui/core';
import {
  Button,
  Divider,
  QuoteCost,
  StepDetails,
  Typography,
} from '@rango-dev/ui';
import { useWallets } from '@rango-dev/wallets-react';
import BigNumber from 'bignumber.js';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  GAS_FEE_MAX_DECIMALS,
  GAS_FEE_MIN_DECIMALS,
  PERCENTAGE_CHANGE_MAX_DECIMALS,
  PERCENTAGE_CHANGE_MIN_DECIMALS,
  TOKEN_AMOUNT_MAX_DECIMALS,
  TOKEN_AMOUNT_MIN_DECIMALS,
  USD_VALUE_MAX_DECIMALS,
  USD_VALUE_MIN_DECIMALS,
} from '../../constants/routing';
import { sdk } from '../../services/sdk';
import { getSwitchError } from '../../services/sdkWallets';
import { useAppStore } from '../../store/AppStore';
import { useNotificationStore } from '../../store/notification';
import { useQuoteStore } from '../../store/quote';
import { UiEventTypes } from '../../types';
import { getContainer } from '../../utils/common';
import { emitUiEvent } from '../../utils/events';
import {
  getOutputAmount,
  getStepWallet,
  getSwapDateOf,
  getSwapsOf,
} from '../../utils/historyItem';
import {
  getDiagnosisUrlOf,
  getLastConvertedTokenOf,
  isSwapEnded,
} from '../../utils/historyItemSteps';
import {
  numberToString,
  roundedSecondsToString,
  totalArrivalTime,
} from '../../utils/numbers';
import {
  createRetryQuoteOf,
  getPriceImpact,
  getPriceImpactLevel,
} from '../../utils/quote';
import {
  getChangeNetworkMessage,
  getRequiredNetworkOf,
  getSwapMessagesOf,
  getUsdFeeOfStep,
  shouldRetrySwapOf,
} from '../../utils/swap';
import { getConciseAddress } from '../../utils/wallets';
import { SuffixContainer } from '../HeaderButtons/HeaderButtons.styles';
import { Layout } from '../Layout';
import { QuoteSummary } from '../Quote';
import {
  SwapDetailsCompleteModal,
  SwapDetailsModal,
} from '../SwapDetailsModal';

import { RequestIdRow } from './RequestIdRow';
import { SwapDateRow } from './SwapDateRow';
import { getSteps, getStepState } from './SwapDetails.helpers';
import {
  Container,
  ErrorMessages,
  MessageText,
  outputStyles,
  StepsList,
  titleStepsStyles,
} from './SwapDetails.styles';

const SUCCESS_SWITCH_NETWORK_MODAL_CLOSE_DELAY = 3000;

export function SwapDetails(props: SwapDetailsProps) {
  const { item, requestId, onDelete, onCancel } = props;
  const blockchains = useAppStore().blockchains();
  const swappers = useAppStore().swappers();
  const { findToken } = useAppStore();
  const retry = useQuoteStore().use.retry();
  const navigate = useNavigate();
  const { canSwitchNetworkTo, getWalletInfo } = useWallets();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalState, setModalState] = useState<ModalState>(null);
  const [showCompletedModal, setShowCompletedModal] = useState<
    'success' | 'failed' | null
  >(null);
  const [networkChanged, setNetworkChanged] = useState(false);
  const wasSwitchingNetwork = useRef(false);

  const getNotifications = useNotificationStore.use.getNotifications();
  const removeNotification = useNotificationStore.use.removeNotification();
  const notifications = getNotifications();
  const lastEvent = useNotificationStore.use
    .notifications()
    .find((notification) => notification.requestId === requestId)?.event;
  const isSwitchingNetwork =
    lastEvent?.type === 'tx_execution' && lastEvent.status === 'switch_network';
  const status = item._queue.status;
  const ended = isSwapEnded(item);
  const completedStatus =
    status === 'SUCCESS'
      ? 'success'
      : status === 'FAILED' || status === 'CANCELED'
      ? 'failed'
      : null;

  const handleChangeModalState = (state: ModalState) => {
    setIsModalOpen(true);
    setModalState(state);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
  };

  const lastConvertedTokenInFailedSwap = getLastConvertedTokenOf(item);

  const swapDate = getSwapDateOf(item);
  const shouldRetry = shouldRetrySwapOf(item);

  const blockReason = item._queue.blocked?.reason ?? null;
  const stepWallet = getStepWallet(item);

  const requiredNetwork = getRequiredNetworkOf(item);

  const canSwitchNetwork = (): boolean => {
    if (
      !stepWallet ||
      (blockReason !== 'NETWORK_MISMATCH' && !isSwitchingNetwork)
    ) {
      return false;
    }
    if (getWalletInfo(stepWallet.walletId)?.mobileWallet) {
      return true;
    }
    try {
      return canSwitchNetworkTo(stepWallet.walletId, requiredNetwork, {
        namespace: 'EVM',
        network: requiredNetwork,
      });
    } catch {
      return false;
    }
  };
  const switchNetworkIsAvailable = canSwitchNetwork();

  // `execute` on a blocked swap makes the SDK try the switch again; it blocks again if the switch fails.
  const handleSwitchNetwork = () => {
    handleCloseModal();
    sdk()
      .execute(requestId)
      .catch((error: unknown) => console.error(error));
  };

  const stepMessage = isSwitchingNetwork
    ? {
        shortMessage: getChangeNetworkMessage(item),
        detailedMessage: { content: '', long: false },
      }
    : getSwapMessagesOf(
        item,
        getWalletInfo,
        stepWallet ? getSwitchError(stepWallet.walletId) : undefined
      );
  const switchNetworkModalState: SwitchNetworkModalState = isSwitchingNetwork
    ? {
        type: 'loading',
        title: i18n.t('Change Network'),
        description: `We’re switching the connected network to ${requiredNetwork}. Please check your wallet.`,
      }
    : networkChanged
    ? {
        type: 'success',
        title: i18n.t('Network Changed'),
        description: 'The network has been successfully changed.',
      }
    : {
        type: 'error',
        title: i18n.t('Network Switch Failed'),
        description: stepMessage.shortMessage,
      };
  const steps = getSteps({
    item,
    switchNetworkIsAvailable,
    isSwitchingNetwork,
    handleSwitchNetworkClick: handleSwitchNetwork,
    blockReason,
    setNetworkModal: handleChangeModalState,
    message: stepMessage,
    blockchains: blockchains,
    swappers,
  });
  const swaps = getSwapsOf(item);
  const numberOfSteps = steps.length;
  const [firstSwap, lastSwap] = [swaps[0], swaps[numberOfSteps - 1]];
  const inputAmount = item._storage.data.requestAmount;
  const outputAmount = getOutputAmount(item) || undefined;

  const totalFee = swaps.reduce(
    (totalFee, swap) => totalFee + getUsdFeeOfStep(swap, findToken).toNumber(),
    0
  );

  const diagnosisUrl = getDiagnosisUrlOf(item);

  const outputUsdValue = numberToString(
    parseFloat(outputAmount || '0') * (lastSwap?.to.usdPrice || 0),
    USD_VALUE_MIN_DECIMALS,
    USD_VALUE_MAX_DECIMALS
  );

  const inputUsdValue = numberToString(
    parseFloat(inputAmount) * (firstSwap?.from.usdPrice || 0),
    USD_VALUE_MIN_DECIMALS,
    USD_VALUE_MAX_DECIMALS
  );

  const realOutputUsdValue = outputAmount
    ? new BigNumber(outputAmount)
        .multipliedBy(lastSwap?.to.usdPrice || 0)
        .toString()
    : '';

  const realInputUsdValue = new BigNumber(inputAmount)
    .multipliedBy(firstSwap?.from.usdPrice || 0)
    .toString();

  const percentageChange = getPriceImpact(inputUsdValue, outputUsdValue);

  const stepDetailMessage =
    stepMessage.detailedMessage.content || stepMessage.shortMessage;

  const completeModalDesc =
    status === 'SUCCESS' ? (
      i18n.t({
        id: 'You have received {amount} {token} in {conciseAddress} wallet on {chain} chain.',
        values: {
          amount: numberToString(
            outputAmount,
            TOKEN_AMOUNT_MIN_DECIMALS,
            TOKEN_AMOUNT_MAX_DECIMALS
          ),
          token: steps[numberOfSteps - 1]?.to.token.displayName,
          conciseAddress: getConciseAddress(
            (lastSwap &&
              item._storage.data.selectedWallets[lastSwap.to.blockchain]
                ?.address) ||
              ''
          ),
          chain: steps[numberOfSteps - 1]?.to.chain.displayName,
        },
      })
    ) : (
      <ErrorMessages>
        <Typography
          variant="body"
          size="medium"
          color="neutral700"
          align="center">
          {!stepDetailMessage ? i18n.t('Transaction was not sent.') : ''}
          {lastConvertedTokenInFailedSwap
            ? `${i18n.t({
                id: '{amount} {symbol} on {blockchain} remains in your wallet.',
                values: {
                  amount: lastConvertedTokenInFailedSwap.outputAmount,
                  symbol: lastConvertedTokenInFailedSwap.symbol,
                  blockchain: lastConvertedTokenInFailedSwap.blockchain,
                },
              })}`
            : ''}
        </Typography>
        {stepDetailMessage && (
          <MessageText
            align="center"
            variant="body"
            size="medium"
            color="neutral700">
            <b>Reason:</b> {stepDetailMessage}
          </MessageText>
        )}
      </ErrorMessages>
    );

  useEffect(() => {
    const existNotification = notifications.find(
      (n) => n.requestId === requestId
    );
    if (existNotification) {
      if (completedStatus) {
        setShowCompletedModal(completedStatus);
        removeNotification(requestId);
        handleCloseModal();
      } else if (showCompletedModal) {
        setShowCompletedModal(null);
      }
    }
  }, [status, requestId]);

  // The SDK has no event for a successful switch: another `tx_execution` event right after it means it worked.
  useEffect(() => {
    const switchEnded = wasSwitchingNetwork.current && !isSwitchingNetwork;
    wasSwitchingNetwork.current = isSwitchingNetwork;
    if (switchEnded && lastEvent?.type === 'tx_execution') {
      setNetworkChanged(true);
      return;
    }
    if (isSwitchingNetwork || switchNetworkIsAvailable) {
      setNetworkChanged(false);
      handleChangeModalState('switchNetwork');
      return;
    }
    if (blockReason === 'NOT_CONNECTED' || blockReason === 'ACCOUNT_MISMATCH') {
      handleChangeModalState('connectWallet');
      return;
    }
    if (modalState === 'connectWallet' || modalState === 'switchNetwork') {
      handleCloseModal();
    }
  }, [blockReason, isSwitchingNetwork]);

  useEffect(() => {
    if (!networkChanged) {
      return;
    }
    const timeout = setTimeout(() => {
      if (modalState === 'switchNetwork') {
        handleCloseModal();
      }
      setNetworkChanged(false);
    }, SUCCESS_SWITCH_NETWORK_MODAL_CLOSE_DELAY);
    return () => clearTimeout(timeout);
  }, [networkChanged, modalState]);

  return (
    <Layout
      header={{
        title: i18n.t('Swap Details'),
        onCancel: !ended ? () => handleChangeModalState('cancel') : undefined,
        suffix: ended && (
          <SuffixContainer>
            <Button
              id="widget-swap-details-delete-btn"
              variant="ghost"
              type="error"
              size="xsmall"
              onClick={() => handleChangeModalState('delete')}>
              <Typography size="medium" variant="label" color="error">
                {i18n.t('Delete')}
              </Typography>
            </Button>
          </SuffixContainer>
        ),
      }}
      footer={
        shouldRetry &&
        !showCompletedModal && (
          <Button
            fullWidth
            id="widget-swap-details-try-again-btn"
            variant="contained"
            type="primary"
            size="large"
            onClick={() => {
              emitUiEvent({
                type: UiEventTypes.SWAP_RETRIED,
                payload: { routeId: requestId },
              });
              const swapInput = createRetryQuoteOf(
                item,
                blockchains,
                findToken
              );
              retry(swapInput);
              setTimeout(() => {
                const home = '../../';
                navigate(home);
              }, 0);
            }}>
            {i18n.t('Try again')}
          </Button>
        )
      }>
      <Container compact ref={containerRef}>
        <RequestIdRow requestId={requestId} />
        <SwapDateRow date={swapDate} isFinished={!!item._storage.finishedAt} />

        <div className={outputStyles()}>
          <QuoteCost
            fee={numberToString(
              String(totalFee),
              GAS_FEE_MIN_DECIMALS,
              GAS_FEE_MAX_DECIMALS
            )}
            time={roundedSecondsToString(totalArrivalTime(swaps))}
            steps={numberOfSteps}
          />
          <QuoteSummary
            from={{
              price: {
                value: numberToString(
                  inputAmount,
                  TOKEN_AMOUNT_MIN_DECIMALS,
                  TOKEN_AMOUNT_MAX_DECIMALS
                ),
                usdValue: inputUsdValue,
                realUsdValue: realInputUsdValue,
                realValue: inputAmount,
              },
              token: {
                displayName: steps[0]?.from.token.displayName || '',
                image: steps[0]?.from.token.image,
              },
              chain: {
                image: steps[0]?.from.chain.image,
                displayName: steps[0]?.from.chain.displayName || '',
              },
            }}
            to={{
              price: {
                value: numberToString(
                  outputAmount,
                  TOKEN_AMOUNT_MIN_DECIMALS,
                  TOKEN_AMOUNT_MAX_DECIMALS
                ),
                usdValue: outputUsdValue,
                realUsdValue: realOutputUsdValue,
                realValue: outputAmount || '',
              },
              token: {
                displayName:
                  steps[numberOfSteps - 1]?.to.token.displayName || '',
                image: steps[numberOfSteps - 1]?.to.token.image,
              },
              chain: {
                image: steps[numberOfSteps - 1]?.to.chain.image,
                displayName:
                  steps[numberOfSteps - 1]?.to.chain.displayName || '',
              },
            }}
            percentageChange={numberToString(
              percentageChange,
              PERCENTAGE_CHANGE_MIN_DECIMALS,
              PERCENTAGE_CHANGE_MAX_DECIMALS
            )}
            warningLevel={getPriceImpactLevel(percentageChange ?? 0)}
          />
        </div>
        <div className={titleStepsStyles()}>
          <Typography variant="title" size="small">
            {i18n.t('Swaps steps')}
          </Typography>
        </div>
        <Divider size={8} />
        <StepsList>
          {steps.map((step, index) => {
            const key = index;
            const stepState = getStepState(item, index);
            const state =
              isSwitchingNetwork && stepState === 'in-progress'
                ? 'warning'
                : stepState;
            const isFocused =
              state === 'error' ||
              state === 'in-progress' ||
              state === 'warning' ||
              (state === 'completed' && index === steps.length - 1);
            return (
              <StepDetails
                className={'widget-swap-details-step-item-container'}
                key={key}
                step={step}
                type="swap-progress"
                ref={containerRef}
                state={state}
                hasSeparator={index !== 0}
                tabIndex={key}
                isFocused={isFocused}
                tooltipContainer={getContainer()}
              />
            );
          })}
        </StepsList>
      </Container>

      <SwapDetailsModal
        isOpen={isModalOpen}
        state={modalState}
        switchNetworkModalState={switchNetworkModalState}
        onClose={handleCloseModal}
        onCancel={onCancel}
        onDelete={onDelete}
        message={stepMessage.detailedMessage.content}
        item={item}
        handleSwitchNetwork={handleSwitchNetwork}
      />
      <SwapDetailsCompleteModal
        open={!!showCompletedModal}
        diagnosisUrl={diagnosisUrl}
        onClose={() => setShowCompletedModal(null)}
        status={status === 'SUCCESS' ? 'success' : 'failed'}
        priceValue={numberToString(
          outputAmount,
          TOKEN_AMOUNT_MIN_DECIMALS,
          TOKEN_AMOUNT_MAX_DECIMALS
        )}
        usdValue={outputUsdValue}
        realUsdValue={realOutputUsdValue}
        realValue={outputAmount || ''}
        percentageChange={numberToString(
          percentageChange,
          PERCENTAGE_CHANGE_MIN_DECIMALS,
          PERCENTAGE_CHANGE_MAX_DECIMALS
        )}
        token={{
          displayName: steps[numberOfSteps - 1]?.to.token.displayName || '',
          image: steps[numberOfSteps - 1]?.to.token.image,
        }}
        chain={{ image: steps[numberOfSteps - 1]?.to.chain.image }}
        description={completeModalDesc}
      />
    </Layout>
  );
}
