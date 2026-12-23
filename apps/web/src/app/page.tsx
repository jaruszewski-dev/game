import { startTileCount } from '@osada/db';

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2">
      <h1 className="text-4xl font-bold">Osada</h1>
      <p>{startTileCount()}</p>
    </main>
  );
}
