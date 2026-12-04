import type { SwapAlertsProps } from './SwapDetailsAlerts.types';

import { i18n } from '@lingui/core';
import { Alert, IconButton, LinkIcon } from '@rango-dev/ui';
import React, { Fragment } from 'react';

import {
  getStepExplorerUrlsOf,
  getStepStatusOf,
  getStepTxOf,
  hasAskedToSignCurrentStep,
} from '../../utils/historyItemSteps';

import { FailedAlert } from './SwapDetailsAlerts.Failed';
import { Alerts } from './SwapDetailsAlerts.styles';
import { WarningAlert } from './SwapDetailsAlerts.Warning';

export function SwapDetailsAlerts(props: SwapAlertsProps) {
  const {
    switchNetworkIsAvailable,
    handleSwitchNetworkClick,
    blockReason,
    setNetworkModal,
    message,
    item,
    index,
  } = props;

  const status = getStepStatusOf(item, index);
  const explorerUrls = getStepExplorerUrlsOf(item, index);
  const inProgress = status === 'running';
  // Before the wallet is asked to sign, and while a signed transaction is polled before any explorer link.
  const waitingProgress =
    inProgress &&
    (!hasAskedToSignCurrentStep(item) ||
      (getStepTxOf(item, index)?.execution.status === 'signed' &&
        !explorerUrls.length));

  return (
    <Alerts>
      {explorerUrls.map((explorerUrl, urlIndex, urls) => {
        const key = urlIndex + explorerUrl.url;
        const lastUrl = urlIndex === urls.length - 1;
        const loading = lastUrl && inProgress && !waitingProgress;
        const error = lastUrl && status === 'failed';

        return (
          <Fragment key={key}>
            <Alert
              id="widget-swap-details-tx-alert"
              type={
                lastUrl
                  ? (loading && 'loading') || (error && 'error') || 'success'
                  : 'success'
              }
              title={
                !explorerUrl.description
                  ? i18n.t('View transaction')
                  : `${explorerUrl.description} Tx`
              }
              action={
                explorerUrl.url && (
                  <IconButton
                    id="widget-swap-details-tx-link-icon-btn"
                    variant="ghost"
                    size="xsmall"
                    onClick={() => window.open(explorerUrl.url, '_blank')}>
                    <LinkIcon size={12} />
                  </IconButton>
                )
              }
            />
          </Fragment>
        );
      })}
      {waitingProgress && (
        <Alert
          id="widget-swap-details-loading-alert"
          type="loading"
          title={message.shortMessage}
        />
      )}
      {status === 'blocked' && !!message.shortMessage && (
        <WarningAlert
          switchNetworkIsAvailable={switchNetworkIsAvailable}
          handleSwitchNetworkClick={handleSwitchNetworkClick}
          blockReason={blockReason}
          setNetworkModal={setNetworkModal}
          message={message}
        />
      )}

      {status === 'failed' && <FailedAlert message={message} />}
    </Alerts>
  );
}
