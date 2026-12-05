import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  fold,
  slug,
  lineOf,
  byLine,
  groupStops,
  findLine,
  findStop,
  searchStops,
  gtfsDate,
  createNetwork,
  MODES,
} from '../src/network.js';
import { readGtfs } from '../src/gtfs.js';
import { createQubClient } from '../src/qub-api.js';
import { createStore } from '../src/store.js';
import { newDaySince } from '../src/time.js';
import {
  GTFS_ZIP,
  NOW,
  TZ,
  LAST_MODIFIED,
  fakeQub,
  GTFS_URL,
  TRIP_UPDATES_URL,
  ALERTS_URL,
  storePath,
  silent,
} from './helpers/fixtures.js';

const reference = await readGtfs(GTFS_ZIP);
const lines = reference.routes.map(lineOf).sort(byLine);
const stops = groupStops(reference.stops, reference.linesByStop);

test('names folded for comparisons, slugs for the ids', () => {
  assert.equal(fold('Ergué-Gabéric (Lestonan)'), 'ergue gaberic lestonan');
  assert.equal(fold("Grande Salle de l'Eau Blanche"), 'grande salle de l eau blanche');
  assert.equal(slug('Gare Routière'), 'gare-routiere');
  assert.equal(gtfsDate(NOW, TZ), '20261205');
});

test('lines: route id, public name, mode and colour, in the order of the network', () => {
  assert.deepEqual(
    lines.find((line) => line.id === 'QCIT'),
    {
      id: 'QCIT',
      // "QUB CITY" reads "QUB City".
      name: 'QUB City',
      longName: "Salle de l'Eau Blanche - Multiplexe",
      mode: MODES.BUS,
      color: '#A5CF4E',
      order: 1,
    },
  );
  assert.equal(lines.length, 22);
  // route_sort_order: QUB City, A, B, C, the numbered lines, the Sunday
  // lines, the coaches BreizhGo.
  assert.deepEqual(
    lines.map((line) => line.id),
    'QCIT A B C 1 2 3 4 5 6 7 10 11 12 16 17 D1 D2 D3 943 951 953'.split(' '),
  );
  assert.ok(lines.every((line) => line.mode === 'bus'));
  // Without an order, by name after the ordered ones.
  assert.deepEqual(
    [
      lineOf({ id: 'Z', shortName: 'Z', type: 3, sortOrder: null }),
      lineOf({ id: '9', shortName: '9', type: 3, sortOrder: null }),
      lineOf({ id: 'A', shortName: 'A', type: 3, sortOrder: 2 }),
    ]
      .sort(byLine)
      .map((line) => line.id),
    ['A', '9', 'Z'],
  );
});

test('a line is typed the way users read it', () => {
  const id = (typed) => findLine(lines, typed)?.id ?? null;
  assert.equal(id('A'), 'A');
  assert.equal(id('a'), 'A');
  assert.equal(id('ligne A'), 'A');
  assert.equal(id('Ligne 3'), '3');
  assert.equal(id('bus 12'), '12');
  assert.equal(id('03'), '3');
  assert.equal(id('D1'), 'D1');
  assert.equal(id('QUB City'), 'QCIT');
  assert.equal(id('qcit'), 'QCIT');
  assert.equal(id('city'), 'QCIT');
  assert.equal(id('navette city'), 'QCIT');
  assert.equal(id('951'), '951');
  // No line 8, no line Z.
  assert.equal(id('8'), null);
  assert.equal(id('Z'), null);
  assert.equal(id(''), null);
});

test('stops: the platforms of one name in one place, their codes and lines', () => {
  assert.equal(stops.length, 572);
  const resistance = stops.find((stop) => stop.name === 'Résistance');
  assert.deepEqual(resistance, {
    code: 'resistance',
    name: 'Résistance',
    ids: ['qmpresi0'],
    platforms: ['qmpresi0'],
    lines: resistance.lines,
    lat: resistance.lat,
    lon: resistance.lon,
  });
  assert.equal(resistance.lines.length, 20);
  assert.ok(resistance.lines.includes('A') && resistance.lines.includes('QCIT'));
  assert.ok(Math.abs(resistance.lat - 47.994) < 0.01 && Math.abs(resistance.lon + 4.104) < 0.01);
  // The two bays of the bus station make one stop.
  assert.deepEqual(
    stops
      .filter((stop) => stop.name === 'Gare Routière')
      .map((stop) => [stop.code, stop.ids, stop.lines]),
    [['gare-routiere', ['qmpgrou3', 'qmpgrou4'], ['943', '951', '953']]],
  );
  // Every code is unique; a name in three places makes three stops.
  assert.equal(new Set(stops.map((stop) => stop.code)).size, stops.length);
  assert.deepEqual(
    stops.filter((stop) => stop.name === 'Ty Nevez').map((stop) => [stop.code, stop.ids]),
    [
      ['ty-nevez', ['guetnev0', 'guetnev1']],
      ['ty-nevez-2', ['lvztnev0', 'lvztnev1']],
      ['ty-nevez-3', ['pgotnev0', 'pgotnev1']],
    ],
  );
  const twins = groupStops(
    [
      { id: '1', code: '', name: 'Château', lat: 0, lon: 0 },
      { id: '2', code: '', name: 'Chateau', lat: 0, lon: 0 },
    ],
    {},
  );
  assert.deepEqual(
    twins.map((stop) => stop.code),
    ['chateau'],
  );
});

test('a stop is typed by its name, a few of its words or a platform id', () => {
  const name = (typed) => findStop(stops, typed)?.name ?? null;
  assert.equal(name('resistance'), 'Résistance');
  assert.equal(name('RÉSISTANCE'), 'Résistance');
  assert.equal(name('gare sncf'), 'Gare SNCF');
  assert.equal(name('gare routiere'), 'Gare Routière');
  assert.equal(name('pont firmin'), 'Pont Firmin Gare');
  assert.equal(name('resistance o'), 'Résistance O. Morvan');
  assert.equal(name('qmpresi0'), 'Résistance');
  assert.equal(name('QMPGROU3'), 'Gare Routière');
  assert.equal(findStop(stops, 'ty-nevez-2').ids.join(), 'lvztnev0,lvztnev1');
  // Three places named "Ty Nevez", several stations: the user says which.
  assert.equal(name('ty nevez'), null);
  assert.equal(name('gare'), null);
  assert.equal(name('Nulle part'), null);
  assert.equal(name(''), null);
  assert.deepEqual(
    searchStops(stops, 'gare').map((stop) => stop.name),
    [
      'Gare Routière',
      'Gare SNCF',
      'Garenne',
      'Garenne du Loup',
      'Libération Gare Routière',
      'Pont Firmin Gare',
      'Quéménéven Gare',
    ],
  );
  assert.deepEqual(searchStops(stops, '  '), []);
});

/**
 * @description A network on the fake QUB, with its store.
 * @param {object} [options] - `{ path, clock }`.
 * @returns {Promise<object>} `{ network, api, fetch, store, clock, path }`.
 */
async function network({ path = storePath(), clock = { now: NOW } } = {}) {
  const fetch = fakeQub();
  const api = createQubClient({
    fetch,
    now: () => clock.now,
    gtfsUrl: GTFS_URL,
    tripUpdatesUrl: TRIP_UPDATES_URL,
    alertsUrl: ALERTS_URL,
  });
  const store = createStore({ path });
  await store.load();
  return {
    network: createNetwork({
      api,
      store,
      zipPath: join(dirname(path), 'qub-quimper-gtfs.zip'),
      now: () => clock.now,
      isNewDay: (since) => newDaySince(since, clock.now, TZ),
      timeZone: TZ,
      logger: silent,
    }),
    api,
    fetch,
    store,
    clock,
    path,
  };
}

test('the timetable is read once, kept with the zip, asked again daily (304)', async () => {
  const first = await network();
  assert.equal((await first.network.lines()).length, 22);
  assert.equal((await first.network.stops()).length, 572);
  await first.network.resolveStop('resistance');
  assert.equal(first.fetch.calls.length, 1);
  assert.equal(first.store.data.network.lastModified, LAST_MODIFIED);
  assert.ok(existsSync(join(dirname(first.path), 'qub-quimper-gtfs.zip')));
  // A restart: the store and the zip, nothing downloaded.
  const restart = await network({ path: first.path });
  assert.equal((await restart.network.resolveLine('city')).id, 'QCIT');
  assert.equal(restart.fetch.calls.length, 0);
  // The next day: asked again with If-Modified-Since, unchanged.
  restart.clock.now = NOW + 24 * 3600 * 1000;
  await restart.network.lines();
  assert.deepEqual(restart.fetch.calls, [{ path: GTFS_URL, since: LAST_MODIFIED }]);
  assert.equal(restart.api.requests.notModified, 1);
  // A failure keeps what is known.
  restart.fetch.state.fail = 503;
  assert.equal((await restart.network.lines(true)).length, 22);
});

test('without anything kept, a failure is an error', async () => {
  const { network: net, fetch } = await network();
  fetch.state.fail = 'network';
  await assert.rejects(net.lines(), { kind: 'unreachable' });
});

test('the timetable of the stops: built from the zip, kept while it holds them', async () => {
  const { network: net } = await network();
  const resistance = await net.resolveStop('resistance');
  const station = await net.resolveStop('gare routiere');
  const first = await net.timetable([resistance]);
  assert.deepEqual(first.codes, ['resistance']);
  assert.equal(first.from, '20261204');
  assert.equal(first.to, '20261211');
  assert.ok(first.rows.length > 50);
  assert.ok(first.rows.every(([, stopId]) => resistance.ids.includes(stopId)));
  // Kept as is for the same stop.
  assert.equal(await net.timetable([resistance]), first);
  // Another stop: both.
  const both = await net.timetable([station]);
  assert.deepEqual(both.codes, ['resistance', 'gare-routiere']);
  assert.equal(net.describeTimetable().stops.length, 2);
  assert.deepEqual(net.linesOfPlatform('qmpgrou4'), ['943', '951', '953']);
  assert.equal(net.peekLine('QCIT').name, 'QUB City');
  assert.equal(net.peekLine('A').mode, 'bus');
});
