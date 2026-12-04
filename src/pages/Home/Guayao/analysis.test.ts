import { expect, it } from "vitest";
import { analyzeTx } from "./analysis";
import type { TxDailyBar } from "./txDaily";

function bars(...closes: number[]): TxDailyBar[] {
  return closes.map((c, i) => ({
    t: 20261102 + i,
    contract: "202611",
    o: c + 1,
    h: c + 10,
    l: c - 10,
    c,
    adjustment: 0,
  }));
}

const falling = bars(...Array.from({ length: 14 }, (_, i) => 1000 - i * 4), 950, 960, 961);
const initial = falling.slice(0, 15);

it("freezes a reversal level and confirms only after a subsequent close exceeds it", () => {
  const before = analyzeTx(initial);
  expect(before.today).toMatchObject({ direction: "down", alert: true, price: 961, date: 20261116 });
  expect(before.priorAlerts[0]).toBeUndefined();

  const atLevel = analyzeTx(falling.slice(0, 16));
  expect(atLevel.priorAlerts[0]).toMatchObject({ price: 961, status: "open", elapsed: 1 });
  expect(atLevel.phase).toMatchObject({ position: 4, daysLeft: 2, reference: { price: 961, date: 20261116 } });

  const confirmed = analyzeTx(falling);
  expect(confirmed.priorAlerts[0]).toMatchObject({ price: 961, status: "confirmed", elapsed: 2, resultDate: 20261118 });
});

it("offers a price to watch for an upswing without upgrading it to an unsupported alert", () => {
  const rising = bars(...Array.from({ length: 14 }, (_, i) => 1000 + i * 4), 1050);
  expect(analyzeTx(rising).today).toMatchObject({ direction: "up", price: 1039, alert: false });
});

it("expires a warning after its third regular-session close when the level was never met", () => {
  const observed = bars(...initial.map(bar => bar.c), 960, 957, 955);
  expect(analyzeTx(observed).priorAlerts[0]).toMatchObject({ price: 961, status: "expired", elapsed: 3 });
});

it("ends the warning at a contract roll even when the next contract crosses its old price", () => {
  const firstNewSession = { ...falling[16], t: 20261117, contract: "202612", c: 971, adjustment: 10 };
  expect(analyzeTx([...initial, firstNewSession]).priorAlerts[0]).toMatchObject({ status: "rolled", elapsed: 1 });
});

it("uses the last readable hexagram instead of reading motionless prices as a new one", () => {
  const flat = bars(...Array.from({ length: 14 }, () => 1000)).map((bar, i) =>
    i === 7 ? bar : { ...bar, o: bar.c, h: bar.c, l: bar.c });
  expect(analyzeTx(flat).hexagram).toMatchObject({ name: "坤", date: 20261114, carried: true });
  expect(analyzeTx(flat).today).toBeUndefined();
  const resumes = [...flat, { ...flat[13], t: 20261116, h: 1010, c: 1010 }];
  expect(analyzeTx(resumes).hexagram?.previous).toMatchObject({ name: "坤", date: 20261114, skippedSession: true });
});

it("keeps overlapping alerts reviewable when the same close confirms both levels", () => {
  const overlapping = bars(...Array.from({ length: 14 }, (_, i) => 1000 - i * 5), 933, 932, 951);
  expect(analyzeTx(overlapping).priorAlerts).toMatchObject([
    { date: 20261117, price: 943, status: "confirmed", elapsed: 1 },
    { date: 20261116, price: 944, status: "confirmed", elapsed: 2 },
  ]);
});

it("places each close at the observed stage of a sustained move and reversal", () => {
  const path = bars(...Array.from({ length: 18 }, (_, i) => 1000 - i * 5), 917, 920, 926);
  const phaseAt = (count: number) => analyzeTx(path.slice(0, count)).phase;
  expect(phaseAt(14)).toBeUndefined();
  expect(phaseAt(15)).toMatchObject({ position: 0 });
  expect(phaseAt(16)).toMatchObject({ position: 1, sessions: 2 });
  expect(phaseAt(18)).toMatchObject({ position: 2, sessions: 4 });
  expect(phaseAt(19)).toMatchObject({ position: 3, sessions: 1, reference: { price: 928, direction: "down" } });
  expect(phaseAt(20)).toMatchObject({ position: 4, sessions: 2 });
  expect(phaseAt(21)).toMatchObject({ position: 5, sessions: 3, reference: { price: 926, date: 20261119 } });
});

it("shows a crossed watch level without turning it into an alert or carrying it across a roll", () => {
  const path = bars(...Array.from({ length: 14 }, (_, i) => 1000 + i * 4), 1050, 1039);
  expect(analyzeTx(path).phase).toMatchObject({ position: 5, reference: { direction: "up", price: 1039, alert: false } });
  expect(analyzeTx(path).priorAlerts).toEqual([]);
  const rolled = [...path.slice(0, -1), { ...path[15], contract: "202612" }];
  expect(analyzeTx(rolled).phase?.position).not.toBe(5);
});
