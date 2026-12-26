import { useEffect, useState } from 'react';

const DEFAULT_INTERVAL_MS = 60_000;

// Current time, refreshed every `intervalMs` while enabled.
export function useNow(enabled: boolean, intervalMs = DEFAULT_INTERVAL_MS) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) {
      return;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs]);

  return now;
}
