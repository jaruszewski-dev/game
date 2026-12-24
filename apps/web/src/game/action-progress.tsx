import { type FarmState, objectAt } from '@osada/game-core';
import type { TilePosition } from '@osada/game-data';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { ProgressBar } from '../components/ui/progress-bar';
import { actionNameKey } from './action-name';
import { formatDuration } from './duration';
import { useFarm } from './farm-store';
import { HUD_FREE_FROM } from './hud/hud-area';
import { type Place, type ScreenAnchors, useScreenAnchor } from './screen-anchors';
import { actionProgress } from './worker';

/** Pasek nad polem, na którym trwa czynność. */
export function ActionProgress({ anchors }: { anchors: ScreenAnchors }) {
  const farm = useFarm((state) => state.farm);
  const now = useFarm((state) => state.now);
  const action = farm?.queue.actions[0];
  const progress = farm && actionProgress(farm, now);
  if (!farm || !action || !progress) return null;

  const { type, x, y } = action.command;
  return (
    // Klucz: następna czynność zaczyna pusty pasek, zamiast cofać poprzedni.
    <FloatingBar
      key={`${action.id}/${type}/${x}/${y}`}
      anchors={anchors}
      tile={{ x, y }}
      height={barHeight(farm, { x, y })}
      nameKey={actionNameKey(action.command)}
      {...progress}
    />
  );
}

/** Nad postacią, a przy wysokim drzewie nad jego czubkiem. */
function barHeight(farm: FarmState, tile: TilePosition): number {
  const object = objectAt(farm, tile);
  return object?.type === 'obstacle' && object.obstacleId === 'largeTree' ? 3.1 : 1.75;
}

type FloatingBarProps = {
  anchors: ScreenAnchors;
  tile: TilePosition;
  height: number;
  nameKey: string;
  elapsedMs: number;
  durationMs: number;
  remainingMs: number;
};

/** Odstęp od paneli HUD, razem z cieniem. */
const PANEL_GAP = 8;

const placeBar: Place = (element, point) => {
  // Pod kolumną paneli nie widać pola, a ten sam czas pokazuje kolejka.
  const visible =
    point !== null &&
    point.x >= HUD_FREE_FROM.x &&
    point.x <= innerWidth &&
    point.y >= 0 &&
    point.y <= innerHeight;
  element.style.visibility = visible ? 'visible' : 'hidden';
  if (visible) {
    // Pasek odsuwa się od paneli, zamiast pod nie wchodzić.
    const x = Math.max(point.x - element.offsetWidth / 2, HUD_FREE_FROM.x + PANEL_GAP);
    const y = Math.max(point.y - element.offsetHeight, HUD_FREE_FROM.y + PANEL_GAP);
    element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
};

function FloatingBar({
  anchors,
  tile,
  height,
  nameKey,
  elapsedMs,
  durationMs,
  remainingMs,
}: FloatingBarProps) {
  const t = useTranslations();
  const box = useRef<HTMLDivElement>(null);
  useScreenAnchor(box, anchors, tile, height, placeBar);

  return (
    <div ref={box} className="pointer-events-none fixed top-0 left-0 z-5 w-max min-w-48">
      <ProgressBar
        floating
        label={t(nameKey)}
        value={elapsedMs}
        max={durationMs}
        valueText={formatDuration(remainingMs)}
      />
    </div>
  );
}
