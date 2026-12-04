import { i18n } from '@lingui/core';

export const swapButtonTitles = () => {
  return {
    connectWallet: i18n.t('Connect Wallet'),
    swap: i18n.t('Swap'),
    swapAnyway: i18n.t('Swap anyway'),
    ethWarning: i18n.t('The route goes through Ethereum. Continue?'),
  };
};

/** The swap messages' detail for a swap the user canceled (a `USER_CANCEL` failure). */
export const SWAP_CANCEL_WARNING =
  "Warning: If you've already signed and sent a transaction, it won't be affected, but next swap steps will not be executed.";
