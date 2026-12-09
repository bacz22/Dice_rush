import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, type Requester } from '../api';

export function useResource<T>(url: string | null, load: Requester, scope?: string) {
  const [result, setResult] = useState<{ scope?: string; data?: T }>();
  const [failure, setFailure] = useState('');
  const [revision, setRevision] = useState(0);
  const writeVersion = useRef(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const setData = useCallback((data: T | undefined) => {
    writeVersion.current += 1;
    setResult({ scope, data });
  }, [scope]);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const version = writeVersion.current;
    setFailure('');
    load<T>(url, { signal: controller.signal }).then((response) => {
      if (!controller.signal.aborted && version === writeVersion.current) setData(response);
    }, (error: unknown) => {
      if (!controller.signal.aborted && version === writeVersion.current) setFailure(errorMessage(error));
    });
    return () => controller.abort();
  }, [url, load, revision, setData]);

  return { data: result?.scope === scope ? result?.data : undefined, setData, failure, reload };
}
