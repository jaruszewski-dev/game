import { useFarm } from '../farm-store';
import { HUD_COLUMN } from './hud-area';
import { InventoryPanel } from './inventory-panel';
import { QueuePanel } from './queue-panel';
import { StatusBar } from './status-bar';

/** Stałe panele nad mapą. Leżą obok sceny, więc ich kliknięcia i kółko myszy do niej nie trafiają. */
export function Hud() {
  const hasFarm = useFarm(({ farm }) => farm !== null);
  if (!hasFarm) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10">
      <StatusBar />
      <div className="absolute grid gap-5" style={HUD_COLUMN}>
        <QueuePanel />
        <InventoryPanel />
      </div>
    </div>
  );
}
