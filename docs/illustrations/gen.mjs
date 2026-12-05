// Builds the widget contents of the illustrations with the integration's own
// code: node gen.mjs <repo> <out.json> (run by render.sh)
//
// The two widgets on a real Saturday evening in Quimper: the open data of
// QUB read on 2026-12-05 at 17:46 and kept in test/fixtures (the GTFS of
// Résistance, the trip updates and the 6 alerts of that minute) go through
// the real code (src/gtfs.js, src/departures.js, src/traffic.js) and the real
// widget builders (src/widgets.js). One thing is added to show what the
// departures widget does: the second B towards Gourvily is marked cancelled
// (no trip was cancelled at Résistance that evening). The traffic widget
// shows the real alerts: the reduced service and the diversion of QUB City,
// the works of Plonéis (11) and of Langolen (17), the lines A, B and 3
// without an alert.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const load = (path) => import(pathToFileURL(`${repo}/${path}`).href);
const { buildDeparturesWidget, buildTrafficWidget } = await load('src/widgets.js');
const { parseTraffic, lineTraffic } = await load('src/traffic.js');
const { LANGUAGES } = await load('src/i18n.js');
const { NOW, TZ, fixturePassages, ALERTS } = await load('test/helpers/fixtures.js');
const { decodeFeed } = await load('src/gtfs-rt.js');
const manifest = JSON.parse(readFileSync(`${repo}/gladys-assistant-integration.json`, 'utf8'));

const passages = await fixturePassages('Résistance');
// The second B towards Gourvily cancelled (added, see above).
const gourvily = passages.filter((p) => p.line === 'B' && p.destination === 'Gourvily');
gourvily[1].cancelled = true;
const traffic = parseTraffic(decodeFeed(ALERTS));
const LINES = [
  { id: 'QCIT', name: 'QUB City', mode: 'bus' },
  { id: 'A', name: 'A', mode: 'bus' },
  { id: 'B', name: 'B', mode: 'bus' },
  { id: '3', name: '3', mode: 'bus' },
  { id: '11', name: '11', mode: 'bus' },
  { id: '17', name: '17', mode: 'bus' },
];
const lines = LINES.map((line) => ({ line, traffic: lineTraffic(traffic, line.id, NOW) }));

const contents = {};
for (const language of LANGUAGES) {
  contents[language] = {
    departures: buildDeparturesWidget({
      title: 'Résistance',
      passages,
      readAt: NOW,
      count: 8,
      language,
      now: NOW,
      timeZone: TZ,
    }),
    traffic: buildTrafficWidget({
      lines,
      readAt: NOW - 2 * 60 * 1000,
      language,
      now: NOW,
      timeZone: TZ,
    }),
  };
}
const widgets = Object.fromEntries(
  manifest.widgets.map((w) => [w.key, { icon: w.icon, label: w.label }]),
);
writeFileSync(out, JSON.stringify({ now: NOW, widgets, contents }));
