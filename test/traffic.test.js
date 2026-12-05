import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  plainText,
  titleOf,
  linkOf,
  readableHeader,
  alertState,
  messageOf,
  parseTraffic,
  messageAt,
  lineTraffic,
  seriousMessages,
} from '../src/traffic.js';
import { decodeFeed } from '../src/gtfs-rt.js';
import { ALERTS, NOW, rawAlert } from './helpers/fixtures.js';

const HOUR = 3600;
const now = NOW / 1000;

test('texts: plain, a title, a link', () => {
  assert.equal(plainText(' Ligne 6 <br/>déviée\r\n\n  ce soir '), 'Ligne 6\ndéviée\nce soir');
  // The pictograms opening the lines, and the closing thanks, are dropped.
  assert.equal(
    plainText(
      'Ligne 3 déviée.\n\n🚧 La route du Stangala est fermée.\n⛔️Arrêts non desservis : Kerelan\n📆 Mercredi\n🙏 Merci de votre compréhension.',
    ),
    'Ligne 3 déviée.\nLa route du Stangala est fermée.\nArrêts non desservis : Kerelan\nMercredi',
  );
  assert.equal(
    titleOf('', 'La ligne 3 est déviée dans les deux sens. Arrêts non desservis…'),
    'La ligne 3 est déviée dans les deux sens.',
  );
  assert.equal(
    linkOf('https://www.qub.bzh/deviation/a b.pdf'),
    'https://www.qub.bzh/deviation/a%20b.pdf',
  );
  assert.equal(linkOf('http://insecure.fr'), '');
  // A header that reads as an internal code gives way to the text; dates do not.
  assert.equal(readableHeader('    TR/L17/Dev/ TRL17Dev- 17DEV  2 SENSRUGBY'), false);
  assert.equal(readableHeader('QUB CITY - service réduit le 05/12 après-midi'), true);
  assert.equal(readableHeader('Ligne 3 - travaux 09/12'), true);
});

test('the weight of an alert: its effect, its severity, else its words', () => {
  const state = (fields, text = '') => alertState(rawAlert(fields), text);
  assert.equal(state({ effect: 1 }), 'major');
  assert.equal(state({ effect: 4 }), 'disrupted');
  assert.equal(state({ effect: 6 }), 'info');
  assert.equal(state({ severity: 4 }), 'major');
  // A line closed is major whatever its effect.
  assert.equal(state({ effect: 2 }, 'La ligne 17 est interrompue.'), 'major');
  assert.equal(state({ effect: 2 }, 'Service réduit l’après-midi.'), 'disrupted');
  // QUB says MODIFIED_SERVICE for works leaving stops unserved.
  assert.equal(state({ effect: 6 }, 'Arrêts non desservis : Langolen Bourg.'), 'disrupted');
  assert.equal(state({ effect: 6 }, 'Horaires avancés de 10 minutes.'), 'info');
  assert.equal(state({ effect: 5 }, 'Aucun bus ce soir.'), 'info');
  assert.equal(state({}, 'Aucun bus entre Quimper et Briec.'), 'major');
  assert.equal(state({}, 'La ligne A est déviée.'), 'disrupted');
  assert.equal(state({}, 'Arrêts non desservis dans les 2 sens.'), 'disrupted');
  assert.equal(state({}, 'Nouvel arrêt Place Médard.'), 'info');
});

test('the real alerts of QUB: works, diversions, a reduced service', () => {
  const traffic = parseTraffic(decodeFeed(ALERTS));
  assert.equal(traffic.messages.length, 6);
  assert.deepEqual(
    traffic.messages.find((message) => message.lineIds.includes('P172')),
    {
      id: '71115943-53bc-4921-ad21-6b6d3b940f9b',
      lineIds: ['P172'],
      // MODIFIED_SERVICE, but stops are not served.
      state: 'disrupted',
      title: 'Travaux Langolen - ligne P172',
      text:
        "A partir du lundi 21 septembre et jusqu'à nouvel ordre, des travaux ont lieu sur la commune de Langolen\n" +
        'La rue du Coissant est fermée à la circulation des bus\n' +
        'Arrêts non desservis : Hameau de Kerfaen (dans les 2 sens), Ty Nevez Kerbiriou vers Langolen et Langolen Bourg\n' +
        "Nous invitons les voyageurs à se reporter à l'arrêt Le Croissant et à l'arrêt provisoire situé rue Amiral de la Grandière (pour Langolen Bourg)\n" +
        "De plus, les horaires de passage sont avancés le matin de 10 minutes par rapport aux horaires habituels pour permettre une arrivée à l'heure aux collèges de Briec",
      url: 'https://www.qub.bzh/deviation/e7ccd49b-86c6-4fb5-a98b-e53e286262b8.pdf',
      periods: [{ start: 1789966800000, end: 1798747200000 }],
      hours: '',
    },
  );
  // Two messages on QUB City: the reduced service of this afternoon first.
  const city = lineTraffic(traffic, 'QCIT', NOW);
  assert.deepEqual([city.state, city.since], ['disrupted', 1796477040000]);
  assert.deepEqual(
    city.messages.map((message) => message.title),
    ['QUB CITY - service réduit le 05/12 après-midi', "Changement d'itinéraire ligne QUB City."],
  );
  assert.equal(lineTraffic(traffic, '11', NOW).state, 'disrupted');
  assert.equal(lineTraffic(traffic, 'P110', NOW).state, 'disrupted');
  // The works of the 3 on Wednesday 9 are more than three days away: neither
  // under way nor coming; on Monday they are coming, on Wednesday under way.
  assert.deepEqual(lineTraffic(traffic, '3', NOW), {
    state: 'normal',
    since: null,
    messages: [],
    upcoming: [],
  });
  const monday = lineTraffic(traffic, '3', Date.parse('2026-12-07T10:00:00+01:00'));
  assert.deepEqual(
    [monday.state, monday.upcoming.map((message) => message.title)],
    ['normal', ['Ligne 3 - travaux 09/12']],
  );
  const wednesday = lineTraffic(traffic, '3', Date.parse('2026-12-09T10:00:00+01:00'));
  assert.equal(wednesday.state, 'disrupted');
  assert.equal(lineTraffic(traffic, 'A', NOW).state, 'normal');
});

test('a platform alert concerns the lines calling there', () => {
  const message = messageOf(rawAlert({ routeIds: [], stopIds: ['qmpgrou4'] }), (stopId) =>
    stopId === 'qmpgrou4' ? ['943', '951', '953'] : [],
  );
  assert.deepEqual(message.lineIds, ['943', '951', '953']);
  // No line at all: dropped.
  assert.deepEqual(parseTraffic({ alerts: [rawAlert({ routeIds: [] })] }).messages, []);
});

test('periods: under way, coming, over; the state of a line', () => {
  const base = messageOf(rawAlert());
  assert.equal(messageAt(base, NOW).coming, false);
  assert.equal(messageAt({ ...base, periods: [] }, NOW).start, null);
  assert.equal(
    messageAt(
      { ...base, periods: [{ start: (now - 5 * HOUR) * 1000, end: (now - HOUR) * 1000 }] },
      NOW,
    ),
    null,
  );
  const traffic = parseTraffic({
    alerts: [
      rawAlert({ id: 'detour' }),
      rawAlert({ id: 'cut', effect: 1, periods: [{ start: now - 600, end: null }] }),
      rawAlert({
        id: 'soon',
        header: 'Marché de Noël',
        description: 'Desserte renforcée.',
        periods: [{ start: now + 24 * HOUR, end: now + 28 * HOUR }],
      }),
      rawAlert({ id: 'later', periods: [{ start: now + 5 * 24 * HOUR, end: null }] }),
    ],
  });
  const line = lineTraffic(traffic, 'A', NOW);
  assert.equal(line.state, 'major');
  assert.equal(line.since, NOW - 600000);
  assert.deepEqual(
    line.messages.map((m) => m.id),
    ['cut', 'detour'],
  );
  assert.deepEqual(
    line.upcoming.map((m) => m.id),
    ['soon'],
  );
  assert.equal(seriousMessages(line).length, 2);
  assert.equal(lineTraffic(traffic, 'B', NOW).state, 'normal');
  assert.equal(lineTraffic(null, '1', NOW).state, 'unknown');
  const info = parseTraffic({
    alerts: [rawAlert({ effect: 6, header: 'Nouvel arrêt', description: 'Arrêt provisoire.' })],
  });
  assert.deepEqual(
    [lineTraffic(info, 'A', NOW).state, lineTraffic(info, 'A', NOW).since],
    ['info', null],
  );
});
