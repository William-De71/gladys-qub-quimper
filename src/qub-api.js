// -----------------------------------------------------------------------------
// HTTP client of the open data of QUB, the buses of Quimper Bretagne
// Occidentale (operated by RATP Dev):
// https://transport.data.gouv.fr/datasets/horaires-theoriques-et-du-reseau-de-transports-qub-transports-urbains-de-quimper-bretagne-occidentale
// No key, Open Database License (ODbL). Three sources:
//   GTFS_URL          the timetable (2 MB zip, published every few weeks),
//                     through the stable link of data.gouv.fr (a redirection
//                     to the current file): read with If-Modified-Since (304
//                     when unchanged), at most daily;
//   TRIP_UPDATES_URL  GTFS-RT trip updates of the whole network (about
//                     150 KB, RATP Dev): ONE request for every followed stop;
//   ALERTS_URL        GTFS-RT service alerts of the network (traffic
//                     messages, the notify platform of RATP Dev).
// The vehicle positions are not used.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { decodeFeed } from './gtfs-rt.js';

const GTFS_URL =
  process.env.QUB_GTFS_URL ||
  'https://www.data.gouv.fr/api/1/datasets/r/95530333-7002-401d-9d64-2829496d1c36';
const TRIP_UPDATES_URL =
  process.env.QUB_TRIP_UPDATES_URL ||
  'https://feed-qub-quimper.ratpdev.com/GTFS-RT_tripUpdate/gtfs-rt.bin';
const ALERTS_URL =
  process.env.QUB_ALERTS_URL ||
  'https://notify.ratpdev.com/api/networks/RD%20QUIMPER/alerts/gtfsrt';
const TIMEOUT_MS = 20000;
const GTFS_TIMEOUT_MS = 120000;
// The zip is about 2 MB: anything far bigger is not the timetable.
const GTFS_MAX_BYTES = 64 * 1024 * 1024;
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const USER_AGENT = `gladys-qub-quimper/${version} (+https://github.com/William-De71/gladys-qub-quimper)`;

const ENDPOINTS = {
  GTFS: 'gtfs',
  TRIP_UPDATES: 'trip_updates',
  ALERTS: 'alerts',
};

class QubError extends Error {
  /**
   * @param {string} kind - `busy`, `unreachable` or `invalid`.
   * @param {string} message - The detail.
   * @param {object} [extra] - `{ status }`.
   */
  constructor(kind, message, { status = null } = {}) {
    super(message);
    this.name = 'QubError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * @description A client of the open data of the QUB.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetch] - The fetch function (tests).
 * @param {Function} [options.now] - `() => number` in ms.
 * @param {string} [options.gtfsUrl] - The timetable (tests, end-to-end runs).
 * @param {string} [options.tripUpdatesUrl] - The trip updates (same).
 * @param {string} [options.alertsUrl] - The service alerts (same).
 * @returns {object} The methods, and `requests` for the diagnostic.
 */
function createQubClient({
  fetch: fetchFn = globalThis.fetch,
  now = () => Date.now(),
  gtfsUrl = GTFS_URL,
  tripUpdatesUrl = TRIP_UPDATES_URL,
  alertsUrl = ALERTS_URL,
} = {}) {
  // Requests made, per endpoint, for the diagnostic.
  const requests = { total: 0, byEndpoint: {}, failed: 0, notModified: 0, last: null };

  /**
   * @description Get a file of the open data.
   * @param {string} endpoint - ENDPOINTS, for the counters.
   * @param {string} url - The URL.
   * @param {object} [options] - `{ headers, timeout }`.
   * @returns {Promise<Response>} The answer (200 or 304).
   */
  async function call(endpoint, url, { headers = {}, timeout = TIMEOUT_MS } = {}) {
    requests.total += 1;
    requests.byEndpoint[endpoint] = (requests.byEndpoint[endpoint] ?? 0) + 1;
    requests.last = now();
    let response;
    try {
      response = await fetchFn(url, {
        headers: { 'user-agent': USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      requests.failed += 1;
      throw new QubError('unreachable', err.cause?.code ?? err.message);
    }
    if (response.status === 304) {
      requests.notModified += 1;
      return response;
    }
    if (!response.ok) {
      requests.failed += 1;
      let kind = 'unreachable';
      if (response.status === 429 || response.status === 503) {
        kind = 'busy';
      } else if (response.status >= 400 && response.status < 500) {
        kind = 'invalid';
      }
      throw new QubError(kind, `${endpoint}: HTTP ${response.status}`, {
        status: response.status,
      });
    }
    return response;
  }

  /**
   * @description The bytes of an answer.
   * @param {string} endpoint - ENDPOINTS.
   * @param {Response} response - The answer.
   * @param {number} [max] - The largest accepted size.
   * @returns {Promise<Buffer>} The bytes.
   */
  async function bytesOf(endpoint, response, max = GTFS_MAX_BYTES) {
    let body;
    try {
      body = Buffer.from(await response.arrayBuffer());
    } catch (err) {
      requests.failed += 1;
      throw new QubError('unreachable', `${endpoint}: ${err.message}`);
    }
    if (body.length > max) {
      requests.failed += 1;
      throw new QubError('invalid', `${endpoint}: ${body.length} bytes`);
    }
    return body;
  }

  /**
   * @description A GTFS-RT feed.
   * @param {string} endpoint - ENDPOINTS.
   * @param {string} url - The URL.
   * @returns {Promise<object>} decodeFeed().
   */
  async function feed(endpoint, url) {
    const response = await call(endpoint, url);
    const body = await bytesOf(endpoint, response, 8 * 1024 * 1024);
    try {
      return decodeFeed(body);
    } catch (err) {
      requests.failed += 1;
      throw new QubError('invalid', `${endpoint}: ${err.message}`);
    }
  }

  return {
    requests,
    /**
     * @description The timetable, when it changed.
     * @param {string} [lastModified] - The Last-Modified of the copy kept.
     * @returns {Promise<{ zip: Buffer, lastModified: string }|null>} The
     * archive, null when unchanged (304).
     */
    gtfs: async (lastModified = '') => {
      const response = await call(ENDPOINTS.GTFS, gtfsUrl, {
        headers: lastModified ? { 'if-modified-since': lastModified } : {},
        timeout: GTFS_TIMEOUT_MS,
      });
      if (response.status === 304) {
        return null;
      }
      const zip = await bytesOf(ENDPOINTS.GTFS, response);
      return { zip, lastModified: response.headers.get('last-modified') ?? '' };
    },
    /**
     * @description The trip updates of the whole network.
     * @returns {Promise<object>} `{ timestamp, tripUpdates }`.
     */
    tripUpdates: () => feed(ENDPOINTS.TRIP_UPDATES, tripUpdatesUrl),
    /**
     * @description The service alerts.
     * @returns {Promise<object>} `{ timestamp, alerts }`.
     */
    alerts: () => feed(ENDPOINTS.ALERTS, alertsUrl),
  };
}

export { GTFS_URL, TRIP_UPDATES_URL, ALERTS_URL, USER_AGENT, ENDPOINTS, QubError, createQubClient };
