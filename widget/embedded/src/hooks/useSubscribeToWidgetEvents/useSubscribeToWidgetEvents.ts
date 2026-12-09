import type { RouteEventData, StepEventData } from '../..';

import {
  RouteEventType,
  WidgetEvents,
} from '@rango-dev/queue-manager-rango-preset';
import { useEffect } from 'react';

import { eventEmitter } from '../../services/eventEmitter';
import { useNotificationStore } from '../../store/notification';

export function useSubscribeToWidgetEvents() {
  const setNotification = useNotificationStore.use.setNotification();

  useEffect(() => {
    const handleStepEvent = (widgetEvent: StepEventData) => {
      const { event, route } = widgetEvent;
      setNotification(event, route);
    };
    eventEmitter.on(WidgetEvents.StepEvent, handleStepEvent);
    return () => eventEmitter.off(WidgetEvents.StepEvent, handleStepEvent);
  }, [eventEmitter]);

  useEffect(() => {
    const handleRouteEvent = (widgetEvent: RouteEventData) => {
      const { event, route } = widgetEvent;

      if (
        event.type === RouteEventType.FAILED ||
        event.type === RouteEventType.SUCCEEDED
      ) {
        setNotification(event, route);
      }
    };
    eventEmitter.on(WidgetEvents.RouteEvent, handleRouteEvent);

    return () => eventEmitter.off(WidgetEvents.RouteEvent, handleRouteEvent);
  }, [eventEmitter]);
}
