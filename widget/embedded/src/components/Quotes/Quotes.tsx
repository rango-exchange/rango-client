import type { PropTypes } from './Quotes.types';

import { i18n } from '@lingui/core';
import { Divider, FullExpandedQuote, Typography } from '@rango-dev/ui';
import React from 'react';

import { QuoteInfo } from '../../containers/QuoteInfo';
import { useAppStore } from '../../store/AppStore';
import { useQuoteStore } from '../../store/quote';
import { getContainer } from '../../utils/common';
import { isRequestFailedError } from '../../utils/sdkErrorsAndWarnings';
import { NoResult } from '../NoResult';
import { QuoteSkeleton } from '../QuoteSkeleton';

import { getSortedQuotes } from './Quotes.helpers';
import { ErrorsContainer, StrategyContent } from './Quotes.styles';
import { SelectStrategy } from './SelectStrategy';

const ITEM_SKELETON_COUNT = 3;
export function Quotes(props: PropTypes) {
  const {
    loading,
    onClickOnQuote,
    fetch,
    showModalFee,
    hasSort = true,
    fullExpandedMode = false,
    container: propContainer,
  } = props;
  const { updateQuotePartialState, sortStrategy, error } = useQuoteStore()();
  const selectedQuote = useQuoteStore().use.selectedQuote();
  const quotes = useQuoteStore().use.quotes();
  const container = propContainer || getContainer();
  const {
    config: { __UNSTABLE_OR_INTERNAL__ },
  } = useAppStore();
  const showNoResultMessage =
    !!error && (error.type === 'NO_RESULT' || isRequestFailedError(error));

  const sortedQuotes = getSortedQuotes(quotes, sortStrategy);

  return (
    <>
      {hasSort && (
        <>
          <StrategyContent>
            <Typography size="xmedium" variant="title">
              {i18n.t('Sort by')}
            </Typography>
            <SelectStrategy container={container} />
          </StrategyContent>
          <Divider size="10" />
        </>
      )}

      {loading &&
        Array.from({ length: ITEM_SKELETON_COUNT }, (_, index) => (
          <React.Fragment key={index}>
            {fullExpandedMode ? (
              <FullExpandedQuote
                campaignTag={__UNSTABLE_OR_INTERNAL__?.campaignTag}
                loading
              />
            ) : (
              <QuoteSkeleton
                tagHidden={false}
                type="list-item"
                expanded={false}
              />
            )}
            {index !== ITEM_SKELETON_COUNT - 1 && <Divider size={16} />}
          </React.Fragment>
        ))}

      {!loading && (
        <>
          {sortedQuotes.length
            ? sortedQuotes.map((sortedQuote, index) => {
                const {
                  quote,
                  error: quoteError,
                  warning: quoteWarning,
                } = sortedQuote;
                const lastIndex = sortedQuotes.length - 1 === index;

                return (
                  <React.Fragment key={quote.requestId}>
                    <QuoteInfo
                      id="widget-quotes-quote-info-container"
                      showModalFee={showModalFee}
                      container={container}
                      selected={selectedQuote?.requestId === quote.requestId}
                      tagHidden={false}
                      quote={quote}
                      loading={loading}
                      error={quoteError}
                      warning={quoteWarning}
                      fullExpandedMode={fullExpandedMode}
                      onClick={() => {
                        updateQuotePartialState('error', quoteError);
                        onClickOnQuote(quote);
                      }}
                      type="list-item"
                    />
                    {!lastIndex && <Divider size={16} />}
                  </React.Fragment>
                );
              })
            : showNoResultMessage && (
                <ErrorsContainer>
                  <NoResult
                    size={fullExpandedMode ? 'large' : 'small'}
                    error={error}
                    fetch={fetch}
                  />
                </ErrorsContainer>
              )}
        </>
      )}
    </>
  );
}
