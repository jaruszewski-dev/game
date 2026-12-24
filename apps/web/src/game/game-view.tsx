'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { Button } from '../components/ui/button';
import { ErrorMessage } from '../components/ui/error-message';
import { LoadingMessage } from '../components/ui/loading-message';
import { WinterBackdrop } from '../components/ui/winter-backdrop';
import type { Appearance } from './character/appearance';
import { createFarmStore, FarmStoreContext } from './farm-store';
import { SceneFrame } from './scene/scene-frame';

const loadScene = () => import('./scene/game-scene');
const GameScene = dynamic(loadScene, { ssr: false });

const TICK_MS = 1000;

type GameViewProps = {
  appearance: Appearance;
  /** Udostępnia scenę testom e2e jako `window.__farmTest`. */
  testHook: boolean;
};

export function GameView({ appearance, testHook }: GameViewProps) {
  const t = useTranslations('game');
  const [store] = useState(createFarmStore);
  const status = useStore(store, (state) => state.status);
  const [attempt, setAttempt] = useState(0);
  const [drawn, setDrawn] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: nowa próba wczytuje farmę od nowa
  useEffect(() => {
    const left = new AbortController();
    void store.getState().load(left.signal);
    return () => left.abort();
  }, [store, attempt]);

  useEffect(() => {
    // Scena pobiera się równolegle z farmą; błąd pobierania zgłosi `GameScene`.
    loadScene().catch(() => {});
    const timer = setInterval(() => store.getState().tick(), TICK_MS);
    return () => clearInterval(timer);
  }, [store]);

  return (
    <FarmStoreContext value={store}>
      <SceneFrame>
        {status === 'ready' && (
          // Ukryta, a nie odmontowana: scena rysuje się pod ekranem wczytywania.
          <div className={drawn ? 'h-full' : 'invisible h-full'}>
            <GameScene
              label={t('sceneLabel')}
              appearance={appearance}
              testHook={testHook}
              onDrawnChange={setDrawn}
            />
          </div>
        )}
      </SceneFrame>
      {!drawn && (
        <div className="fixed inset-0 isolate flex items-center justify-center">
          <WinterBackdrop />
          {status === 'error' ? (
            <div className="max-w-2xl">
              <ErrorMessage
                title={t('loadErrorTitle')}
                action={
                  <Button variant="accent" size="sm" onClick={() => setAttempt(attempt + 1)}>
                    {t('retry')}
                  </Button>
                }
              >
                {t('loadError')}
              </ErrorMessage>
            </div>
          ) : (
            <LoadingMessage>{t('loading')}</LoadingMessage>
          )}
        </div>
      )}
    </FarmStoreContext>
  );
}
