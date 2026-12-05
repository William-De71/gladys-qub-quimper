// The traps of the Gladys core that the fake Gladys does not catch
// (community feedback, thread 11005): a device is only polled with
// should_poll AND poll_frequency, every feature needs min / max / read_only /
// has_feedback, a wrong category / type pair shows no icon nor label, and a
// single invalid field rejects the whole discovery batch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

import {
  stopKey,
  followedName,
  idsOf,
  parseExternalId,
  buildStopDevice,
  buildStopStates,
  buildLineDevice,
  buildLineStates,
  lineStatusText,
  DEVICE_TYPES,
} from '../src/device.js';
import { parseTraffic, lineTraffic } from '../src/traffic.js';
import { LANGUAGES } from '../src/i18n.js';
import { fakeGladys, NOW, TZ, passage, rawAlert } from './helpers/fixtures.js';

const RESISTANCE_A = {
  stop: { code: 'resistance', name: 'Résistance' },
  line: { id: 'A', name: 'A', mode: 'bus' },
  direction: 'Kerjestin',
};
RESISTANCE_A.key = stopKey(RESISTANCE_A.stop, RESISTANCE_A.line, RESISTANCE_A.direction);
RESISTANCE_A.name = followedName(RESISTANCE_A);
const GARE = {
  stop: { code: 'gare-routiere', name: 'Gare Routière' },
  line: null,
  direction: '',
};
GARE.key = stopKey(GARE.stop, null, '');
GARE.name = followedName(GARE);
const LA = { id: 'A', name: 'A', mode: 'bus' };
const L3 = { id: '3', name: '3', mode: 'bus' };
const CITY = { id: 'QCIT', name: 'QUB City', mode: 'bus' };
const P172 = { id: 'P172', name: 'P172', mode: 'bus' };
const PASSAGES = [
  passage({ time: '18:00', delay: 1 }),
  passage({ time: '18:15', delay: 0 }),
  passage({ time: '17:55', line: '3', destination: 'Ergué-Gabéric Bourg' }),
];
const forStop = (list) => list.filter((entry) => entry.lineId === 'A').sort((a, b) => a.at - b.at);
const traffic = parseTraffic({
  alerts: [
    rawAlert(),
    rawAlert({
      id: 'info-city',
      routeIds: ['QCIT'],
      effect: 7,
      header: 'Horaires de Noël',
      description: 'Le samedi 19 décembre, QUB City circule jusqu’à 21 h.',
    }),
  ],
});

const devices = (language) => [
  buildStopDevice(fakeGladys, RESISTANCE_A, language),
  buildStopDevice(fakeGladys, GARE, language),
  buildLineDevice(fakeGladys, LA, language),
  buildLineDevice(fakeGladys, CITY, language),
  buildLineDevice(fakeGladys, L3, language),
  buildLineDevice(fakeGladys, P172, language),
];

// Pairs with an icon and a label in the Gladys front (front/src/utils/consts.js).
const PAIRS = [
  [DEVICE_FEATURE_CATEGORIES.TEXT, DEVICE_FEATURE_TYPES.TEXT.TEXT, undefined],
  [
    DEVICE_FEATURE_CATEGORIES.DURATION,
    DEVICE_FEATURE_TYPES.DURATION.INTEGER,
    DEVICE_FEATURE_UNITS.MINUTES,
  ],
  [DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR, DEVICE_FEATURE_TYPES.SENSOR.INTEGER, undefined],
];

test('devices are never polled by Gladys: the integration has its own timer', () => {
  for (const device of devices('en')) {
    assert.equal(device.should_poll, false, device.external_id);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('every feature carries min, max, read_only and has_feedback, in every language', () => {
  for (const language of LANGUAGES) {
    for (const device of devices(language)) {
      for (const feature of device.features) {
        for (const key of ['min', 'max']) {
          assert.equal(typeof feature[key], 'number', `${feature.external_id}.${key}`);
        }
        assert.ok(feature.min <= feature.max, feature.external_id);
        assert.equal(feature.read_only, true, feature.external_id);
        assert.equal(feature.has_feedback, false, feature.external_id);
        assert.ok(feature.name.length > 0 && feature.name.length <= 255);
      }
      const names = new Set(device.features.map((feature) => feature.name));
      assert.equal(names.size, device.features.length, 'every feature has its own name');
    }
  }
});

test('category / type / unit pairs known to the Gladys front, from the SDK constants', () => {
  for (const feature of devices('en').flatMap((device) => device.features)) {
    assert.ok(
      PAIRS.some(
        ([category, type, unit]) =>
          feature.category === category && feature.type === type && feature.unit === unit,
      ),
      `${feature.external_id}: ${feature.category}/${feature.type}/${feature.unit}`,
    );
  }
});

test('ids from the code of the stop, the line name and the direction; read back', () => {
  const [resistance, gare, lineA, city, line3, p172] = devices('fr');
  assert.equal(resistance.external_id, 'ext:qub-quimper:stop:resistance_a_kerjestin');
  assert.equal(resistance.name, 'QUB Résistance (A → Kerjestin)');
  assert.equal(gare.external_id, 'ext:qub-quimper:stop:gare-routiere');
  assert.equal(gare.name, 'QUB Gare Routière');
  // The line name ("QUB City"), never the route id ("QCIT").
  assert.deepEqual([lineA.external_id, lineA.name], ['ext:qub-quimper:line:a', 'QUB ligne A']);
  assert.deepEqual([city.external_id, city.name], ['ext:qub-quimper:line:qub-city', 'QUB City']);
  assert.deepEqual([line3.external_id, line3.name], ['ext:qub-quimper:line:3', 'QUB ligne 3']);
  assert.equal(p172.external_id, 'ext:qub-quimper:line:p172');
  assert.deepEqual(
    devices('de')
      .slice(2, 4)
      .map((device) => device.name),
    ['QUB Linie A', 'QUB City'],
  );
  assert.equal(devices('en')[4].name, 'QUB line 3');
  assert.deepEqual(parseExternalId('ext:qub-quimper:stop:gare-routiere:wait'), {
    type: 'stop',
    key: 'gare-routiere',
  });
  assert.deepEqual(parseExternalId('ext:qub-quimper:line:qub-city'), {
    type: 'line',
    key: 'qub-city',
  });
  assert.equal(parseExternalId('something'), null);
  // Other accents or case in the direction: the same device.
  assert.equal(stopKey(RESISTANCE_A.stop, RESISTANCE_A.line, 'KERJESTIN'), RESISTANCE_A.key);
  assert.deepEqual(
    resistance.params.map((param) => [param.name, param.value]),
    [
      ['QUB_STOP', 'Résistance'],
      ['QUB_LINE', 'A'],
      ['QUB_DIRECTION', 'Kerjestin'],
    ],
  );
});

test('stop states: the next passage, the two waits and the delay', () => {
  const states = buildStopStates(fakeGladys, RESISTANCE_A, forStop(PASSAGES), {
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  const byKey = Object.fromEntries(
    states.map((s) => [s.device_feature_external_id.split(':').pop(), s.state ?? s.text]),
  );
  // 17:46:24: the A of 18:00, 1 min late (18:01), then the one of 18:15.
  assert.equal(byKey.wait, 14);
  assert.equal(byKey.following, 28);
  assert.equal(byKey.delay, 1);
  assert.equal(byKey.next, 'A → Kerjestin · 14 min (+1 min de retard)');
  // The timetable only: no delay published, the text says it.
  const scheduled = buildStopStates(
    fakeGladys,
    RESISTANCE_A,
    [passage({ time: '17:52', realtime: false })],
    { language: 'en', now: NOW, timeZone: TZ },
  );
  assert.deepEqual(
    scheduled.map((s) => s.device_feature_external_id.split(':').pop()),
    ['next', 'wait'],
  );
  assert.equal(scheduled[0].text, 'A → Kerjestin · 5 min (timetable)');
  // A first trip of the next service day says its day, like the widget.
  const morning = buildStopStates(
    fakeGladys,
    RESISTANCE_A,
    [passage({ time: '30:50', realtime: false })],
    { language: 'fr', now: NOW, timeZone: TZ },
  );
  assert.equal(morning[0].text, 'A → Kerjestin · demain 06:50 (théorique)');
  // Nothing announced: the waits are left untouched.
  const empty = buildStopStates(fakeGladys, GARE, [], { language: 'es', now: NOW });
  assert.deepEqual(
    empty.map((s) => s.text),
    ['Ningún paso anunciado'],
  );
});

test('line states: the state with the title of the heaviest message, the count', () => {
  assert.deepEqual(
    buildLineStates(fakeGladys, LA, lineTraffic(traffic, 'A', NOW), 'fr').map(
      (s) => s.text ?? s.state,
    ),
    ['Trafic perturbé : Travaux rue de Brest - ligne A', 1],
  );
  assert.deepEqual(
    buildLineStates(fakeGladys, L3, lineTraffic(traffic, '3', NOW), 'en').map(
      (s) => s.text ?? s.state,
    ),
    ['Normal traffic', 0],
  );
  const [status] = buildLineStates(fakeGladys, CITY, lineTraffic(traffic, 'QCIT', NOW), 'de');
  assert.equal(status.text, 'Verkehrsinformation: Horaires de Noël');
  assert.equal(lineStatusText({ state: 'major', messages: [] }, 'es'), 'Tráfico muy alterado');
});

test('the discovery batch and the states pass the checks of the fake host API', async (t) => {
  const gladys = createFakeGladys({});
  t.after(() => gladys.fake.shutdown());
  await gladys.connect();
  for (const language of LANGUAGES) {
    await gladys.publishDiscoveredDevices([
      buildStopDevice(gladys, RESISTANCE_A, language),
      buildLineDevice(gladys, LA, language),
    ]);
  }
  const [stop, line] = gladys.fake.discoveredDevices;
  await gladys.fake.deviceCreated(stop);
  await gladys.fake.deviceCreated(line);
  await gladys.publishStates(
    buildStopStates(gladys, RESISTANCE_A, forStop(PASSAGES), { language: 'en', now: NOW }),
  );
  await gladys.publishStates(buildLineStates(gladys, LA, lineTraffic(traffic, 'A', NOW), 'en'));
  assert.equal(idsOf(gladys, DEVICE_TYPES.STOP, RESISTANCE_A.key).device, stop.external_id);
  assert.equal(idsOf(gladys, DEVICE_TYPES.LINE, 'A').device, line.external_id);
  assert.equal(gladys.fake.lastState(`${stop.external_id}:wait`), 14);
  assert.equal(gladys.fake.lastState(`${line.external_id}:messages`), 1);
});
