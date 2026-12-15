import type { PropTypes } from './HistoryGroupedList.types';

import { i18n } from '@lingui/core';
import {
  Divider,
  GroupedVirtualizedList,
  Skeleton,
  SwapListItem,
  Typography,
} from '@rango-dev/ui';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import {
  TOKEN_AMOUNT_MAX_DECIMALS,
  TOKEN_AMOUNT_MIN_DECIMALS,
} from '../../constants/routing';
import { getContainer } from '../../utils/common';
import {
  getCurrentSwap,
  getListStatus,
  getOutputAmount,
} from '../../utils/historyItem';
import { numberToString } from '../../utils/numbers';

import { calculateGroupsSoFar } from './HistoryGroupedList.helpers';
import {
  Group,
  groupStyles,
  SwapItemContainer,
  SwapList,
  Time,
} from './HistoryGroupedList.styles';

const ITEMS_PER_PAGE = 10;

export function HistoryGroupedList(props: PropTypes) {
  const { list, onSwapClick, groupBy, isLoading } = props;
  const [currentGroupCounts, setCurrentGroupCounts] = useState<number[]>([]);
  const loadedItems = useRef(0);
  const { swaps, groupCounts, groups } = groupBy(list);

  const calculateGroups = useCallback(calculateGroupsSoFar, []);

  const loadMore = useCallback(() => {
    const remainedItems = list.length - loadedItems.current;
    if (remainedItems) {
      loadedItems.current += Math.min(remainedItems, ITEMS_PER_PAGE);
      setCurrentGroupCounts(calculateGroups(groupCounts, loadedItems.current));
    }
  }, [list.length]);

  useEffect(() => {
    if (!isLoading) {
      loadMore();
    }
  }, [isLoading, loadMore]);

  if (isLoading) {
    // The number of items presented in each group.
    const swaps = [1, 2];
    const loadingGroups = [swaps, swaps];
    return (
      <>
        {loadingGroups.map((group, index) => {
          const key = index;
          return (
            <Group key={key}>
              <Time>
                <Skeleton variant="text" width={60} size="small" />
                <Divider size={16} />
              </Time>
              <Divider size={4} />
              <SwapList>
                {group.map((_, index) => {
                  const key = index;
                  return <SwapListItem isLoading={true} key={key} />;
                })}
              </SwapList>
            </Group>
          );
        })}
      </>
    );
  }

  return (
    <GroupedVirtualizedList
      style={{
        // See note on https://github.com/rango-exchange/rango-client/pull/1284
        flexGrow: 1,
        minHeight: 0,
      }}
      endReached={() => {
        if (loadedItems.current < list.length) {
          loadMore();
        }
      }}
      groupCounts={currentGroupCounts}
      groupContent={(index) => {
        return (
          <Group>
            <Time>
              <Typography
                variant="label"
                size="medium"
                className={groupStyles()}>
                {groups[index]}
              </Typography>
            </Time>
          </Group>
        );
      }}
      itemContent={(index, groupIndex) => {
        const swap = swaps[index];
        if (!swap) {
          return null;
        }
        const { requestAmount, result } = swap._storage.data;
        const steps = result.swaps;
        const firstStep = steps[0];
        const lastStep = steps[steps.length - 1];
        if (!firstStep || !lastStep) {
          return null;
        }
        const currentSwap = getCurrentSwap(swap);
        const currentStep = currentSwap && {
          fromBlockchain: currentSwap.from.blockchain,
          toBlockchain: currentSwap.to.blockchain,
        };
        const outputAmount = getOutputAmount(swap);
        return (
          <SwapItemContainer key={swap._queue.id}>
            <SwapListItem
              className="widget-history-group-list-swap-item-btn"
              requestId={swap._queue.id}
              creationTime={String(swap._queue.createdAt)}
              status={getListStatus(swap)}
              onClick={onSwapClick}
              currentStep={currentStep}
              tooltipContainer={getContainer()}
              onlyShowTime={groups[groupIndex] === i18n.t('Today')}
              swapTokenData={{
                from: {
                  token: {
                    image: firstStep.from.logo,
                    displayName: firstStep.from.symbol,
                  },
                  blockchain: {
                    image: firstStep.from.blockchainLogo || '',
                  },
                  amount: numberToString(
                    requestAmount,
                    TOKEN_AMOUNT_MIN_DECIMALS,
                    TOKEN_AMOUNT_MAX_DECIMALS
                  ),
                  realAmount: requestAmount,
                },
                to: {
                  token: {
                    image: lastStep.to.logo,
                    displayName: lastStep.to.symbol,
                  },
                  blockchain: {
                    image: lastStep.to.blockchainLogo || '',
                  },
                  amount: numberToString(
                    outputAmount,
                    TOKEN_AMOUNT_MIN_DECIMALS,
                    TOKEN_AMOUNT_MAX_DECIMALS
                  ),
                  realAmount: outputAmount,
                },
              }}
            />
          </SwapItemContainer>
        );
      }}
    />
  );
}
