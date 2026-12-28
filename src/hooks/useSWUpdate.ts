import { useCallback, useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export function useSWUpdate() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateFn, setUpdateFn] = useState<((reloadPage?: boolean) => Promise<void>) | null>(
    null
  );

  useEffect(() => {
    try {
      const updateServiceWorker = registerSW({
        immediate: false,
        onNeedRefresh() {
          setNeedRefresh(true);
        },
        onRegisterError() {
          // Non-fatal in sandboxed iframes without SW support
        },
      });
      setUpdateFn(() => updateServiceWorker);
    } catch {
      // Ignore if service worker API is unavailable
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    if (updateFn) {
      await updateFn(true);
    } else {
      window.location.reload();
    }
  }, [updateFn]);

  const dismiss = useCallback(() => {
    setNeedRefresh(false);
  }, []);

  return { needRefresh, applyUpdate, dismiss };
}
