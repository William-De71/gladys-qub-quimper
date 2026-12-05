// The whole integration against the fake Gladys of the SDK
// (`@gladysassistant/integration-sdk/testing`), which checks the discovered
// devices, the states and the scene events like the host API does, and a
// fake QUB serving real (reduced) open data.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import { createApp, SCENE_ACTIONS, ACTIONS, IDLE_INTERVAL_MS } from '../src/app.js';
import { WIDGETS } from '../src/widgets.js';
import { TRIGGERS } from '../src/events.js';
import { formatTime } from '../src/time.js';
import {
  fakeQub,
  storePath,
  silent,
  encodeFeed,
  alert1,
  NOW,
  TZ,
  GTFS_URL,
  TRIP_UPDATES_URL,
  ALERTS_URL,
} from './helpers/fixtures.js';

const CONFIG = {
  stop_1: 'Résistance',
  stop_1_line: 'ligne A',
  stop_1_direction: 'Petit Guelen',
  stop_2: 'gare sncf',
  stop_3: 'Nulle part',
  lines: 'A, city, 17, Z9',
  interval: '60',
  language: 'fr',
};
const URLS = { gtfsUrl: GTFS_URL, tripUpdatesUrl: TRIP_UPDATES_URL, alertsUrl: ALERTS_URL };
const PREFIX = 'ext:test-integration';
const RESISTANCE_A = `${PREFIX}:stop:resistance_a_petit-guelen`;
const RESISTANCE_2 = `${PREFIX}:stop:resistance_2`;
const GARE = `${PREFIX}:stop:gare-sncf`;
const LA = `${PREFIX}:line:a`;
const CITY = `${PREFIX}:line:qub-city`;
const L17 = `${PREFIX}:line:17`;
const MINUTE = 60 * 1000;
const TRIP_UPDATES = 'trip_updates';

/**
 * @description The integration, connected to a fake Gladys and a fake QUB.
 * @param {object} [options] - `{ config, path, logger }`.
 * @returns {Promise<object>} `{ gladys, app, api, clock, path }`.
 */
async function startApp({ config = CONFIG, path = storePath(), logger = silent } = {}) {
  const clock = { now: NOW };
  const api = fakeQub();
  const gladys = createFakeGladys({ config });
  const app = createApp(gladys, {
    fetch: api,
    ...URLS,
    storePath: path,
    now: () => clock.now,
    timeZone: TZ,
    timers: false,
    logger,
  });
  await gladys.connect();
  await app.whenReady();
  return { gladys, app, api, clock, path };
}

const created = async (gladys, externalId) => {
  const device = gladys.fake.discoveredDevices.find((d) => d.external_id === externalId);
  assert.ok(device, `${externalId} is offered`);
  await gladys.fake.deviceCreated(device);
  return device;
};
const eventsOf = (gladys, key) => gladys.fake.sceneEvents.filter((event) => event.key === key);
const realtimeReads = (app) => app.api.requests.byEndpoint[TRIP_UPDATES] ?? 0;
const tripOf = (passage) => passage.trip.split('@')[0];

test('two stops and three lines become five devices; unknown names are reported', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => [device.external_id, device.name]),
    [
      [RESISTANCE_A, 'QUB Résistance (A → Petit Guelen)'],
      [GARE, 'QUB Gare SNCF'],
      [LA, 'QUB ligne A'],
      [CITY, 'QUB City'],
      [L17, 'QUB ligne 17'],
    ],
  );
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, true);
  assert.equal(
    status.message.fr,
    'Connecté au réseau QUB : 2 arrêt(s), 3 ligne(s), temps réel lu toutes les 60 s. Inconnu ou ambigu : Nulle part, Z9.',
  );
  // The timetable once, the real time of both stops in one request, the alerts.
  assert.deepEqual(
    api.calls.map((call) => call.path),
    [GTFS_URL, TRIP_UPDATES_URL, ALERTS_URL],
  );
  // The first readings are a baseline: nothing fires.
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('created devices get their states, sent again after the creation', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, RESISTANCE_A);
  await created(gladys, GARE);
  await created(gladys, L17);
  const [next] = app.getSnapshot('resistance_a_petit-guelen').passages;
  assert.equal(next.destination, 'Petit Guelen');
  assert.equal(gladys.fake.lastState(`${RESISTANCE_A}:wait`), Math.floor((next.at - NOW) / MINUTE));
  assert.equal(
    gladys.fake.lastState(`${RESISTANCE_A}:next`),
    'A → Petit Guelen · 1 min (+2 min de retard)',
  );
  assert.equal(gladys.fake.lastState(`${GARE}:next`), '5 → Moulin Vert · À l’approche');
  // The 17, diverted by the works of Langolen.
  assert.equal(
    gladys.fake.lastState(`${L17}:status`),
    'Trafic perturbé : Travaux Langolen - ligne 17',
  );
  assert.equal(gladys.fake.lastState(`${L17}:messages`), 1);
  // The bus gets four minutes late; the line not created gets nothing.
  api.state.tripUpdates = encodeFeed({
    timestamp: (NOW + MINUTE) / 1000,
    tripUpdates: [
      {
        tripId: tripOf(next),
        routeId: 'A',
        stops: [{ stopId: next.platform, time: (next.scheduled + 4 * MINUTE) / 1000, delay: 240 }],
      },
    ],
  });
  clock.now += MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.lastState(`${RESISTANCE_A}:delay`), 4);
  assert.match(gladys.fake.lastState(`${RESISTANCE_A}:next`), /\(\+4 min de retard\)$/);
  assert.equal(gladys.fake.lastState(`${LA}:status`), undefined);
});

test('departure soon: fired close to its mark, once, between two readings too', async (t) => {
  const { gladys, app, api, clock } = await startApp({
    config: {
      stop_1: 'Résistance',
      stop_1_line: '2',
      stop_1_direction: 'Mercoeur',
      language: 'en',
    },
  });
  t.after(() => gladys.fake.shutdown());
  const passage = app
    .getSnapshot('resistance_2_mercoeur')
    .passages.find((entry) => entry.scheduled > NOW + 20 * MINUTE);
  clock.now += MINUTE;
  const at = clock.now + 12 * MINUTE;
  api.state.tripUpdates = encodeFeed({
    timestamp: clock.now / 1000,
    tripUpdates: [
      {
        tripId: tripOf(passage),
        routeId: '2',
        stops: [
          { stopId: passage.platform, time: at / 1000, delay: (at - passage.scheduled) / 1000 },
        ],
      },
    ],
  });
  await app.readStops({ force: true });
  const ours = () =>
    eventsOf(gladys, TRIGGERS.DEPARTURE_SOON).filter(
      (event) => event.data.time === formatTime(at, TZ),
    );
  assert.deepEqual(ours(), []);
  // Seven minutes later, without a reading: the 5-minute mark (between readings).
  clock.now += 7 * MINUTE + 10000;
  await app.checkReminders();
  assert.deepEqual(
    ours().map((event) => [event.data.minutes, event.data.line, event.data.destination]),
    [['5', '2', 'Mercoeur']],
  );
  assert.equal(ours()[0].data.stop, `${PREFIX}:stop:resistance_2_mercoeur`);
  assert.match(
    ours()[0].data.summary,
    new RegExp(`^2 towards Mercoeur leaves Résistance in 5 min \\(${formatTime(at, TZ)}`),
  );
  await app.checkReminders();
  await app.readStops({ force: true });
  assert.equal(ours().length, 1);
});

test('departure cancelled: fired once per trip of the next hour', async (t) => {
  const { gladys, app, api } = await startApp({
    config: { stop_1: 'Résistance', stop_1_line: '2', language: 'fr' },
  });
  t.after(() => gladys.fake.shutdown());
  const passage = app
    .getSnapshot('resistance_2')
    .passages.find(
      (entry) => entry.destination === 'Mercoeur' && entry.scheduled > NOW + 10 * MINUTE,
    );
  api.state.tripUpdates = encodeFeed({
    tripUpdates: [{ tripId: tripOf(passage), routeId: '2', cancelled: true }],
  });
  await app.readStops({ force: true });
  await app.readStops({ force: true });
  const time = formatTime(passage.scheduled, TZ);
  const cancelled = eventsOf(gladys, TRIGGERS.DEPARTURE_CANCELLED);
  assert.deepEqual(
    cancelled.map((event) => [event.data.line, event.data.time, event.data.stop]),
    [['2', time, RESISTANCE_2]],
  );
  assert.equal(
    cancelled[0].data.summary,
    `Le 2 de ${time} vers ${passage.destination} à Résistance est supprimé.`,
  );
  // Shown in the widget, left out of the waits.
  const widget = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, { settings: {}, language: 'fr' });
  assert.ok(
    widget.data.content.components[2].items.some((item) => item.value.includes(`supprimé ${time}`)),
  );
});

test('the stops skipped by the works of Langolen are cancelled passages', async (t) => {
  const { gladys, app } = await startApp({ config: { stop_1: 'Croas ar Stang', language: 'fr' } });
  t.after(() => gladys.fake.shutdown());
  const [skipped] = app.getSnapshot('croas-ar-stang').passages;
  assert.deepEqual(
    [skipped.line, skipped.destination, skipped.cancelled],
    ['17', 'EDERN Bourg', true],
  );
  // The first reading is a baseline: nothing fires for it.
  assert.deepEqual(eventsOf(gladys, TRIGGERS.DEPARTURE_CANCELLED), []);
});

test('a disruption, then back to normal: fired once each, never again after a restart', async (t) => {
  const path = storePath();
  const config = { stop_1: 'Résistance', lines: 'A', language: 'fr' };
  const { gladys, app, api, clock } = await startApp({ config, path });
  t.after(() => gladys.fake.shutdown());
  // Line A diverted.
  api.state.alerts = encodeFeed({ alerts: [alert1()] });
  await app.trafficTick();
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => [event.key, event.data.line_name, event.data.kind]),
    [
      [TRIGGERS.LINE_DISRUPTED, 'Ligne A', undefined],
      [TRIGGERS.TRAFFIC_MESSAGE, 'Ligne A', 'disrupted'],
    ],
  );
  const [disrupted] = gladys.fake.sceneEvents;
  assert.equal(disrupted.data.line, LA);
  assert.deepEqual(
    [disrupted.data.state, disrupted.data.title, disrupted.data.start],
    ['disrupted', 'Travaux rue de Brest - ligne A', '05/12 16:46'],
  );
  assert.equal(
    disrupted.data.summary,
    'Ligne A : Trafic perturbé (Travaux rue de Brest - ligne A)',
  );
  // The same reading again: nothing new.
  await app.trafficTick();
  assert.equal(gladys.fake.sceneEvents.length, 2);
  // A restart on the same /data: nothing replayed, nothing downloaded again.
  const second = createFakeGladys({ config });
  t.after(() => second.fake.shutdown());
  const calls = api.calls.length;
  const restarted = createApp(second, {
    fetch: api,
    ...URLS,
    storePath: path,
    now: () => clock.now,
    timeZone: TZ,
    timers: false,
    logger: silent,
  });
  await second.connect();
  await restarted.whenReady();
  assert.deepEqual(second.fake.sceneEvents, []);
  assert.ok(!api.calls.slice(calls).some((call) => call.path === GTFS_URL));
  // The detour over; a mere information still runs.
  clock.now += 30 * MINUTE;
  api.state.alerts = encodeFeed({
    alerts: [alert1({ effect: 6, description: 'Horaires avancés de 10 minutes le matin.' })],
  });
  await restarted.trafficTick();
  assert.deepEqual(
    second.fake.sceneEvents.map((event) => [event.key, event.data.state]),
    [[TRIGGERS.LINE_RESTORED, 'info']],
  );
});

test('one request for every stop; quiet stops every 10 minutes', async (t) => {
  const { gladys, app, clock } = await startApp({
    config: {
      stop_1: 'Résistance',
      stop_2: 'Résistance',
      stop_2_line: 'A',
      interval: '30',
      added_stops: [
        { stop: 'gare-routiere', line: '', direction: '' },
        { stop: 'gare-sncf', line: 'QCIT', direction: '' },
      ],
    },
  });
  t.after(() => gladys.fake.shutdown());
  assert.equal(app.getStops().length, 4);
  const before = realtimeReads(app);
  clock.now += 31 * 1000;
  await app.readStops();
  assert.equal(realtimeReads(app), before + 1, 'four devices, one request');
  // A stop without any bus tonight: read every 10 minutes.
  const night = await startApp({ config: { stop_1: 'ty-nevez-2' } });
  t.after(() => night.gladys.fake.shutdown());
  const quiet = realtimeReads(night.app);
  night.clock.now += 2 * MINUTE;
  await night.app.readStops();
  assert.equal(realtimeReads(night.app), quiet);
  night.clock.now += IDLE_INTERVAL_MS;
  await night.app.readStops();
  assert.equal(realtimeReads(night.app), quiet + 1);
});

test('the open data down: a clear status; without real time, the timetable', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, RESISTANCE_A);
  api.state.fail = 503;
  await app.trafficTick();
  clock.now += 2 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /do not answer \(alerts: HTTP 503\)/);
  // The timetable kept in /data still gives the departures.
  assert.match(gladys.fake.lastState(`${RESISTANCE_A}:next`), /\(théorique\)$/);
  api.state.fail = null;
  await app.trafficTick();
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.doesNotMatch(gladys.fake.lastState(`${RESISTANCE_A}:next`), /théorique/);
  // The real time alone failing: still connected, the timetable meanwhile.
  api.state.failRealtime = 502;
  clock.now += 2 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.match(gladys.fake.lastState(`${RESISTANCE_A}:next`), /\(théorique\)$/);
});

test('widgets: followed stops, a typed stop, lines; valid in every language', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  for (const language of ['en', 'fr', 'de', 'es']) {
    const answers = [
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, { settings: {}, language }),
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
        settings: { stops: [RESISTANCE_A, GARE] },
        language,
      }),
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
        settings: { stop_name: 'Gare Routière', line: '943' },
        language,
      }),
      await gladys.fake.widgetGet(WIDGETS.TRAFFIC, { settings: {}, language }),
      await gladys.fake.widgetGet(WIDGETS.TRAFFIC, { settings: { lines: 'C' }, language }),
    ];
    for (const answer of answers) {
      assert.equal(answer.success, true);
      assert.deepEqual(validateWidgetContent(answer.data.content), [], language);
    }
  }
  const typed = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
    settings: { stop_name: 'Gare Routière', line: '943' },
    language: 'fr',
  });
  const [heading, , status] = typed.data.content.components;
  assert.equal(heading.text, 'Gare Routière (943)');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value]),
    [['943 → QUIMPER Kervao', '8 min · 58 min']],
  );
  const traffic = await gladys.fake.widgetGet(WIDGETS.TRAFFIC, { settings: {}, language: 'fr' });
  assert.deepEqual(
    traffic.data.content.components[1].items.map((item) => [item.label, item.value]),
    [
      ['Ligne A', 'Trafic normal'],
      ['QUB City', 'Trafic perturbé'],
      ['Ligne 17', 'Trafic perturbé'],
    ],
  );
  const unknown = await gladys.fake.widgetGet(WIDGETS.TRAFFIC, {
    settings: { lines: 'Z9' },
    language: 'en',
  });
  assert.equal(unknown.data.content.components[0].text, 'Unknown or ambiguous: Z9.');
});

test('the traffic widget shows the lines A, B and C when no line is followed', async (t) => {
  const { gladys } = await startApp({ config: { stop_1: 'Résistance' } });
  t.after(() => gladys.fake.shutdown());
  const traffic = await gladys.fake.widgetGet(WIDGETS.TRAFFIC, { settings: {}, language: 'fr' });
  assert.deepEqual(
    traffic.data.content.components[1].items.map((item) => [item.label, item.value]),
    [
      ['Ligne A', 'Trafic normal'],
      ['Ligne B', 'Trafic normal'],
      ['Ligne C', 'Trafic normal'],
    ],
  );
});

test('scene actions: next departures of a stop, traffic of a line', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const next = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_DEPARTURES, { stop: GARE });
  assert.equal(next.success, true);
  const { outputs } = next.data;
  assert.deepEqual(
    [outputs.found, outputs.line, outputs.destination, outputs.minutes, outputs.realtime],
    [true, '5', 'Moulin Vert', 0, true],
  );
  assert.equal(outputs.delay_minutes, 0);
  assert.equal(
    outputs.summary,
    'Prochain passage à Gare SNCF : 5 vers Moulin Vert à l’approche. Le suivant dans 1 min.',
  );
  const line17 = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_LINE_TRAFFIC, { line: L17 });
  assert.deepEqual(
    [line17.data.outputs.line_name, line17.data.outputs.state, line17.data.outputs.disrupted],
    ['Ligne 17', 'disrupted', true],
  );
  api.state.alerts = encodeFeed({ alerts: [alert1()] });
  const traffic = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_LINE_TRAFFIC, { line: LA });
  // A reading of less than 90 s is reused: the alert is not seen yet.
  assert.equal(traffic.data.outputs.state, 'normal');
  const first = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_LINE_TRAFFIC, {});
  assert.deepEqual(
    [first.data.outputs.line_name, first.data.outputs.summary],
    ['Ligne A', 'Ligne A : Trafic normal.'],
  );
});

test('configuration actions: test, find a stop, diagnostic', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  api.state.alerts = encodeFeed({ alerts: [alert1()] });
  const tested = await gladys.fake.action(ACTIONS.TEST_CONNECTION);
  assert.equal(tested.success, true);
  const fr = tested.data.message.fr;
  assert.match(fr, /^Open data QUB joint : 22 lignes, 572 arrêts/);
  assert.match(fr, /Résistance \(A → Petit Guelen\) : \d+ passage\(s\), prochain A dans 1 min/);
  assert.match(fr, /Gare SNCF : 37 passage\(s\), prochain 5 à l’approche/);
  assert.match(
    fr,
    /Ligne A : Trafic perturbé · QUB City : Trafic normal · Ligne 17 : Trafic normal/,
  );
  assert.match(fr, /inconnu ou ambigu : Nulle part · inconnu ou ambigu : Z9/);
  // The timetable asked again, unchanged.
  assert.notEqual(api.calls.filter((call) => call.path === GTFS_URL).at(-1).since, '');
  const found = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'gare' });
  const text = found.data.message.fr;
  assert.match(text, /^Saisissez le nom/);
  // The bays of the bus station make one stop; the lines in the order of the network.
  assert.match(text, /\n• Gare Routière \[qmpgrou3, qmpgrou4\] → 943, 951, 953\n/);
  assert.match(text, /\n• Gare SNCF \[qmpgsnc0, qmpgsnc1\] → QUB City, 3, 5, 6, 17, D1\n/);
  const short = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'r' });
  assert.match(short.data.message.en, /at least two letters/);
  const none = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'zzz' });
  assert.equal(none.data.message.en, 'No stop matches "zzz".');
  const diagnostic = await gladys.fake.action(ACTIONS.DIAGNOSTIC);
  assert.match(diagnostic.data.message.en, /QUB diagnostic/);
});

test('add, list and remove stops with the buttons, beyond the three of the form', async (t) => {
  const { gladys, app } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const added = await gladys.fake.action(ACTIONS.ADD_STOP, {
    stop: 'gare routiere',
    line: 'ligne 951',
  });
  assert.match(added.data.message.en, /^Stop added: Gare Routière \(951\)\. 3 stop\(s\)/);
  assert.deepEqual(gladys.fake.config.added_stops, [
    { stop: 'gare-routiere', line: '951', direction: '' },
  ]);
  assert.ok(
    gladys.fake.discoveredDevices.some(
      (device) => device.external_id === `${PREFIX}:stop:gare-routiere_951`,
    ),
  );
  const snapshot = app.getSnapshot('gare-routiere_951');
  assert.ok(snapshot.passages.length > 0);
  assert.ok(snapshot.passages.every((p) => p.lineId === '951'));
  const again = await gladys.fake.action(ACTIONS.ADD_STOP, { stop: 'Gare Routière', line: '951' });
  assert.match(again.data.message.en, /already followed/);
  const unknown = await gladys.fake.action(ACTIONS.ADD_STOP, { stop: 'Nowhere' });
  assert.equal(unknown.data.message.en, 'Unknown or ambiguous: Nowhere.');
  const list = await gladys.fake.action(ACTIONS.LIST_STOPS);
  assert.equal(
    list.data.message.fr,
    '4 arrêt(s) suivi(s) :\n' +
      '1. Résistance (A → Petit Guelen) (formulaire, arrêt 1)\n' +
      '2. Gare SNCF (formulaire, arrêt 2)\n' +
      '3. Nulle part (formulaire, arrêt 3, inconnu ou ambigu)\n' +
      '4. Gare Routière (951)',
  );
  const inForm = await gladys.fake.action(ACTIONS.REMOVE_STOP, { stop: '2' });
  assert.match(inForm.data.message.en, /is stop 2 of the form/);
  const removed = await gladys.fake.action(ACTIONS.REMOVE_STOP, { stop: '4' });
  assert.match(removed.data.message.en, /^Stop removed: Gare Routière \(951\)/);
  assert.deepEqual(gladys.fake.config.added_stops, []);
  assert.equal(app.getStops().length, 2);
});
