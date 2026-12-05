import { test } from 'node:test';
import assert from 'node:assert/strict';

import { decodeFeed, readVarint } from '../src/gtfs-rt.js';
import { TRIP_UPDATES, ALERTS, NOW, encodeFeed, varint } from './helpers/fixtures.js';

test('varints, negative ones on 64 bits', () => {
  assert.deepEqual(readVarint(varint(300), 0), [300n, 2]);
  assert.equal(BigInt.asIntN(64, readVarint(varint(-44), 0)[0]), -44n);
  assert.throws(() => readVarint(Buffer.from([0x80]), 0), { kind: 'invalid' });
});

test('the real trip updates of QUB', () => {
  const feed = decodeFeed(TRIP_UPDATES);
  assert.equal(feed.timestamp, 1796489184);
  assert.ok(NOW / 1000 - feed.timestamp < 300);
  assert.equal(feed.tripUpdates.length, 67);
  const [first] = feed.tripUpdates;
  assert.deepEqual([first.tripId, first.routeId], ['22227667', 'C']);
  assert.ok(first.stops.length > 0);
  // Early or late, in seconds; the stop_sequence of the GTFS everywhere.
  const delays = feed.tripUpdates.flatMap((update) =>
    update.stops.map((stop) => stop.departure?.delay ?? stop.arrival?.delay ?? 0),
  );
  assert.ok(delays.some((delay) => delay < 0));
  assert.ok(delays.some((delay) => delay > 0));
  assert.ok(feed.tripUpdates.every((update) => update.stops.every((s) => s.sequence > 0)));
  // The works of Langolen: the 17 skips Croas ar Stang, Hameau de Kerfaen and
  // Langolen Bourg, without a time.
  const line17 = feed.tripUpdates.find((update) => update.tripId === '22264448');
  const skipped = line17.stops.filter((stop) => stop.skipped);
  assert.deepEqual(
    skipped.map((stop) => stop.stopId),
    ['lglkast1', 'lglhker1', 'lgllbou1'],
  );
  assert.ok(skipped.every((stop) => !stop.departure && !stop.arrival));
  // A B whose last platforms have no data.
  const lineB = feed.tripUpdates.find((update) => update.tripId === '22214329');
  assert.equal(lineB.stops.filter((stop) => stop.noData).length, 12);
});

test('the real alerts of QUB: lines, periods, effects, texts', () => {
  const { alerts } = decodeFeed(ALERTS);
  assert.equal(alerts.length, 6);
  const langolen = alerts.find((alert) => alert.routeIds.includes('P172'));
  assert.deepEqual(
    [langolen.id, langolen.effect, langolen.cause, langolen.periods],
    ['71115943-53bc-4921-ad21-6b6d3b940f9b', 6, 10, [{ start: 1789966800, end: 1798747200 }]],
  );
  assert.equal(langolen.header, 'Travaux Langolen - ligne P172');
  assert.match(langolen.description, /Arrêts non desservis/);
  assert.match(langolen.url, /^https:\/\/www\.qub\.bzh\/deviation\/.+\.pdf$/);
  const works = alerts.find((alert) => /Plonéis/.test(alert.header));
  assert.deepEqual([works.routeIds, works.effect], [['P110', '11'], 4]);
  const reduced = alerts.find((alert) => /service réduit/.test(alert.header));
  assert.deepEqual([reduced.routeIds, reduced.effect, reduced.url], [['QCIT'], 2, '']);
});

test('cancelled trips, skipped stops, effects; garbage refused', () => {
  const feed = decodeFeed(
    encodeFeed({
      tripUpdates: [
        { tripId: '1', routeId: 'A', cancelled: true },
        {
          tripId: '2',
          routeId: 'B',
          directionId: 1,
          stops: [
            { stopId: 'qmpresi0', time: 1796489300, delay: -30 },
            { stopId: 'qmpgsnc1', skipped: true },
          ],
        },
      ],
      alerts: [{ id: 'a', routeIds: ['3'], stopIds: ['qmpgrou4'], effect: 1, url: 'https://x.fr' }],
    }),
  );
  assert.equal(feed.tripUpdates[0].cancelled, true);
  const [arrival, skipped] = feed.tripUpdates[1].stops;
  assert.deepEqual(arrival.departure, { delay: -30, time: 1796489300 });
  assert.equal(skipped.skipped, true);
  assert.equal(feed.tripUpdates[1].directionId, 1);
  assert.deepEqual(
    [feed.alerts[0].effect, feed.alerts[0].stopIds, feed.alerts[0].url],
    [1, ['qmpgrou4'], 'https://x.fr'],
  );
  assert.throws(() => decodeFeed(Buffer.from('<html>Bad Gateway</html>')), { kind: 'invalid' });
  assert.throws(() => decodeFeed(Buffer.alloc(0)), { kind: 'invalid' });
});
