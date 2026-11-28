import { useEffect } from 'react';

/**
 * Schedules an async loader cleanly on mount or when the callback changes,
 * avoiding synchronous setState calls directly inside useEffect.
 */
export function useAsyncLoad(loader: () => Promise<void> | void): void {
  useEffect(() => {
    const timer = setTimeout(() => {
      void loader();
    }, 0);
    return () => clearTimeout(timer);
  }, [loader]);
}
