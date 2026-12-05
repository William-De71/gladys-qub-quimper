// The widget contents pass the validator of the SDK (what the core would
// drop or truncate), in every language.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import {
  buildDeparturesWidget,
  buildTrafficWidget,
  messageContent,
  readCount,
  routeValue,
  shortDate,
  dateText,
  BOARD_COUNT,
} from '../src/widgets.js';
import { parseTraffic, lineTraffic } from '../src/traffic.js';
import { LANGUAGES } from '../src/i18n.js';
import { NOW, TZ, passage, rawAlert, fixturePassages } from './helpers/fixtures.js';

const RESISTANCE = await fixturePassages('Résistance');
const STATION = await fixturePassages('Gare Routière');
const line = (id, name) => ({ id, name, mode: 'bus' });

/**
 * @description Assert that the core would keep the content whole.
 * @param {object} content - The content.
 * @param {string} label - For the message.
 */
function assertValid(content, label) {
  assert.deepEqual(validateWidgetContent(content), [], label);
}

test('departures widget: one compact row per route, soonest first, in every language', () => {
  for (const language of LANGUAGES) {
    const content = buildDeparturesWidget({
      title: 'Résistance',
      passages: RESISTANCE,
      readAt: NOW,
      count: 6,
      language,
      now: NOW,
      timeZone: TZ,
    });
    assertValid(content, language);
    const [heading, caption, status] = content.components;
    assert.equal(heading.text, 'Résistance');
    assert.match(caption.text, /^QUB · .*17:46/);
    assert.equal(status.items.length, 6);
  }
  const fr = buildDeparturesWidget({
    title: 'Résistance',
    passages: RESISTANCE,
    readAt: NOW,
    count: 4,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    fr.components[2].items.map((item) => [item.label, item.value]),
    [
      ['3 → Ergué-Gabéric Bourg', 'À l’approche · 35 min'],
      ['B → Gourvily', 'À l’approche · 15 min'],
      ['A → Petit Guelen', '1 min · 14 min'],
      ['17 → EDERN Bourg', '3 min'],
    ],
  );
});

test('departures widget: a cancelled trip and a late one colour their row', () => {
  const passages = [
    passage({ time: '17:50', cancelled: true, trip: 'C1' }),
    passage({ time: '17:58', trip: 'C2' }),
    passage({ time: '17:48', line: '3', destination: 'Ergué-Gabéric Bourg', delay: 6 }),
    passage({ time: '17:52', line: '2', destination: 'Mercoeur' }),
  ].sort((a, b) => a.at - b.at);
  const content = buildDeparturesWidget({
    title: 'Résistance',
    passages,
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'troubled');
  assert.deepEqual(
    content.components[2].items.map((item) => [item.label, item.value, item.color]),
    [
      ['2 → Mercoeur', '5 min', 'success'],
      ['3 → Ergué-Gabéric Bourg', '7 min', 'warning'],
      ['A → Kerjestin', 'supprimé 17:50 · 11 min', 'warning'],
    ],
  );
});

test('departures widget: the two next trips, the cancellations of the hour, the colour of what is shown', () => {
  const rows = (passages) =>
    buildDeparturesWidget({
      title: 'Résistance',
      passages: passages.sort((a, b) => a.at - b.at),
      readAt: NOW,
      count: 6,
      language: 'fr',
      now: NOW,
      timeZone: TZ,
    }).components[2].items.map((item) => [item.label, item.value, item.color]);
  // A cancellation after the two next trips is shown: it explains the orange.
  assert.deepEqual(
    rows([
      passage({ time: '17:52' }),
      passage({ time: '18:02' }),
      passage({ time: '18:12', cancelled: true }),
    ]),
    [['A → Kerjestin', '5 min · 15 min · supprimé 18:12', 'warning']],
  );
  // A cancellation between two trips does not hide the second one.
  assert.deepEqual(
    rows([
      passage({ time: '17:52' }),
      passage({ time: '18:02', cancelled: true }),
      passage({ time: '18:12' }),
    ]),
    [['A → Kerjestin', '5 min · supprimé 18:02 · 25 min', 'warning']],
  );
  // Beyond the hour, the same service day: still two trips.
  assert.deepEqual(rows([passage({ time: '23:55' }), passage({ time: '24:05' })]), [
    ['A → Kerjestin', '23:55 · 00:05', 'success'],
  ]);
  // Too long for one line: the trip after the next goes first, then the
  // latest cancellations; the next trip that runs always stays.
  const far = (fields) => passage({ destination: 'Ergué-Armel Bourg', ...fields });
  assert.deepEqual(
    rows([
      far({ time: '17:49', cancelled: true }),
      far({ time: '17:50', cancelled: true }),
      far({ time: '17:53' }),
      far({ time: '18:07' }),
    ]),
    [['A → Ergué-Armel Bourg', 'supprimé 17:49 · 6 min', 'warning']],
  );
  // A row cut down to its next trip is no longer orange for what it hides.
  const longest = (fields) =>
    passage({
      destination: 'Kerjestin-Ergué-Armel Bourg par Pôle Santé et Penhars',
      ...fields,
    });
  assert.deepEqual(
    rows([longest({ time: '17:50', cancelled: true }), longest({ time: '17:53' })]).map(
      ([, value, color]) => [value, color],
    ),
    [['6 min', 'success']],
  );
});

test('departures widget: times beyond an hour, nothing announced', () => {
  const options = { language: 'en', now: NOW, timeZone: TZ };
  const late = [passage({ time: '17:52' }), passage({ time: '24:10', realtime: false })];
  assert.equal(routeValue(late, options), '5 min · 00:10');
  // A night passage of the same service day stays a plain time; the next
  // service day says its day, and only the next passage is shown then.
  assert.equal(routeValue([passage({ time: '24:30' })], options), '00:30');
  const timetable = (time) => passage({ time, realtime: false });
  const morning = buildDeparturesWidget({
    title: 'Ty Nevez',
    passages: [timetable('30:50'), timetable('31:20')],
    readAt: NOW,
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(morning, 'tomorrow');
  assert.equal(morning.components[2].items[0].value, 'demain 06:50');
  assert.equal(routeValue([timetable('53:10')], options), 'Mon 05:10');
  const empty = buildDeparturesWidget({
    title: 'Ty Nevez',
    passages: [],
    readAt: NOW,
    count: 6,
    language: 'de',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(empty, 'empty');
  assert.equal(empty.components[1].text, 'Keine Abfahrt angekündigt. QUB · aktualisiert um 17:46.');
  assert.equal(empty.ttl_seconds, 300);
});

test('departures widget: several stops in one list, a row per stop then its routes', () => {
  const content = buildDeparturesWidget({
    boards: [
      { title: 'Résistance', label: 'Résistance', passages: RESISTANCE, readAt: NOW },
      { title: 'Gare Routière', label: 'Gare Routière', passages: STATION, readAt: NOW - 60000 },
      { title: 'Ty Nevez', label: 'Ty Nevez', passages: [], readAt: NOW },
    ],
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'several');
  const [heading, caption, status] = content.components;
  assert.equal(heading.text, 'Résistance · Gare Routière · Ty Nevez');
  assert.equal(caption.text, 'QUB');
  assert.equal(status.items[0].icon, 'map-pin');
  assert.equal(status.items[0].value, 'lu à 17:46');
  // The bus station: the coaches BreizhGo, beyond the hour as a time.
  const station = status.items.findIndex((item) => item.label === 'Gare Routière');
  assert.deepEqual(
    status.items.slice(station, station + 3).map((item) => [item.label, item.value]),
    [
      ['Gare Routière', 'lu à 17:45'],
      ['951 → PLONEIS Centre', '3 min · 20:05'],
      ['943 → QUIMPER Kervao', '8 min · 58 min'],
    ],
  );
  assert.equal(status.items.at(-1).value, 'Aucun passage annoncé');
  assert.ok(status.items.length <= 10);
});

test('traffic widget: states, messages under way and coming, in every language', () => {
  const traffic = parseTraffic({
    alerts: [
      rawAlert(),
      rawAlert({
        id: 'info-city',
        routeIds: ['QCIT'],
        effect: 7,
        header: 'Horaires de Noël',
        description: 'Le samedi 19 décembre, QUB City circule jusqu’à 21 h.',
        url: 'https://www.qub.bzh/deviation/info.pdf',
      }),
      rawAlert({
        id: 'stangala',
        routeIds: ['3'],
        header: 'TR/L3/Dev/ CODE',
        description:
          'Travaux route du Stangala : la ligne 3 est déviée. Arrêts non desservis : Kerelan et Le Vallon.',
        periods: [{ start: NOW / 1000 + 2 * 86400, end: NOW / 1000 + 2 * 86400 + 5 * 3600 }],
      }),
      rawAlert({
        id: 'langolen',
        routeIds: ['17'],
        effect: 1,
        header: 'Travaux Langolen - ligne 17',
        description: 'La ligne 17 est interrompue entre Briec et Langolen.',
        periods: [{ start: 1789354800, end: 1798747200 }],
      }),
    ],
  });
  const lines = [
    line('A', 'A'),
    line('QCIT', 'QUB City'),
    line('3', '3'),
    line('17', '17'),
    line('B', 'B'),
  ].map((entry) => ({ line: entry, traffic: lineTraffic(traffic, entry.id, NOW) }));
  for (const language of LANGUAGES) {
    const content = buildTrafficWidget({ lines, readAt: NOW, language, now: NOW, timeZone: TZ });
    assertValid(content, language);
  }
  const fr = buildTrafficWidget({ lines, readAt: NOW, language: 'fr', now: NOW, timeZone: TZ });
  const [heading, status, cards, caption] = fr.components;
  assert.equal(heading.text, 'Trafic QUB');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value, item.color]),
    [
      ['Ligne A', 'Trafic perturbé', 'warning'],
      ['QUB City', 'Info trafic', 'info'],
      ['Ligne 3', 'Trafic normal', 'success'],
      ['Ligne 17', 'Trafic très perturbé', 'danger'],
      ['Ligne B', 'Trafic normal', 'success'],
    ],
  );
  // Under way, the heaviest first, then the coming ones, with their period.
  assert.deepEqual(
    cards.items.map((item) => [item.title, item.badge.text, item.subtitle]),
    [
      ['Travaux Langolen - ligne 17', 'Ligne 17', 'Forte perturbation · 14/09 05:00 → 31/12 21:00'],
      ['Travaux rue de Brest - ligne A', 'Ligne A', 'Perturbation · 16:46 → 20:46'],
      ['Horaires de Noël', 'QUB City', 'Information · 16:46 → 20:46'],
      [
        'Travaux route du Stangala : la ligne 3 est déviée.',
        'Ligne 3',
        'À venir · 07/12 17:46 → 07/12 22:46',
      ],
    ],
  );
  assert.match(cards.items[1].description, /non desservis/);
  assert.doesNotMatch(cards.items[1].description, /Merci|⛔/);
  assert.equal(cards.items[2].links[0].url, 'https://www.qub.bzh/deviation/info.pdf');
  assert.equal(caption.text, 'QUB · mis à jour à 17:46');
  // Nothing to say.
  const calm = buildTrafficWidget({
    lines: [lines[4]],
    readAt: NOW,
    language: 'es',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(calm, 'calm');
  assert.equal(
    calm.components[2].text,
    'Ningún aviso de tráfico para estas líneas. QUB · actualizado a las 17:46.',
  );
});

test('messages and settings', () => {
  assertValid(messageContent('Hello'), 'message');
  assert.equal(readCount(undefined, BOARD_COUNT), BOARD_COUNT.default);
  assert.equal(readCount('99', BOARD_COUNT), BOARD_COUNT.max);
  assert.equal(readCount(0, BOARD_COUNT), BOARD_COUNT.min);
  assert.equal(shortDate(Date.parse('2026-12-31T22:59:00Z'), TZ), '31/12');
  assert.equal(shortDate(null, TZ), '');
  assert.equal(dateText(Date.parse('2026-12-05T15:48:00Z'), NOW, TZ), '16:48');
  assert.equal(dateText(Date.parse('2026-12-04T20:31:00Z'), NOW, TZ), '04/12 21:31');
  assert.equal(dateText(null, NOW, TZ), '');
});
