'use client';

import { Component, type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { useMediaQuery } from '../hooks/use-media-query';

type SceneProps = { onReady: () => void; onStopped: () => void };

/** Ten sam próg co w `MinWidthGate`: w węższym oknie formularza nie ma, więc i sceny. */
const LIVE_QUERY = '(min-width: 1280px) and (prefers-reduced-motion: no-preference)';

/** Chrome nie zawsze zgłasza rysowanie na procesorze jako „major performance caveat”. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * Sprawdzane przed pobraniem three.js; kontekst próbny od razu oddajemy. Bez karty graficznej
 * scenę liczyłby procesor i formularz by się zacinał, więc wtedy też zostaje obraz.
 */
function hasFastWebGL(): boolean {
  const gl = document
    .createElement('canvas')
    .getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !SOFTWARE_RENDERER.test(renderer);
}

/** Woła, gdy przeglądarka nie ma nic pilniejszego. Safari nie zna `requestIdleCallback`. */
function whenIdle(callback: () => void): () => void {
  if (!window.requestIdleCallback) {
    const timer = setTimeout(callback, 200);
    return () => clearTimeout(timer);
  }
  const handle = window.requestIdleCallback(callback, { timeout: 2000 });
  return () => window.cancelIdleCallback(handle);
}

/**
 * Tło ekranów wejścia do gry. Od razu widać nieruchomy obraz (`children`), a scena 3D dochodzi
 * w tle i łagodnie go zastępuje. Przy ograniczonych animacjach scena się nie pobiera, a gdy się
 * nie wczyta albo przestanie działać, zostaje sam obraz i jego śnieg też się zatrzymuje.
 */
export function SettlementBackdrop({ children }: { children: ReactNode }) {
  const wanted = useMediaQuery(LIVE_QUERY);
  const [Scene, setScene] = useState<ComponentType<SceneProps>>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!wanted) return;
    let left = false;
    const cancel = whenIdle(() => {
      if (!hasFastWebGL()) {
        setFailed(true);
        return;
      }
      import('../game/settlement/settlement-scene').then(
        (module) => {
          if (!left) setScene(() => module.default);
        },
        () => setFailed(true),
      );
    });
    return () => {
      left = true;
      cancel();
      setScene(undefined);
      setReady(false);
    };
  }, [wanted]);

  const fail = () => {
    setFailed(true);
    setReady(false);
  };
  const live = Scene !== undefined && !failed;

  return (
    <div
      className="ui-live-backdrop"
      data-testid="settlement-backdrop"
      data-live={(live && ready) || undefined}
      data-failed={failed || undefined}
    >
      <div className="ui-live-backdrop-still">{children}</div>
      {live && (
        <SceneBoundary onError={fail}>
          <div className="ui-live-backdrop-scene">
            <Scene onReady={() => setReady(true)} onStopped={fail} />
          </div>
        </SceneBoundary>
      )}
    </div>
  );
}

/** Błąd sceny nie może zabrać ze sobą formularza. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    this.props.onError();
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
