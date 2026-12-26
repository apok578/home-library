// Barcode scanning, and looking a book up by ISBN in Open Library (free, no account).
// Only the ISBN is sent. Nothing here changes the library.

/* ---------- ISBNs ---------- */

const check13 = (d) => String((10 - ([...d.slice(0, 12)].reduce((n, c, i) => n + c * (i % 2 ? 3 : 1), 0) % 10)) % 10);
const check10 = (d) => {
  const n = (11 - ([...d.slice(0, 9)].reduce((sum, c, i) => sum + c * (10 - i), 0) % 11)) % 11;
  return n === 10 ? 'X' : String(n);
};

/** The 13-digit ISBN in what was typed or scanned, or '' when it isn't a valid one. */
export function toIsbn13(text) {
  const d = String(text ?? '').toUpperCase().replace(/[^\dX]/g, '');
  const m = d.match(/^(97[89]\d{10})(?:\d{2}|\d{5})?$/); // some scanners add the small price barcode
  if (m) return check13(m[1]) === m[1][12] ? m[1] : '';
  if (!/^\d{9}[\dX]$/.test(d) || check10(d) !== d[9]) return '';
  const start = `978${d.slice(0, 9)}`;
  return start + check13(start);
}
export const toIsbn10 = (isbn) => (isbn.startsWith('978') ? isbn.slice(3, 12) + check10(isbn.slice(3, 12)) : '');

/** Books already in the library with this ISBN, in any of the three ISBN fields. */
export function booksWithIsbn(books, isbn) {
  // Number cells drop the leading zeros of older ISBNs, so put them back before comparing.
  const same = (v) => v && (toIsbn13(v) === isbn || (/^\d{5,8}[\dX]$/i.test(v) && toIsbn13(v.padStart(10, '0')) === isbn));
  return books.filter((b) => same(b['ISBN-13']) || same(b.ISBN) || same(b['ISBN-10']));
}

/* ---------- Looking up a book ---------- */

const API = 'https://openlibrary.org';
export async function get(path, seconds) {
  const res = await fetch(API + path, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(seconds * 1000) });
  if (!res.ok) throw new Error(`Open Library returned error ${res.status}`);
  return res.json();
}

/** "October 1, 1991" becomes 1991-10-01, like the rest of the library. Without a day, keep the year. */
export function publishDate(text) {
  const s = String(text ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const year = s.match(/(?<!\d)(1[4-9]|20)\d{2}(?!\d)/)?.[0] || '';
  const m = s.match(/^([a-z]{3})[a-z]*\.? (\d{1,2}),? \d{4}$/i) || s.match(/^(\d{1,2}) ([a-z]{3})[a-z]*\.?,? \d{4}$/i)?.map((v, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : v));
  const month = m ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[1].toLowerCase()) : -1;
  if (!year || month < 0 || month % 3) return year;
  return `${year}-${String(month / 3 + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

/** Fill Genre and Sub-Genre only from ones the library already uses, and only when there is no doubt. */
export function suggestGenre(subjects, books) {
  const wanted = new Set(subjects.map((s) => s.trim().toLowerCase()));
  const matches = (column, from) => [...new Set(from.map((b) => b[column]))].filter((v) => v && wanted.has(v.toLowerCase()));
  const genres = matches('Genre', books);
  const genre = genres.length === 1 ? genres[0] : '';
  const subs = genre ? matches('Sub-Genre', books.filter((b) => b.Genre === genre)) : [];
  return { genre, sub: subs.length === 1 ? subs[0] : '', choices: genres.length > 1 ? genres : [] };
}

/** Details for an ISBN as { fields, choices }, or null when Open Library doesn't have the book. */
export async function lookUp(isbn, books) {
  const isbn10 = toIsbn10(isbn);
  const query = `/api/books?bibkeys=ISBN:${isbn}${isbn10 && `,ISBN:${isbn10}`}&format=json&jscmd=`;
  const [data, more, search] = await Promise.all([
    get(`${query}data`, 20),
    get(`${query}details`, 20).catch(() => ({})),
    get(`/search.json?q=isbn:${isbn}&fields=key,title,author_name,subject`, 20).catch(() => ({})),
  ]);
  // The search covers every edition of a book, so it often knows an author this edition's record lacks.
  const general = search.docs?.find((d) => d.author_name?.length) || search.docs?.[0] || {};
  const found = data[`ISBN:${isbn}`] || data[`ISBN:${isbn10}`] || { title: general.title };
  if (!found.title) return null;
  const details = (more[`ISBN:${isbn}`] || more[`ISBN:${isbn10}`])?.details || {};

  let about = details.description;
  for (const work of new Set([details.works?.[0]?.key, general.key])) {
    if (!about && /^\/works\/OL\d+W$/.test(work)) about = (await get(`${work}.json`, 6).catch(() => ({}))).description;
  }

  const names = (list) => (list || []).map((x) => x?.name ?? x).filter((x) => typeof x === 'string');
  const { genre, sub, choices } = suggestGenre([...names(found.subjects), ...names(details.subjects), ...names(general.subject)], books);
  const publisher = names(found.publishers)[0] || '';
  const date = publishDate(found.publish_date);
  const fields = {
    Title: [found.title, found.subtitle].filter(Boolean).join(': '),
    'Author(s)': (names(found.authors).length ? names(found.authors) : names(general.author_name)).join(', '),
    Genre: genre, 'Sub-Genre': sub, Publisher: publisher, 'Publish Date': date,
    'Page Count': found.number_of_pages > 0 ? String(found.number_of_pages) : '',
    ISBN: isbn, 'ISBN-13': isbn, 'ISBN-10': isbn10,
    'Edition Notes': [publisher, date.slice(0, 4), details.physical_format, details.edition_name].filter(Boolean).join(', '),
    Description: String(about?.value ?? about ?? '').replace(/\r\n?/g, '\n').trim(),
    'Source URL': /^\/books\/OL\d+M$/.test(found.key) ? API + found.key : '',
  };
  return { fields, choices };
}

/* ---------- Camera ---------- */

/** True when this browser can read book barcodes itself, as Chrome on Android does. */
export async function canScan() {
  try {
    return Boolean(navigator.mediaDevices?.getUserMedia) && (await window.BarcodeDetector?.getSupportedFormats())?.includes('ean_13') === true;
  } catch { return false; }
}

let session = 0;
let stream = null;
export function stopCamera(video) {
  session++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}

/** Show the back camera and call onBarcode with each barcode, once it reads the same twice running. */
export async function startCamera(video, onBarcode) {
  stopCamera(video);
  const mine = session;
  const opened = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  if (mine !== session) { opened.getTracks().forEach((t) => t.stop()); return; } // closed while waiting for permission
  stream = opened;
  video.srcObject = stream;
  await video.play();
  const detector = new BarcodeDetector({ formats: ['ean_13'] });
  let last = '';
  while (mine === session) {
    const codes = video.readyState >= 2 ? await detector.detect(video).catch(() => []) : [];
    if (mine !== session) return;
    const code = (codes.find((c) => toIsbn13(c.rawValue)) || codes[0])?.rawValue || '';
    if (code && code === last) onBarcode(code);
    if (code) last = code;
    await new Promise((r) => setTimeout(r, 150));
  }
}
