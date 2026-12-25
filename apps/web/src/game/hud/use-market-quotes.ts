import { useEffect, useRef, useState } from 'react';
import { retryDelay, useFarmStore, validMarket } from '../farm-store';

/**
 * Pilnuje ważnych cen, dopóki rynek jest otwarty: pobiera je od razu, przy każdej zmianie
 * i po powrocie do karty, a po błędzie próbuje dalej.
 */
export function useMarketQuotes() {
  const store = useFarmStore();
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const refreshNow = useRef(() => {});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let loading = false;
    let closed = false;

    const refresh = async () => {
      if (loading) return;
      clearTimeout(timer);
      loading = true;
      const valid = await store.getState().loadMarket();
      loading = false;
      if (closed) return;
      setRetrying(false);
      setFailed(!valid);
      if (valid) {
        failures = 0;
        refreshAtChange();
      } else {
        timer = setTimeout(refresh, retryDelay(failures));
        failures += 1;
      }
    };

    /** Sprzedaż mogła w międzyczasie przynieść nowe ceny; wtedy czeka na kolejną zmianę. */
    const refreshAtChange = () => {
      store.getState().tick();
      const { market, now } = store.getState();
      if (!market || !validMarket({ market, now })) return void refresh();
      timer = setTimeout(refreshAtChange, market.nextChangeAt - now);
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      // Od razu, żeby nie pokazać ceny sprzed uśpienia karty.
      store.getState().tick();
      void refresh();
    };

    refreshNow.current = refresh;
    void refresh();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [store]);

  return {
    failed,
    /** Trwa próba, o którą poprosił gracz. */
    retrying,
    retry: () => {
      setRetrying(true);
      refreshNow.current();
    },
  };
}
