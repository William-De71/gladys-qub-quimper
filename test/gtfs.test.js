import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  baseName,
  zipEntries,
  readEntry,
  splitCsvLine,
  eachRow,
  gtfsSeconds,
  serviceDates,
  readGtfs,
} from '../src/gtfs.js';
import { GTFS_ZIP, makeZip, gtfsFiles } from './helpers/fixtures.js';

test('a zip, deflated or stored, read through its central directory', async () => {
  for (const store of [false, true]) {
    const zip = makeZip({ 'a.txt': 'héllo', 'dir/b.txt': 'b' }, { store });
    const entries = zipEntries(zip);
    assert.deepEqual([...entries.keys()], ['a.txt', 'b.txt']);
    assert.equal((await readEntry(zip, entries, 'a.txt')).toString('utf8'), 'héllo');
    assert.equal(await readEntry(zip, entries, 'none.txt'), null);
  }
  assert.throws(() => zipEntries(Buffer.from('not a zip at all, not at all')), {
    kind: 'invalid',
  });
});

test('CSV: quotes, CRLF, a byte order mark', () => {
  assert.deepEqual(splitCsvLine('a,"b, c",d'), ['a', 'b, c', 'd']);
  assert.deepEqual(splitCsvLine('"say ""hi""",x'), ['say "hi"', 'x']);
  const rows = [];
  eachRow(Buffer.from('﻿id,name\r\n1,"Gare, Quimper"\r\n\r\n2,Résistance\r\n'), (row, column) =>
    rows.push([row[column('id')], row[column('name')]]),
  );
  assert.deepEqual(rows, [
    ['1', 'Gare, Quimper'],
    ['2', 'Résistance'],
  ]);
  eachRow(null, () => assert.fail('no row'));
});

test('GTFS times beyond midnight; the dates of the services', () => {
  assert.equal(gtfsSeconds('06:43:00'), 6 * 3600 + 43 * 60);
  assert.equal(gtfsSeconds('25:10:30'), 25 * 3600 + 10 * 60 + 30);
  assert.equal(gtfsSeconds('soon'), null);
  const calendar = Buffer.from(
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'WEEK,1,1,1,1,1,0,0,20261001,20261231\n',
  );
  const dates = Buffer.from(
    'service_id,date,exception_type\nWEEK,20261028,2\nSUN,20261101,1\nOLD,20250101,1\n',
  );
  assert.deepEqual(Object.fromEntries(serviceDates(calendar, dates, '20261026', '20261102')), {
    WEEK: ['20261026', '20261027', '20261029', '20261030', '20261102'],
    SUN: ['20261101'],
  });
});

test('the GTFS of QUB: reference data, then the departures of some platforms', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  assert.equal(reference.routes.length, 22);
  // The platforms only: the parent stations ("place_…") are left out.
  assert.equal(reference.stops.length, 1022);
  assert.ok(reference.stops.every((stop) => !stop.id.startsWith('place_')));
  assert.equal(reference.timetable, null);
  // The bay 1 of the bus station: the coaches BreizhGo.
  assert.deepEqual(reference.linesByStop.qmpgrou4, ['943', '951', '953']);
  assert.ok(reference.routes.every((route) => route.type === 3));
  // The order of the network.
  assert.deepEqual(
    reference.routes.slice(0, 3).map((route) => [route.id, route.shortName, route.sortOrder]),
    [
      ['QCIT', 'QUB CITY', 1],
      ['A', 'A', 2],
      ['B', 'B', 3],
    ],
  );
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(['qmpresi0', 'qmpgrou4']),
    from: '20261205',
    to: '20261206',
  });
  assert.equal(timetable.rows.length, 95);
  assert.equal(timetable.rows.filter((row) => row[1] === 'qmpgrou4').length, 8);
  for (const [tripId, stopId, seconds] of timetable.rows) {
    assert.ok(['qmpresi0', 'qmpgrou4'].includes(stopId));
    assert.ok(seconds > 0 && seconds < 30 * 3600);
    const trip = timetable.trips[tripId];
    assert.ok(timetable.services[trip[1]].length > 0, tripId);
  }
  // A terminus is an arrival, never a departure.
  const files = gtfsFiles();
  const last = files['stop_times.txt'].trim().split('\n').at(-1).split(',');
  const { timetable: end } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set([last[3]]),
    from: '20261204',
    to: '20261211',
  });
  assert.ok(!end.rows.some(([tripId]) => tripId === last[0]));
});

test('the bays of the bus station make one stop name', async () => {
  assert.equal(baseName('Gare Routière - Quai 7'), 'Gare Routière');
  assert.equal(baseName('Gare Routière - Quai 1'), 'Gare Routière');
  assert.equal(baseName('Quai de l’Odet'), 'Quai de l’Odet');
  assert.equal(baseName('Pont Firmin Gare'), 'Pont Firmin Gare');
  const reference = await readGtfs(GTFS_ZIP);
  assert.deepEqual(
    reference.stops.filter((stop) => stop.id.startsWith('qmpgrou')).map((stop) => stop.name),
    ['Gare Routière', 'Gare Routière'],
  );
});

test('headsigns: spaces collapsed, "Aller" / "Retour" take the last stop', async () => {
  const files = {
    'routes.txt': 'route_id,route_short_name,route_long_name,route_type\nP71,P71,Plomelin,3\n',
    'stops.txt':
      'stop_id,stop_name,stop_lat,stop_lon\nS1,Quimper,48,-4.1\nS2,Kroas Kermel,47.95,-4.15\n',
    'trips.txt':
      'route_id,service_id,trip_id,trip_headsign,direction_id\n' +
      'P71,ALL,T1,"PLOMELIN  Kroas Kermel",0\nP71,ALL,T2,Aller,0\n',
    'calendar.txt':
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'ALL,1,1,1,1,1,1,1,20261201,20261231\n',
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence\n' +
      'T1,07:00:00,07:00:00,S1,1\nT1,07:20:00,07:20:00,S2,2\n' +
      'T2,08:00:00,08:00:00,S1,1\nT2,08:20:00,08:20:00,S2,2\n',
  };
  const { timetable } = await readGtfs(makeZip(files), {
    stopIds: new Set(['S1']),
    from: '20261205',
    to: '20261205',
  });
  assert.equal(timetable.trips.T1[2], 'PLOMELIN Kroas Kermel');
  assert.equal(timetable.trips.T2[2], 'Kroas Kermel');
});

test('a GTFS without its files is refused', async () => {
  await assert.rejects(readGtfs(makeZip({ 'agency.txt': 'agency_id\n1\n' })), {
    kind: 'invalid',
  });
});
