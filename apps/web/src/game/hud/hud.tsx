import { useFarm } from '../farm-store';
import { HUD_COLUMN } from './hud-area';
import { InventoryPanel } from './inventory-panel';
import { MarketWindow } from './market-window';
import { QueuePanel } from './queue-panel';
import { ShopWindow } from './shop-window';
import { StatusBar } from './status-bar';
import { WindowButtons } from './window-buttons';

/** Stałe panele nad mapą. Leżą obok sceny, więc ich kliknięcia i kółko myszy do niej nie trafiają. */
export function Hud() {
  const hasFarm = useFarm(({ farm }) => farm !== null);
  const openWindow = useFarm((state) => state.openWindow);
  if (!hasFarm) return null;

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-10">
        <StatusBar />
        <div className="absolute grid gap-5" style={HUD_COLUMN}>
          <QueuePanel />
          <InventoryPanel />
          <WindowButtons />
        </div>
      </div>
      {openWindow === 'shop' && <ShopWindow />}
      {openWindow === 'market' && <MarketWindow />}
    </>
  );
}
