// Every read or write of the spreadsheet, through the helper script pasted into it.
// The script's address and a private key are kept on this device. Nothing retries by itself.
import { isColor, rowToObject, toStored, today } from './library.js';

export class KeyError extends Error {}
export class ConflictError extends Error {}

const ADDRESS = /^https:\/\/script\.google\.com\/macros\/s\/([\w-]+)\/exec$/;
let connection = null; // { id, key }
try { connection = JSON.parse(localStorage.getItem('connection')); } catch { /* not connected */ }

export const connected = () => Boolean(connection);

export function parseConnection(address, key) {
  const id = address.trim().match(ADDRESS)?.[1];
  if (!id) throw new Error('The address should start with https://script.google.com/macros/s/ and end with /exec.');
  if (!/^[0-9a-f]{32}$/.test(key.trim())) throw new Error("That key doesn't look complete. Copy all 32 characters.");
  return { id, key: key.trim() };
}
export const addressOf = (c) => `https://script.google.com/macros/s/${c.id}/exec`;

/** A link that connects another device. The part after # is never sent to the website. */
export const linkFor = (key) => `${location.origin}${location.pathname}#connect=${connection.id}.${key}`;
export function connectionInLink(hash) {
  const m = hash.match(/^#connect=([\w-]+)\.([0-9a-f]{32})$/);
  return m && { id: m[1], key: m[2] };
}
export const sameConnection = (c) => connection?.id === c.id && connection.key === c.key;
export const useConnection = (c) => { connection = c; };
export const keepConnection = () => localStorage.setItem('connection', JSON.stringify(connection));
export function forgetConnection() {
  connection = null;
  localStorage.removeItem('connection');
}

/* ---------- Requests ---------- */

async function call(action, details = {}) {
  if (!navigator.onLine) throw new Error("You're offline. Changes need a connection.");
  if (!connection) throw new KeyError('Connect this device first.');
  const saving = !['read', 'viewKey', 'lookup'].includes(action);
  const unsure = saving ? ' Refresh to see whether your change was saved.' : '';
  let data;
  try {
    // Plain text with no cookies: a simple request the script can answer from any site.
    const res = await fetch(addressOf(connection), {
      method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(60_000),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...details, action, key: connection.key }),
    });
    data = await res.json();
  } catch (e) {
    if (e.name === 'TimeoutError') throw new Error(`The spreadsheet took too long to answer.${unsure}`);
    throw new Error(`Couldn't reach your spreadsheet's helper script. Check your connection.${unsure}`);
  }
  if (data.error) {
    if (data.kind === 'key') throw new KeyError(data.error);
    if (data.kind === 'conflict') throw new ConflictError(data.error);
    throw new Error(data.error);
  }
  return data;
}

function toBooks(values, tab) {
  const headers = values[0] || [];
  if (headers[0] !== 'Book ID') throw new Error(`"Book ID" must be the first column of the ${tab} tab.`);
  return values.slice(1).map((r) => rowToObject(headers, r)).filter((b) => b['Book ID']);
}

function toColors(rows) {
  if (rows[0]?.[0] !== 'Genre' || rows[0][1] !== 'Color') return {};
  return Object.fromEntries(rows.slice(1).filter((r) => r[0] && isColor(r[1])));
}

// "Not a duplicate" marks share the App Settings tab with the colors, one row per book.
const MARK = 'Not a duplicate: ';
const toDistinct = (rows) => Object.fromEntries(rows.slice(1).filter((r) => r[0]?.startsWith(MARK) && r[1]).map((r) => [r[0].slice(MARK.length), r[1]]));
// So do the covers: an Open Library number, a picture link, or "none" or "missing".
const COVER = 'Cover: ';
const toCovers = (rows) => Object.fromEntries(rows.slice(1).filter((r) => r[0]?.startsWith(COVER) && r[1]).map((r) => [r[0].slice(COVER.length), r[1]]));

export async function readLibrary() {
  const data = await call('read');
  return {
    books: toBooks(data.library, 'Library'), removed: toBooks(data.removed, 'Removed'),
    colors: toColors(data.settings), distinct: toDistinct(data.settings), covers: toCovers(data.settings), canEdit: data.canEdit,
  };
}

/* ---------- Changes ---------- */

const allStored = (fields) => Object.fromEntries(Object.entries(fields).map(([c, v]) => [c, toStored(c, v)]));

export const addBook = (book) => call('add', { book: allStored(book) });
export const updateBook = (before, changes) => call('update', {
  id: before['Book ID'], changes: allStored(changes),
  before: Object.fromEntries(Object.keys(changes).map((c) => [c, before[c]])),
});
export const removeBook = (id) => call('move', { id, date: today() });
export const restoreBook = (id) => call('move', { id, restore: true });
export const saveColors = (changes) => call('colors', { changes });
/** Marks by book ID; null takes a mark away. The helper script saves them the same way as colors. */
export const saveDistinct = (marks) => saveColors(Object.fromEntries(Object.entries(marks).map(([id, key]) => [MARK + id, key])));
/** Covers by book ID, saved the same way. */
export const saveCovers = (covers) => saveColors(Object.fromEntries(Object.entries(covers).map(([id, cover]) => [COVER + id, cover])));
/** Another catalog's own answer about an ISBN, as { status, body } or { noKey }. */
export const lookUp = (source, isbn, isbn10) => call('lookup', { source, isbn, isbn10 });
/** Google Books' answer about a title and an author's last name, in the same form. */
export async function lookUpTitle(title, author) {
  try { return await call('lookup', { source: 'googleTitle', title, author }); } catch (e) {
    // What the script said to this before it could search by title.
    if (/complete ISBN/.test(e.message)) throw new Error('To search by title, paste the new version of the helper script into your spreadsheet and deploy it.');
    throw e;
  }
}
export const viewLink = async () => linkFor((await call('viewKey')).key);
export const editLink = () => linkFor(connection.key);
