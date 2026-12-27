import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const lockUrl = new URL('../apps/web/e2e/lock.ts', import.meta.url).href;
const repoRoot = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const DEADLINE_MS = 10_000;

// Proces sterowany przez stdin. Koniec stdin kończy proces, więc nie przeżyje testów.
// Zegar hrtime jest wspólny dla procesów, więc pozwala porównać kolejność zdarzeń.
const childCode = `
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const say = (event) => process.stdout.write(event + ' ' + process.hrtime.bigint() + '\\n');
let release;
const commands = {
  ping: () => say('pong'),
  release: async () => {
    say('releasing');
    await release();
    say('released');
  },
  acquire: async () => {
    release = await acquireE2eLock(options);
    say('acquired');
  },
  throw: () => setImmediate(() => { throw new Error('tests failed'); }),
  exit: (code) => process.exit(Number(code)),
  spawn: () => {
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore' });
    child.once('spawn', () => process.stdout.write('spawned ' + child.pid + '\\n'));
  },
};
const { url, options } = JSON.parse(process.argv[1]);
const { acquireE2eLock } = await import(url);
createInterface({ input: process.stdin })
  .on('line', (line) => {
    const [command, arg] = line.split(' ');
    commands[command](arg);
  })
  .on('close', () => process.exit(0));
await commands.acquire();
`;

const uniqueName = () => `osada-e2e-test-${randomUUID()}`;
const waitingFor = (worktree) =>
  `[e2e] Waiting: another e2e run holds the lock (${worktree})\n`;

function start(t, options, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  if (!('CI' in extraEnv)) delete env.CI;
  const child = spawn(
    process.execPath,
    [
      '--disable-warning=ExperimentalWarning',
      '--input-type=module',
      '-e',
      childCode,
      JSON.stringify({ url: lockUrl, options }),
    ],
    { env, stdio: 'pipe' },
  );
  const closed = once(child, 'close');
  const run = { stdout: '', stderr: '' };
  let ended = false;
  let changed = Promise.withResolvers();
  const notify = () => {
    changed.resolve();
    changed = Promise.withResolvers();
  };
  for (const stream of ['stdout', 'stderr']) {
    child[stream].setEncoding('utf8').on('data', (text) => {
      run[stream] += text;
      notify();
    });
  }
  child.stdin.on('error', () => {});
  child.once('close', () => {
    ended = true;
    notify();
  });
  t.after(async () => {
    child.kill('SIGKILL');
    await closed;
  });

  run.send = (command) => child.stdin.write(`${command}\n`);
  run.kill = (signal) => child.kill(signal);
  run.closed = async () => {
    const [code, signal] = await closed;
    return { code, signal };
  };
  run.until = async (what, check) => {
    const timer = AbortSignal.timeout(DEADLINE_MS);
    const expired = new Promise((resolve) => timer.addEventListener('abort', resolve));
    for (;;) {
      const result = check();
      if (result) return result;
      if (ended || timer.aborted) {
        assert.fail(`no "${what}"\nstdout: ${run.stdout}\nstderr: ${run.stderr}`);
      }
      await Promise.race([changed.promise, expired]);
    }
  };
  // Zwraca wartość przy n-tym wystąpieniu zdarzenia: czas albo pid.
  run.event = (name, n = 1) =>
    run.until(name, () => {
      const values = [...run.stdout.matchAll(new RegExp(`^${name} (\\d+)\\n`, 'gm'))];
      return values[n - 1] && BigInt(values[n - 1][1]);
    });
  run.waits = (worktree) =>
    run.until(waitingFor(worktree), () => {
      if (run.stderr.includes(waitingFor(worktree))) return true;
      assert.doesNotMatch(run.stdout, /^acquired /m, 'run started instead of waiting');
      return false;
    });
  // Po odpowiedzi na ping błędna blokada zdążyłaby już przepuścić proces.
  run.assertStillWaiting = async () => {
    const pongs = run.stdout.match(/^pong /gm)?.length ?? 0;
    run.send('ping');
    await run.event('pong', pongs + 1);
    assert.doesNotMatch(run.stdout, /^acquired /m);
  };
  return run;
}

async function startHolderAndWaiter(t) {
  const name = uniqueName();
  const holder = start(t, { name, worktree: '/worktrees/first' });
  await holder.event('acquired');
  const waiter = start(t, { name, worktree: '/worktrees/second' });
  await waiter.waits('/worktrees/first');
  await waiter.assertStillWaiting();
  return { holder, waiter };
}

const options = { skip: process.platform !== 'linux', timeout: 60_000 };

// Każdy test ma własną nazwę blokady, więc mogą działać równolegle.
describe('e2e lock', { concurrency: 4 }, () => {
  test('second run waits, names the holding worktree and starts after release', options, async (t) => {
    const { holder, waiter } = await startHolderAndWaiter(t);
    holder.send('release');
    const releasing = await holder.event('releasing');
    assert.ok((await waiter.event('acquired')) > releasing);
    assert.equal(waiter.stderr, waitingFor('/worktrees/first'));
    await holder.event('released');
    assert.equal(holder.stderr, '');
  });

  test('names the repository root by default', options, async (t) => {
    const name = uniqueName();
    const holder = start(t, { name });
    await holder.event('acquired');
    const waiter = start(t, { name });
    await waiter.waits(repoRoot);
  });

  for (const [how, end, expected] of [
    ['exit code 1', (run) => run.send('exit 1'), { code: 1, signal: null }],
    ['an uncaught error', (run) => run.send('throw'), { code: 1, signal: null }],
    ['SIGINT', (run) => run.kill('SIGINT'), { code: null, signal: 'SIGINT' }],
    ['SIGTERM', (run) => run.kill('SIGTERM'), { code: null, signal: 'SIGTERM' }],
    ['SIGKILL', (run) => run.kill('SIGKILL'), { code: null, signal: 'SIGKILL' }],
  ]) {
    test(`lock is freed after ${how}`, options, async (t) => {
      const { holder, waiter } = await startHolderAndWaiter(t);
      end(holder);
      assert.deepEqual(await holder.closed(), expected);
      await waiter.event('acquired');
    });
  }

  test('lock is freed after SIGKILL while a child of the holder is alive', options, async (t) => {
    const { holder, waiter } = await startHolderAndWaiter(t);
    holder.send('spawn');
    const pid = Number(await holder.event('spawned'));
    t.after(() => {
      try {
        process.kill(pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    });
    holder.kill('SIGKILL');
    await waiter.event('acquired');
    assert.ok(process.kill(pid, 0));
  });

  test('uncontended run prints nothing and keeps its exit code', options, async (t) => {
    for (const code of [0, 3]) {
      const run = start(t, { name: uniqueName(), worktree: '/worktrees/first' });
      await run.event('acquired');
      run.send(`exit ${code}`);
      assert.deepEqual(await run.closed(), { code, signal: null });
      assert.match(run.stdout, /^acquired \d+\n$/);
      assert.equal(run.stderr, '');
    }
  });

  test('with CI set a run neither waits nor takes the lock', options, async (t) => {
    const name = uniqueName();
    const inCi = start(t, { name, worktree: '/worktrees/ci' }, { CI: '1' });
    await inCi.event('acquired');
    const holder = start(t, { name, worktree: '/worktrees/first' });
    await holder.event('acquired');
    assert.equal(holder.stderr, '');

    const nextInCi = start(t, { name, worktree: '/worktrees/ci' }, { CI: '1' });
    await nextInCi.event('acquired');
    assert.equal(nextInCi.stderr, '');
    nextInCi.send('release');
    await nextInCi.event('released');

    const waiter = start(t, { name, worktree: '/worktrees/second' });
    await waiter.waits('/worktrees/first');
    await waiter.assertStillWaiting();
  });

  test('two waiting runs get the lock one at a time', options, async (t) => {
    const name = uniqueName();
    const holder = start(t, { name, worktree: '/worktrees/first' });
    await holder.event('acquired');
    const waiters = ['/worktrees/second', '/worktrees/third'].map((worktree) => ({
      worktree,
      run: start(t, { name, worktree }),
    }));
    for (const { run } of waiters) {
      await run.waits('/worktrees/first');
      await run.assertStillWaiting();
    }

    holder.send('release');
    const [winner, loser] = await Promise.race(
      [waiters, waiters.toReversed()].map(async (order) => {
        await order[0].run.event('acquired');
        return order;
      }),
    );
    await loser.run.waits(winner.worktree);
    await loser.run.assertStillWaiting();
    winner.run.send('release');
    const releasing = await winner.run.event('releasing');
    assert.ok((await loser.run.event('acquired')) > releasing);
  });

  test('one process can take the lock again after release', options, async (t) => {
    const run = start(t, { name: uniqueName(), worktree: '/worktrees/first' });
    await run.event('acquired');
    run.send('release');
    await run.event('released');
    run.send('acquire');
    await run.event('acquired', 2);
    assert.equal(run.stderr, '');
  });
});
