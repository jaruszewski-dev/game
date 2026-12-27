import { connect, createServer, type Socket } from 'node:net';
import { resolve } from 'node:path';

type Release = () => Promise<void>;

/**
 * Jeden przebieg e2e naraz na komputerze. Blokadą jest abstrakcyjne gniazdo Linuksa: nie ma
 * pliku, a nazwę zwalnia jądro razem z procesem, także po SIGKILL. W CI nic nie blokuje.
 */
export async function acquireE2eLock({
  name = 'osada-e2e',
  worktree = resolve(import.meta.dirname, '../../..'),
}: {
  name?: string;
  worktree?: string;
} = {}): Promise<Release> {
  if (process.env.CI || process.platform !== 'linux') return async () => {};
  const path = `\0${name}`;
  for (;;) {
    const release = await tryListen(path, worktree);
    if (release) return release;
    await waitForHolder(path);
  }
}

/** Zwraca `undefined`, gdy blokadę trzyma ktoś inny. */
function tryListen(path: string, worktree: string): Promise<Release | undefined> {
  return new Promise((resolve, reject) => {
    const waiting = new Set<Socket>();
    const server = createServer((socket) => {
      waiting.add(socket);
      socket.on('error', () => {}); // Czekający mógł już zniknąć.
      socket.on('close', () => waiting.delete(socket));
      socket.unref();
      socket.write(`${worktree}\n`);
    });
    server.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolve(undefined);
      else reject(error);
    });
    server.listen({ path }, () => {
      server.unref();
      resolve(
        () =>
          new Promise((released) => {
            server.close(() => released());
            for (const socket of waiting) socket.destroy();
          }),
      );
    });
  });
}

/** Połączenie trwa tak długo, jak blokada, więc jego koniec oznacza, że można próbować znowu. */
function waitForHolder(path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let holder = '';
    const socket = connect({ path });
    socket.setEncoding('utf8');
    socket.on('data', (text: string) => {
      holder += text;
      if (holder.endsWith('\n')) {
        console.error(`[e2e] Waiting: another e2e run holds the lock (${holder.trimEnd()})`);
      }
    });
    socket.on('error', (error: NodeJS.ErrnoException) => {
      // Trzymający skończył w trakcie łączenia. Inny błąd wróciłby w każdej próbie.
      if (error.code !== 'ECONNREFUSED' && error.code !== 'ECONNRESET') reject(error);
    });
    socket.on('close', () => resolve());
  });
}
