// Google sign-in and every read or write of the spreadsheet.
// Writes only ever touch the "Library", "Removed" and "App Settings" tabs. Nothing retries by itself.
import { COLUMNS, REMOVED_COLUMNS, isColor, rowToObject, toStored, today } from './library.js';

const API = 'https://sheets.googleapis.com/v4/spreadsheets/';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
export const LIBRARY = 'Library';
export const REMOVED = 'Removed';
export const SETTINGS = 'App Settings';

export class SignInError extends Error {}
export class ConflictError extends Error {}

let sheetId = '';
let clientId = '';
let tokenClient = null;
let token = null;
try { token = JSON.parse(sessionStorage.getItem('token')); } catch { /* start signed out */ }

export function configure(options) {
  sheetId = options.sheetId;
  clientId = options.clientId;
}

/* ---------- Sign-in ---------- */

export const signedIn = () => Boolean(token && token.expires > Date.now() + 60_000);

export function setToken(value, seconds) {
  token = value ? { value, expires: Date.now() + seconds * 1000 } : null;
  if (token) sessionStorage.setItem('token', JSON.stringify(token));
  else sessionStorage.removeItem('token');
}

/** Load Google's script early so the sign-in window opens straight from a tap. */
export function loadGoogle() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve;
    s.onerror = () => { s.remove(); reject(new SignInError("Couldn't reach Google sign-in. Check your connection.")); };
    document.head.append(s);
  });
}

export async function signIn() {
  if (signedIn()) return;
  if (!window.google?.accounts?.oauth2) await loadGoogle();
  await new Promise((resolve, reject) => {
    tokenClient ??= google.accounts.oauth2.initTokenClient({ client_id: clientId, scope: SCOPE, callback: () => {} });
    tokenClient.callback = (r) => {
      if (r.error) return reject(new SignInError(r.error_description || 'Google sign-in was declined.'));
      if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
        return reject(new SignInError('The app needs the Google Sheets permission. Sign in again and tick that box.'));
      }
      setToken(r.access_token, Number(r.expires_in));
      resolve();
    };
    tokenClient.error_callback = (e) => reject(new SignInError(
      e.type === 'popup_failed_to_open'
        ? 'The browser blocked the sign-in window. Allow pop-ups for this app and try again.'
        : 'Sign-in was closed before it finished.'));
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

/* ---------- Requests ---------- */

async function call(path, body) {
  if (!navigator.onLine) throw new Error("You're offline. Changes need a connection.");
  if (!signedIn()) throw new SignInError('Sign in to Google to continue.');
  let res;
  try {
    res = await fetch(API + encodeURIComponent(sheetId) + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token.value}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Couldn't reach Google Sheets. Check your connection.");
  }
  if (res.status === 401) { setToken(null); throw new SignInError('Your Google sign-in expired. Sign in again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 403) throw new Error(`Google refused access: ${data.error?.message || 'no permission for this sheet'}`);
    if (res.status === 404) throw new Error('Spreadsheet not found. Check the link and the Google account you used.');
    if (res.status === 429) throw new Error('Google Sheets is busy. Wait a minute, then try again.');
    throw new Error(data.error?.message || `Google Sheets returned error ${res.status}.`);
  }
  return data;
}

const quote = (tab) => `'${tab.replace(/'/g, "''")}'`;

async function readRanges(...ranges) {
  const q = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const data = await call(`/values:batchGet?${q}&majorDimension=ROWS`);
  return data.valueRanges.map((v) => v.values || []);
}

export async function readTabs() {
  const data = await call('?fields=properties.title,sheets.properties(sheetId,title)');
  return {
    title: data.properties.title,
    tabs: Object.fromEntries(data.sheets.map((s) => [s.properties.title, s.properties.sheetId])),
  };
}

export const readSourceTabs = () => readRanges(quote('All Books'), quote('eBooks'));

function toBooks(values, tab) {
  const headers = values[0] || [];
  if (headers[0] !== 'Book ID') throw new Error(`"Book ID" must be the first column of the ${tab} tab.`);
  return values.slice(1).map((r) => rowToObject(headers, r)).filter((b) => b['Book ID']);
}

export async function readLibrary() {
  const { tabs } = await readTabs();
  const [lib, removed, settings] = await readRanges(LIBRARY, REMOVED, ...(SETTINGS in tabs ? [quote(SETTINGS)] : []));
  return { books: toBooks(lib, LIBRARY), removed: toBooks(removed, REMOVED), colors: toColors(settings) };
}

/* ---------- Genre colors, shared by every device ---------- */

const isColorTab = (rows) => rows?.[0]?.[0] === 'Genre' && rows[0][1] === 'Color';
function toColors(rows) {
  if (!isColorTab(rows)) return {};
  return Object.fromEntries(rows.slice(1).filter((r) => r[0] && isColor(r[1])));
}

/** Save changed colors only, so another device's choices survive. null returns a genre to its default. */
export async function saveColors(changes) {
  const { tabs } = await readTabs();
  const exists = SETTINGS in tabs;
  const [rows = []] = exists ? await readRanges(quote(SETTINGS)) : [];
  if (rows.length && !isColorTab(rows)) throw new Error('The App Settings tab must have Genre and Color as its headings.');
  const colors = new Map(Object.entries(toColors(rows)));
  for (const [genre, color] of Object.entries(changes)) {
    if (color) colors.set(genre, color); else colors.delete(genre);
  }
  const out = [['Genre', 'Color'], ...colors];
  while (out.length < rows.length) out.push(['', '']);
  let id = tabs[SETTINGS];
  while (id === undefined || (!exists && Object.values(tabs).includes(id))) id = 1 + Math.floor(Math.random() * 2_000_000_000);
  await call(':batchUpdate', { requests: [
    ...(exists ? [] : [{ addSheet: { properties: { sheetId: id, title: SETTINGS, gridProperties: { rowCount: 200, columnCount: 2, frozenRowCount: 1 } } } }]),
    { updateCells: { start: { sheetId: id, rowIndex: 0, columnIndex: 0 }, fields: 'userEnteredValue',
      rows: out.map((r) => ({ values: r.map((v) => (v ? { userEnteredValue: { stringValue: v } } : {})) })) } },
  ] });
}

/* ---------- First-time setup ---------- */

const cell = (column, value) => {
  const v = toStored(column, value);
  if (v === '') return {};
  return { userEnteredValue: typeof v === 'number' ? { numberValue: v } : { stringValue: v } };
};
const cells = (headers, book) => ({ values: headers.map((h) => cell(h, book[h])) });

/** Create both tabs and fill the library in one all-or-nothing request. */
export async function createLibrary(books) {
  const { tabs } = await readTabs();
  if (LIBRARY in tabs || REMOVED in tabs) {
    throw new Error('This spreadsheet already has a Library or Removed tab, so nothing was changed.');
  }
  const used = new Set(Object.values(tabs));
  const freeId = () => {
    let id;
    do { id = 1 + Math.floor(Math.random() * 2_000_000_000); } while (used.has(id));
    used.add(id);
    return id;
  };
  const make = (title, headers, rows, rowCount) => {
    const id = freeId();
    return [
      { addSheet: { properties: { sheetId: id, title, gridProperties: { rowCount, columnCount: headers.length, frozenRowCount: 1 } } } },
      { updateCells: { start: { sheetId: id, rowIndex: 0, columnIndex: 0 }, fields: 'userEnteredValue',
        rows: [{ values: headers.map((h) => ({ userEnteredValue: { stringValue: h } })) }, ...rows.map((b) => cells(headers, b))] } },
      { repeatCell: { range: { sheetId: id }, cell: { userEnteredFormat: { wrapStrategy: 'CLIP' } }, fields: 'userEnteredFormat.wrapStrategy' } },
      { repeatCell: { range: { sheetId: id, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
    ];
  };
  await call(':batchUpdate', { requests: [
    ...make(LIBRARY, COLUMNS, books, books.length + 50),
    ...make(REMOVED, REMOVED_COLUMNS, [], 50),
  ] });
}

/* ---------- Changes ---------- */

const letter = (i) => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

/** Find a book's current row by its ID, so edits made in the sheet can't misdirect a write. */
async function locate(tab, id) {
  const [head, ids] = await readRanges(`${quote(tab)}!1:1`, `${quote(tab)}!A:A`);
  const headers = head[0] || [];
  if (headers[0] !== 'Book ID') throw new Error(`"Book ID" must be the first column of the ${tab} tab.`);
  const index = ids.findIndex((r) => r[0] === id);
  if (index < 1) return { headers, index: -1 };
  const [row] = await readRanges(`${quote(tab)}!${index + 1}:${index + 1}`);
  const book = rowToObject(headers, row[0] || []);
  if (book['Book ID'] !== id) throw new ConflictError('The sheet changed while saving. Refresh and try again.');
  return { headers, index, book };
}

export async function addBook(book) {
  const found = await locate(LIBRARY, book['Book ID']);
  if (found.index > 0) return; // an earlier attempt did reach the sheet
  await call(`/values/${encodeURIComponent(quote(LIBRARY) + '!A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    values: [found.headers.map((h) => toStored(h, book[h]))],
  });
}

const same = (column, a, b) => String(toStored(column, a)) === String(toStored(column, b));

export async function updateBook(before, changes) {
  const found = await locate(LIBRARY, before['Book ID']);
  if (found.index < 0) throw new ConflictError('This book was removed on another device.');
  for (const c of Object.keys(changes)) {
    if (!found.headers.includes(c)) throw new Error(`The Library tab no longer has a "${c}" column.`);
    if (!same(c, found.book[c], before[c]) && !same(c, found.book[c], changes[c])) {
      throw new ConflictError(`"${c}" was changed on another device. Your edit wasn't saved.`);
    }
  }
  await call('/values:batchUpdate', {
    valueInputOption: 'RAW',
    data: Object.entries(changes).map(([c, v]) => ({
      range: `${quote(LIBRARY)}!${letter(found.headers.indexOf(c))}${found.index + 1}`,
      values: [[toStored(c, v)]],
    })),
  });
}

/** Copy the row to the other tab and delete the original in one all-or-nothing request. */
async function move(id, from, to) {
  const { tabs } = await readTabs();
  const source = await locate(from, id);
  if (source.index < 0) throw new ConflictError('This book was already moved on another device.');
  const target = await locate(to, id);
  const lost = source.headers.filter((h) => h && h !== 'Removed On' && source.book[h] && !target.headers.includes(h));
  if (lost.length) throw new Error(`The ${to} tab is missing these columns: ${lost.join(', ')}.`);
  const book = { ...source.book, 'Removed On': today() };
  await call(':batchUpdate', { requests: [
    ...(target.index > 0 ? [] : [{ appendCells: { sheetId: tabs[to], fields: 'userEnteredValue', rows: [cells(target.headers, book)] } }]),
    // Sheets refuses to delete the last unfrozen row, so keep a spare.
    { appendDimension: { sheetId: tabs[from], dimension: 'ROWS', length: 1 } },
    { deleteDimension: { range: { sheetId: tabs[from], dimension: 'ROWS', startIndex: source.index, endIndex: source.index + 1 } } },
  ] });
}
export const removeBook = (id) => move(id, LIBRARY, REMOVED);
export const restoreBook = (id) => move(id, REMOVED, LIBRARY);
