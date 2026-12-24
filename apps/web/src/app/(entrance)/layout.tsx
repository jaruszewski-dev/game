import type { ReactNode } from 'react';
import { SettlementBackdrop } from '../../components/settlement-backdrop';
import { WinterBackdrop } from '../../components/ui/winter-backdrop';

/** Ekran tytułowy, logowanie i rejestracja: tło żyje dalej, gdy gracz przechodzi między nimi. */
export default function EntranceLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate">
      <SettlementBackdrop>
        <WinterBackdrop />
      </SettlementBackdrop>
      {children}
    </div>
  );
}
