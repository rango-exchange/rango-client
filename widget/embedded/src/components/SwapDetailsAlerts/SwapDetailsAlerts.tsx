import type { SwapAlertsProps } from './SwapDetailsAlerts.types';

import { i18n } from '@lingui/core';
import { Alert, IconButton, LinkIcon } from '@rango-dev/ui';
import React, { Fragment } from 'react';

import {
  getStepExplorerUrlsOf,
  getStepStatusOf,
} from '../../utils/historyItemSteps';

import { FailedAlert } from './SwapDetailsAlerts.Failed';
import { Alerts } from './SwapDetailsAlerts.styles';
import { WarningAlert } from './SwapDetailsAlerts.Warning';

export function SwapDetailsAlerts(props: SwapAlertsProps) {
  const {
    switchNetworkIsAvailable,
    isSwitchingNetwork,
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
  const switchingNetwork = inProgress && isSwitchingNetwork;
  const waitingProgress =
    inProgress && !isSwitchingNetwork && !!message.shortMessage;

  return (
    <Alerts>
      {explorerUrls.map((explorerUrl, urlIndex, urls) => {
        const key = urlIndex + explorerUrl.url;
        const lastUrl = urlIndex === urls.length - 1;
        const loading = lastUrl && inProgress;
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
      {(status === 'blocked' || switchingNetwork) && !!message.shortMessage && (
        <WarningAlert
          switchNetworkIsAvailable={switchNetworkIsAvailable}
          isSwitchingNetwork={isSwitchingNetwork}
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
