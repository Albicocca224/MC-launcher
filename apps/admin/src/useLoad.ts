import { useCallback, useEffect, useState } from 'react';

/** Loads data once on mount and gives a `reload()` to call after changes. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(() => {
    load()
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((e: Error) => setError(e.message));
  }, [load]);

  useEffect(reload, [reload]);
  return { data, error, reload };
}
