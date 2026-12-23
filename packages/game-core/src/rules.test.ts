import { describe, expect, it, vi } from 'vitest';
import {
  type CommandErrorCode,
  type CommandResult,
  createFarmState,
  type FarmState,
  farmStateSchema,
  grantXp,
  applyCommand as shippedApplyCommand,
  settleFarm as shippedSettleFarm,
} from './index';
import { type ActionDefinition, createRules, type InstantDefinition, queueSchedule } from './rules';

// Zasady z docs/specs/01-rozgrywka.md („Robotnik”) i 04-ekonomia.md („Energia”, „Poziomy”).
const T0 = 1_800_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const at = (minutes: number): number => T0 + minutes * MINUTE;

/** Czynność testowa: koszt, czas i XP niesie sama komenda. */
type WorkCommand = {
  type: 'work';
  x: number;
  y: number;
  cost: number;
  minutes: number;
  xp: number;
  coins: number;
};

const work = (x: number, changes: Partial<WorkCommand> = {}): WorkCommand => ({
  type: 'work',
  x,
  y: 0,
  cost: 1,
  minutes: 10,
  xp: 0,
  coins: 0,
  ...changes,
});

const cancel = (actionId: number) => ({ type: 'cancelAction', actionId });

const farm = (changes: Partial<FarmState> = {}): FarmState => ({
  ...createFarmState(T0),
  ...changes,
});

const setup = () => {
  const finished: { id: number; finishedAt: number }[] = [];
  const undone: number[] = [];
  const action: ActionDefinition<WorkCommand> = {
    prepare(state, { cost, minutes, coins }) {
      return {
        ok: true,
        state: { ...state, coins: state.coins - coins },
        energyCost: cost,
        durationMs: minutes * MINUTE,
      };
    },
    finish(state, { id, command }, finishedAt) {
      finished.push({ id, finishedAt });
      return grantXp(state, command.xp, finishedAt);
    },
    undo(state, { id, command }) {
      undone.push(id);
      return { ...state, coins: state.coins + command.coins };
    },
  };
  const pay: InstantDefinition = {
    apply(state) {
      return { ok: true, state: { ...state, coins: state.coins + state.xp } };
    },
  };
  const rules = createRules({ actions: { work: action }, instant: { pay } });

  /** Wykonuje komendy w chwili `now`; każdy wynik musi być poprawnym stanem farmy. */
  const run = (
    state: FarmState,
    now: number,
    ...commands: Parameters<typeof rules.applyCommand>[1][]
  ): FarmState =>
    commands.reduce((current, command) => {
      const result = rules.applyCommand(current, command, now);
      if (!result.ok) throw new Error(`Nieoczekiwana odmowa: ${result.error}`);
      expect(farmStateSchema.parse(result.state)).toEqual(result.state);
      return result.state;
    }, state);

  return { ...rules, run, finished, undone };
};

const expectRejection = (result: CommandResult, error: CommandErrorCode): void => {
  expect(result).toEqual({ ok: false, error });
};

const ids = (state: FarmState): number[] => state.queue.actions.map(({ id }) => id);

// Trzy czynności kończące się po 10, 15 i 17,5 minuty; razem 7 energii i 6 XP.
const A = work(1, { cost: 4, minutes: 10, xp: 4 });
const B = work(2, { cost: 1, minutes: 5 });
const C = work(3, { cost: 2, minutes: 2.5, xp: 2 });

describe('kolejka: miejsca', () => {
  it('mieści trzy czynności razem z trwającą, czwartą odrzuca', () => {
    const { run, applyCommand } = setup();
    const state = run(farm(), T0, A, B, C);
    expect(ids(state)).toEqual([1, 2, 3]);
    expectRejection(applyCommand(state, work(4), T0), 'queueFull');
  });

  it('limit pochodzi ze stanu gracza', () => {
    const { run, applyCommand } = setup();
    const five = [1, 2, 3, 4, 5].map((x) => work(x));
    const state = run(farm({ queueLimit: 5 }), T0, ...five);
    expect(ids(state)).toHaveLength(5);
    expectRejection(applyCommand(state, work(6), T0), 'queueFull');
  });

  it('skończona czynność zwalnia miejsce bez wcześniejszego odczytu', () => {
    const { run, applyCommand } = setup();
    const state = run(farm(), T0, A, B, C);
    expectRejection(applyCommand(state, work(4), at(10) - 1), 'queueFull');
    expect(ids(run(state, at(10), work(4)))).toEqual([2, 3, 4]);
  });

  it('anulowana czynność zwalnia miejsce', () => {
    const { run } = setup();
    expect(ids(run(farm(), T0, A, B, C, cancel(2), work(4)))).toEqual([1, 3, 4]);
  });

  it('id anulowanej czynności nie wraca do użycia i nie zużywa id obiektów', () => {
    const { run } = setup();
    const state = run(farm(), T0, A, B, cancel(2), C);
    expect(ids(state)).toEqual([1, 3]);
    expect(state.nextObjectId).toBe(farm().nextObjectId);
  });

  it('wpis pamięta komendę, koszt i czas trwania', () => {
    const { run } = setup();
    expect(run(farm(), T0, A).queue.actions).toEqual([
      { id: 1, energyCost: 4, durationMs: 10 * MINUTE, command: A },
    ]);
  });
});

describe('kolejka: energia', () => {
  it('schodzi przy dodaniu, także za czynności czekające', () => {
    const { run } = setup();
    expect(run(farm(), T0, A).energy.value).toBe(16);
    expect(run(farm(), T0, A, B, C).energy.value).toBe(13);
  });

  it('nie schodzi drugi raz, gdy czynność się zaczyna lub kończy', () => {
    const { run, settleFarm } = setup();
    const state = run(farm(), T0, A, B, C);
    expect(settleFarm(state, at(18)).energy).toEqual({ value: 19, regenFrom: at(18) });
  });

  it('za mało energii to odmowa, dokładnie tyle wystarcza', () => {
    const { run, applyCommand } = setup();
    const state = farm({ energy: { value: 3, regenFrom: T0 } });
    expectRejection(applyCommand(state, A, T0), 'notEnoughEnergy');
    expect(run(state, T0, work(1, { cost: 3 })).energy.value).toBe(0);
  });

  it('czekające czynności zmniejszają energię dostępną dla następnych', () => {
    const { run, applyCommand } = setup();
    const state = run(farm({ energy: { value: 5, regenFrom: T0 } }), T0, A);
    expectRejection(applyCommand(state, C, T0), 'notEnoughEnergy');
  });

  it('można wydać energię odnowioną do chwili dodania', () => {
    const { run, applyCommand } = setup();
    const state = farm({ energy: { value: 3, regenFrom: T0 } });
    expectRejection(applyCommand(state, A, at(3) - 1), 'notEnoughEnergy');
    expect(run(state, at(3), A).energy).toEqual({ value: 0, regenFrom: at(3) });
  });

  it('koszt 0 przechodzi przy zerowej energii', () => {
    const { run } = setup();
    const state = farm({ energy: { value: 0, regenFrom: T0 } });
    expect(ids(run(state, T0, work(1, { cost: 0 })))).toEqual([1]);
  });
});

describe('kolejka: zajęte pole', () => {
  it('odrzuca drugą czynność na polu trwającej i czekającej', () => {
    const { run, applyCommand } = setup();
    const state = run(farm(), T0, A, B);
    expectRejection(applyCommand(state, work(1), T0), 'tileBusy');
    expectRejection(applyCommand(state, work(2), T0), 'tileBusy');
  });

  it('pole to para współrzędnych', () => {
    const { run } = setup();
    const state = run(farm(), T0, work(1, { y: 2 }), work(2, { y: 1 }), work(1, { y: 1 }));
    expect(ids(state)).toEqual([1, 2, 3]);
  });

  it('pole jest wolne od chwili zakończenia', () => {
    const { run, applyCommand } = setup();
    const state = run(farm(), T0, A);
    expectRejection(applyCommand(state, work(1), at(10) - 1), 'tileBusy');
    expect(ids(run(state, at(10), work(1)))).toEqual([2]);
  });

  it('pole jest wolne po anulowaniu', () => {
    const { run } = setup();
    expect(ids(run(farm(), T0, A, B, cancel(2), work(2)))).toEqual([1, 3]);
  });
});

describe('kolejka: rozliczanie czasu', () => {
  it('czynność kończy się dokładnie w swojej chwili, nie wcześniej', () => {
    const { run, settleFarm, finished } = setup();
    const state = run(farm(), T0, A);
    const before = settleFarm(state, at(10) - 1);
    expect(ids(before)).toEqual([1]);
    expect(before.xp).toBe(0);
    expect(finished).toEqual([]);

    const after = settleFarm(state, at(10));
    expect(ids(after)).toEqual([]);
    expect(after.xp).toBe(4);
    expect(finished).toEqual([{ id: 1, finishedAt: at(10) }]);
  });

  it('następna rusza z końcem poprzedniej, nie w chwili odczytu', () => {
    const { run, settleFarm } = setup();
    const state = settleFarm(run(farm(), T0, A, B, C), at(12));
    expect(queueSchedule(state)).toEqual([
      { id: 2, startsAt: at(10), finishesAt: at(15) },
      { id: 3, startsAt: at(15), finishesAt: at(17.5) },
    ]);
  });

  it('dodanie do niepustej kolejki nie przesuwa trwającej', () => {
    const { run } = setup();
    const state = run(run(farm(), T0, A), at(4), B);
    expect(queueSchedule(state)).toEqual([
      { id: 1, startsAt: T0, finishesAt: at(10) },
      { id: 2, startsAt: at(10), finishesAt: at(15) },
    ]);
  });

  it('po przestoju czynność rusza w chwili dodania', () => {
    const { run } = setup();
    const state = run(run(farm(), T0, A), at(60), B);
    expect(queueSchedule(state)).toEqual([{ id: 2, startsAt: at(60), finishesAt: at(65) }]);
  });

  it('po długiej nieobecności wszystko kończy się po kolei we właściwych chwilach', () => {
    const { run, settleFarm, finished } = setup();
    const start = run(farm(), T0, A, B, C);
    const state = settleFarm(start, T0 + 8 * HOUR);
    expect(finished).toEqual([
      { id: 1, finishedAt: at(10) },
      { id: 2, finishedAt: at(15) },
      { id: 3, finishedAt: at(17.5) },
    ]);
    expect(ids(state)).toEqual([]);
    expect(state.xp).toBe(6);
    expect(state.energy.value).toBe(20);
    expect(state.objects).toEqual(start.objects);
  });

  it('wiele odczytów daje to samo co jeden', () => {
    const { run, settleFarm } = setup();
    // 28 XP: awans wypada w środku kolejki.
    const start = run(farm({ xp: 28 }), T0, A, B, C);
    let state = start;
    for (let now = T0; now <= at(30); now += 7_000) state = settleFarm(state, now);
    expect(settleFarm(state, at(30))).toEqual(settleFarm(start, at(30)));
  });

  it('awans w środku kolejki uzupełnia energię w chwili zakończenia czynności', () => {
    const { run, settleFarm } = setup();
    const state = run(
      farm({ xp: 28 }),
      T0,
      work(1, { cost: 4, minutes: 10, xp: 1 }),
      work(2, { cost: 4, minutes: 5, xp: 4 }),
      work(3, { cost: 6, minutes: 10, xp: 6 }),
    );
    expect(settleFarm(state, at(15) - 1).energy).toEqual({ value: 10, regenFrom: at(12) });

    const leveledUp = settleFarm(state, at(16));
    expect(leveledUp.xp).toBe(33);
    expect(ids(leveledUp)).toEqual([3]);
    expect(leveledUp.energy).toEqual({ value: 20, regenFrom: at(15) });

    const later = settleFarm(state, T0 + 8 * HOUR);
    expect(later.xp).toBe(39);
    expect(later.energy).toEqual({ value: 20, regenFrom: at(15) });
  });

  it('energię z awansu można wydać od razu', () => {
    const { run } = setup();
    const state = run(farm({ xp: 29, energy: { value: 4, regenFrom: T0 } }), T0, A);
    expect(run(state, at(11), work(2, { cost: 20 })).energy).toEqual({
      value: 0,
      regenFrom: at(11),
    });
  });

  it('cofnięty zegar niczego nie kończy ani nie zmienia', () => {
    const { run, settleFarm, finished } = setup();
    const state = run(farm(), T0, A, B);
    expect(settleFarm(state, T0 - HOUR)).toEqual(state);
    expect(finished).toEqual([]);
  });
});

describe('cancelAction', () => {
  it('anulowanie trwającej: następna rusza od razu, energia wraca', () => {
    const { run } = setup();
    const state = run(run(farm(), T0, A, B, C), at(4), cancel(1));
    expect(queueSchedule(state)).toEqual([
      { id: 2, startsAt: at(4), finishesAt: at(9) },
      { id: 3, startsAt: at(9), finishesAt: at(11.5) },
    ]);
    // 13 po dodaniu, 1 odnowiona w 3. minucie, 4 zwrócone.
    expect(state.energy).toEqual({ value: 18, regenFrom: at(3) });
  });

  it('anulowanie środkowej: trwająca bez zmian, późniejsza się przesuwa', () => {
    const { run } = setup();
    const state = run(run(farm(), T0, A, B, C), at(4), cancel(2));
    expect(queueSchedule(state)).toEqual([
      { id: 1, startsAt: T0, finishesAt: at(10) },
      { id: 3, startsAt: at(10), finishesAt: at(12.5) },
    ]);
    expect(state.energy).toEqual({ value: 15, regenFrom: at(3) });
  });

  it('anulowanie ostatniej nie rusza wcześniejszych', () => {
    const { run } = setup();
    const state = run(run(farm(), T0, A, B, C), at(4), cancel(3));
    expect(queueSchedule(state)).toEqual([
      { id: 1, startsAt: T0, finishesAt: at(10) },
      { id: 2, startsAt: at(10), finishesAt: at(15) },
    ]);
    expect(state.energy).toEqual({ value: 16, regenFrom: at(3) });
  });

  it('najpierw rozlicza skończone, więc trwającą jest już druga', () => {
    const { run, finished } = setup();
    const state = run(run(farm(), T0, A, B, C), at(12), cancel(2));
    expect(finished).toEqual([{ id: 1, finishedAt: at(10) }]);
    expect(state.xp).toBe(4);
    expect(queueSchedule(state)).toEqual([{ id: 3, startsAt: at(12), finishesAt: at(14.5) }]);
  });

  it('po anulowaniu jedynej czynności nowa rusza w chwili dodania', () => {
    const { run } = setup();
    const state = run(run(run(farm(), T0, A), at(4), cancel(1)), at(6), B);
    expect(queueSchedule(state)).toEqual([{ id: 2, startsAt: at(6), finishesAt: at(11) }]);
  });

  it('nie daje XP, cofa skutki dodania i nie kończy czynności', () => {
    const { run, settleFarm, finished, undone } = setup();
    const queued = run(farm(), T0, work(1, { xp: 5, coins: 15 }), work(2, { xp: 5, coins: 20 }));
    expect(queued.coins).toBe(15);
    const state = settleFarm(run(queued, at(1), cancel(1), cancel(2)), T0 + HOUR);
    expect(state.coins).toBe(50);
    expect(state.xp).toBe(0);
    expect(undone).toEqual([1, 2]);
    expect(finished).toEqual([]);
  });

  it('działa dla czynności bez undo', () => {
    const { applyCommand } = createRules({
      actions: {
        plain: {
          prepare: (state) => ({ ok: true, state, energyCost: 2, durationMs: MINUTE }),
          finish: (state) => state,
        },
      },
      instant: {},
    });
    const queued = applyCommand(farm(), { type: 'plain', x: 1, y: 1 }, T0);
    if (!queued.ok) throw new Error(queued.error);
    const result = applyCommand(queued.state, cancel(1), T0);
    if (!result.ok) throw new Error(result.error);
    expect(result.state.energy.value).toBe(20);
    expect(ids(result.state)).toEqual([]);
  });

  it('zwrot nie przekracza maksimum 20, nadwyżka przepada', () => {
    const { run } = setup();
    const state = run(farm(), T0, work(1, { cost: 6 }));
    expect(state.energy.value).toBe(14);
    // Do 9. minuty odnowiły się 3, więc 17 + 6 daje 20, a nie 23.
    const refunded = run(state, at(9), cancel(1));
    expect(refunded.energy.value).toBe(20);
    expect(run(refunded, at(9), work(2, { cost: 6 })).energy.value).toBe(14);
  });

  it('zwrot po awansie też nie przekracza maksimum', () => {
    const { run } = setup();
    const state = run(farm({ xp: 29 }), T0, A, C);
    expect(run(state, at(11), cancel(2)).energy.value).toBe(20);
  });

  it('nieznana, skończona lub już anulowana czynność to actionNotFound', () => {
    const { run, applyCommand } = setup();
    const state = run(farm(), T0, A, B);
    expectRejection(applyCommand(state, cancel(3), T0), 'actionNotFound');
    expectRejection(applyCommand(state, cancel(1), at(10)), 'actionNotFound');
    expectRejection(applyCommand(run(state, T0, cancel(2)), cancel(2), T0), 'actionNotFound');
  });
});

describe('definicje czynności i komend', () => {
  it('prepare dostaje stan rozliczony do now, bez skutków czekających czynności', () => {
    const prepare = vi.fn<ActionDefinition['prepare']>((state) => ({
      ok: true,
      state,
      energyCost: 1,
      durationMs: 10 * MINUTE,
    }));
    const { applyCommand } = createRules({
      actions: {
        probe: { prepare, finish: (state, _action, now) => grantXp(state, 3, now) },
      },
      instant: {},
    });
    const add = (state: FarmState, x: number, now: number): FarmState => {
      const result = applyCommand(state, { type: 'probe', x, y: 0 }, now);
      if (!result.ok) throw new Error(result.error);
      return result.state;
    };
    add(add(add(farm(), 1, T0), 2, T0), 3, at(12));
    expect(prepare.mock.calls.map(([state, , now]) => [state.xp, now])).toEqual([
      [0, T0],
      [0, T0],
      [3, at(12)],
    ]);
  });

  it('odmowa z prepare wraca bez zmian', () => {
    const { applyCommand } = createRules({
      actions: {
        refused: {
          prepare: () => ({ ok: false, error: 'actionNotFound' }),
          finish: (state) => state,
        },
      },
      instant: {},
    });
    const result = applyCommand(farm(), { type: 'refused', x: 1, y: 1 }, T0);
    expectRejection(result, 'actionNotFound');
  });

  it('komenda natychmiastowa działa przy pełnej kolejce i widzi rozliczony stan', () => {
    const { run } = setup();
    const full = run(farm(), T0, A, B, C);
    expect(run(full, T0, { type: 'pay' }).queue).toEqual(full.queue);
    const state = run(full, at(10), { type: 'pay' });
    expect(state.coins).toBe(54);
    expect(ids(state)).toEqual([2, 3]);
  });

  it('niezarejestrowany typ komendy lub czynności w kolejce to wyjątek', () => {
    const { run, applyCommand } = setup();
    expect(() => applyCommand(farm(), { type: 'unknown', x: 1, y: 1 }, T0)).toThrow();
    const empty = createRules({ actions: {}, instant: {} });
    const state = run(farm(), T0, A);
    expect(() => empty.settleFarm(state, at(10))).toThrow();
  });

  it('nie zmienia argumentów', () => {
    const { run, applyCommand, settleFarm } = setup();
    const state = run(farm({ xp: 28 }), T0, A, B, C);
    const before = JSON.parse(JSON.stringify(state));
    settleFarm(state, T0 + HOUR);
    applyCommand(state, cancel(1), at(4));
    applyCommand(state, work(4), at(12));
    applyCommand(state, work(1), T0);
    expect(state).toEqual(before);
  });
});

describe('queueSchedule', () => {
  it('pusta kolejka nie ma terminów', () => {
    expect(queueSchedule(farm())).toEqual([]);
  });

  it('czynności następują po sobie bez przerw', () => {
    const { run } = setup();
    expect(queueSchedule(run(farm(), at(1), A, B, C))).toEqual([
      { id: 1, startsAt: at(1), finishesAt: at(11) },
      { id: 2, startsAt: at(11), finishesAt: at(16) },
      { id: 3, startsAt: at(16), finishesAt: at(18.5) },
    ]);
  });
});

describe('zasady eksportowane z pakietu', () => {
  it('settleFarm odnawia energię', () => {
    const state = farm({ energy: { value: 0, regenFrom: T0 } });
    expect(shippedSettleFarm(state, at(3)).energy).toEqual({ value: 1, regenFrom: at(3) });
  });

  it('applyCommand obsługuje cancelAction', () => {
    const result = shippedApplyCommand(farm(), { type: 'cancelAction', actionId: 1 }, T0);
    expectRejection(result, 'actionNotFound');
  });
});
