import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  directionTerms,
  serviceStart,
  indexTripUpdates,
  applyRealtime,
  buildPassages,
  minutesLeft,
  upcomingPassages,
  cancelledPassages,
  routeOf,
} from '../src/departures.js';
import { decodeFeed } from '../src/gtfs-rt.js';
import { NOW, encodeFeed, paris, passage, fixturePassages } from './helpers/fixtures.js';

const MINUTE = 60 * 1000;
const index = (tripUpdates) => indexTripUpdates(decodeFeed(encodeFeed({ tripUpdates })));

test('GTFS times count from noon minus 12 hours, even when the clocks change', () => {
  assert.equal(serviceStart('20261205'), Date.parse('2026-12-04T23:00:00Z'));
  // 25 October 2026: back to winter time at 03:00. Noon minus 12 hours is
  // 01:00 summer time, not midnight.
  assert.equal(serviceStart('20261025'), Date.parse('2026-10-24T23:00:00Z'));
  assert.deepEqual(directionTerms('Kerjestin | Petit Guelen'), ['kerjestin', 'petit guelen']);
  assert.deepEqual(directionTerms(''), []);
});

test('real time: the estimate of the platform, the closest one on a loop line', () => {
  const scheduled = paris('18:50');
  const at = (minutes) => (scheduled + minutes * MINUTE) / 1000;
  const updates = index([
    {
      tripId: '1',
      stops: [
        { stopId: 'qmpresi0', time: at(-40), delay: 0 },
        { stopId: 'qmpresi1', time: at(-5), delay: 30 },
        { stopId: 'qmpresi0', time: at(3), delay: 120 },
      ],
    },
    { tripId: '2', cancelled: true },
    { tripId: '3', stops: [{ stopId: 'qmpresi0', skipped: true }] },
  ]);
  assert.deepEqual(applyRealtime(updates.get('1'), 'qmpresi0', scheduled, NOW), {
    at: scheduled + 3 * MINUTE,
    realtime: true,
    cancelled: false,
  });
  // No estimate for this platform: the delay of the platform before it.
  assert.deepEqual(applyRealtime(updates.get('1'), 'qmpdupl0', scheduled, NOW), {
    at: scheduled + 30000,
    realtime: true,
    cancelled: false,
  });
  assert.equal(applyRealtime(updates.get('2'), 'qmpresi0', scheduled, NOW).cancelled, true);
  // A cancelled trip of today says nothing of tomorrow.
  assert.equal(
    applyRealtime(updates.get('2'), 'qmpresi0', scheduled + 24 * 60 * MINUTE, NOW).cancelled,
    false,
  );
  assert.equal(applyRealtime(updates.get('3'), 'qmpresi0', scheduled, NOW).cancelled, true);
  // No update, or one of another day: the timetable only.
  assert.deepEqual(applyRealtime(undefined, 'qmpresi0', scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
  });
  assert.equal(
    applyRealtime(updates.get('1'), 'qmpresi0', scheduled + 24 * 60 * MINUTE, NOW).realtime,
    false,
  );
});

test('the passages of a real stop: timetable, real time, filters', async () => {
  const resistance = await fixturePassages('Résistance');
  assert.equal(resistance.length, 58);
  assert.ok(resistance.every((p, i) => i === 0 || resistance[i - 1].at <= p.at));
  // The buses under way are followed: the 3 towards Ergué-Gabéric, now.
  const [first] = resistance;
  assert.deepEqual(
    [first.line, first.destination, first.realtime, first.delay, minutesLeft(first, NOW)],
    ['3', 'Ergué-Gabéric Bourg', true, 0, 0],
  );
  assert.ok(resistance.some((p) => p.realtime && p.delay < 0));
  assert.ok(resistance.some((p) => p.realtime && p.delay >= 7));
  // Some trips are not followed yet: the timetable.
  assert.ok(resistance.some((p) => !p.realtime && p.line === 'QUB City'));
  assert.ok(resistance.every((p) => p.at > NOW - 30000 && p.at <= NOW + 24 * 60 * MINUTE));
  // The next three hours, eight per route at most.
  const routes = Map.groupBy(resistance, routeOf);
  assert.ok([...routes.values()].every((list) => list.length <= 8));
  const timetable = await fixturePassages('Résistance', { realtime: false });
  assert.ok(timetable.every((p) => !p.realtime && p.delay === 0));
  const lineA = await fixturePassages('Résistance', {
    lineId: 'A',
    direction: 'kerjestin|petit guelen',
  });
  assert.equal(lineA.length, 8);
  assert.deepEqual(
    lineA.slice(0, 2).map((p) => [p.line, p.destination, p.realtime, p.delay]),
    [
      ['A', 'Petit Guelen', true, 2],
      ['A', 'Petit Guelen', true, 3],
    ],
  );
  // The works of Langolen: the 17 of 17:50 does not serve Croas ar Stang.
  assert.deepEqual(
    (await fixturePassages('Croas ar Stang')).map((p) => [
      p.line,
      p.destination,
      p.cancelled,
      p.realtime,
    ]),
    [['17', 'EDERN Bourg', true, false]],
  );
  // The coaches BreizhGo of the bus station have no real time.
  const station = await fixturePassages('Gare Routière');
  assert.deepEqual(
    station.slice(0, 2).map((p) => [p.line, p.destination, p.realtime, p.platform]),
    [
      ['951', 'PLONEIS Centre', false, 'qmpgrou4'],
      ['943', 'QUIMPER Kervao', false, 'qmpgrou4'],
    ],
  );
  assert.equal(station.length, 6);
  assert.deepEqual(buildPassages({ timetable: null, stop: { ids: [] }, now: NOW }), []);
});

test('waits, the passages to come, the cancelled ones', () => {
  const list = [
    passage({ time: '17:42' }),
    passage({ time: '17:52', cancelled: true }),
    passage({ time: '17:57' }),
  ];
  assert.equal(minutesLeft(list[2], NOW), 10);
  assert.equal(minutesLeft(list[0], NOW), 0);
  assert.deepEqual(
    upcomingPassages(list, NOW).map((p) => p.trip),
    ['A-17:57'],
  );
  assert.deepEqual(
    cancelledPassages(list, NOW).map((p) => p.trip),
    ['A-17:52'],
  );
  assert.equal(routeOf(list[0]), 'A|kerjestin');
});
