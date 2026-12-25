'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { AuthErrorKey } from '../auth/errors';
import { LogoutButton } from '../components/logout-button';
import { Button } from '../components/ui/button';
import { ErrorMessage } from '../components/ui/error-message';
import { LoadingMessage } from '../components/ui/loading-message';
import { WinterBackdrop } from '../components/ui/winter-backdrop';
import { ActionProgress } from './action-progress';
import type { Appearance } from './character/appearance';
import { createFarmStore, FarmStoreContext } from './farm-store';
import { Hud } from './hud/hud';
import { NoticeStack } from './notice-stack';
import { SceneFrame } from './scene/scene-frame';
import { createScreenAnchors } from './screen-anchors';
import { createGameAudio } from './sound/game-audio';
import { SoundControls } from './sound/sound-controls';
import { TileMenuWindow } from './tile-menu-window';

const loadScene = () => import('./scene/game-scene');
const GameScene = dynamic(loadScene, { ssr: false });

type GameViewProps = {
  appearance: Appearance;
  /** Udostępnia scenę testom e2e jako `window.__farmTest`. */
  testHook: boolean;
};

export function GameView({ appearance, testHook }: GameViewProps) {
  const t = useTranslations('game');
  const [store] = useState(createFarmStore);
  const [anchors] = useState(createScreenAnchors);
  const [audio] = useState(createGameAudio);
  const status = useStore(store, (state) => state.status);
  const farmId = useStore(store, (state) => state.farmId);
  const shownFarmId = useRef(farmId);
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const [logoutError, setLogoutError] = useState<AuthErrorKey | null>(null);
  const logoutButton = useRef<HTMLButtonElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: nowa próba wczytuje farmę od nowa
  useEffect(() => {
    const left = new AbortController();
    void store.getState().load(left.signal);
    return () => left.abort();
  }, [store, attempt]);

  useEffect(() => {
    // Scena pobiera się równolegle z farmą; błąd pobierania zgłosi `GameScene`.
    loadScene().catch(() => {});
    return store.getState().start();
  }, [store]);

  // Inne konto: serwer podaje jego postać i język albo prowadzi do kreatora. Magazyn zostaje,
  // więc gracz widzi, dlaczego farma się zmieniła.
  useEffect(() => {
    if (shownFarmId.current !== null && shownFarmId.current !== farmId) router.refresh();
    shownFarmId.current = farmId;
  }, [farmId, router]);

  return (
    <FarmStoreContext value={store}>
      <SceneFrame>
        {status === 'ready' && (
          // Ukryta, a nie odmontowana: scena rysuje się pod ekranem wczytywania.
          <div className={drawn ? 'h-full' : 'invisible h-full'}>
            <GameScene
              label={t('sceneLabel')}
              appearance={appearance}
              anchors={anchors}
              testHook={testHook}
              onWorkBeat={audio.play}
              onDrawnChange={setDrawn}
            />
          </div>
        )}
      </SceneFrame>
      {drawn && (
        <>
          <Hud />
          <div className="fixed top-16 right-4 z-10">
            <SoundControls audio={audio} />
          </div>
          <ActionProgress anchors={anchors} />
          <TileMenuWindow anchors={anchors} />
        </>
      )}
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
      <NoticeStack
        gameVisible={drawn}
        logoutError={logoutError}
        onLogoutErrorDismiss={() => setLogoutError(null)}
        logoutButton={logoutButton}
      />
      <div className="absolute top-3 left-4 z-10">
        <LogoutButton ref={logoutButton} onError={setLogoutError} />
      </div>
    </FarmStoreContext>
  );
}
