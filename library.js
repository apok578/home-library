// Book data rules: columns, import mapping, search, sort, prices, duplicates.
// No page or network code in here.

// Column order of the "Library" tab. "Book ID" must stay first.
export const COLUMNS = [
  'Book ID', 'Format', 'Title', 'Author(s)', 'Genre', 'Sub-Genre',
  'Cover / List Price', 'Market / Resale Price', 'Date Added',
  'Publisher', 'Publish Date', 'Page Count', 'Copies',
  'ISBN', 'ISBN-13', 'ISBN-10', 'Edition Notes', 'Description', 'Notes', 'Tags',
  'Group', 'Collection', 'Status', 'Rating', 'Review', 'Review Date', 'Began', 'Completed',
  'First Name', 'Last Name', 'Photo File', 'Source URL', 'Source Tab', 'Libib ID', 'Item Type',
  'Number of Discs', 'Number of Players', 'Age Group', 'Ensemble', 'Aspect Ratio', 'ESRB',
];
export const REMOVED_COLUMNS = [...COLUMNS, 'Removed On'];

export const MAIN_FIELDS = [
  'Title', 'Author(s)', 'Format', 'Genre', 'Sub-Genre', 'Cover / List Price',
  'Market / Resale Price', 'Date Added', 'ISBN-13', 'Page Count', 'Copies', 'Publisher',
  'Publish Date', 'Notes',
];
export const LONG_FIELDS = ['Description', 'Notes', 'Review', 'Edition Notes'];
export const NUMBER_FIELDS = ['Page Count', 'Copies'];
export const DATE_FIELDS = ['Date Added', 'Began', 'Completed', 'Review Date'];

/** Columns that can be shown or hidden. The title always shows. */
export const VIEW_COLUMNS = COLUMNS.filter((c) => c !== 'Book ID' && c !== 'Title');
// Listed even while empty, because the owner plans to use them.
const KEPT_FIELDS = ['Tags', 'Status', 'Rating', 'Review', 'Review Date', 'Began', 'Completed'];
/** Fields worth listing: the everyday and kept ones, plus any that at least one book uses. */
export const usedFields = (books) => COLUMNS.filter((c) => c !== 'Book ID'
  && (MAIN_FIELDS.includes(c) || KEPT_FIELDS.includes(c) || books.some((b) => b[c])));
export const WIDE_VIEW = ['Author(s)', 'Format', 'Genre', 'Sub-Genre', 'Cover / List Price', 'Market / Resale Price', 'Date Added'];
export const NARROW_VIEW = ['Author(s)', 'Genre', 'Sub-Genre', 'Cover / List Price'];

// Starting spine colors, chosen so the largest genres are easy to tell apart.
const GENRE_COLORS = {
  'Fiction': '#8c2f39', 'Philosophy': '#1f4e79', 'Poetry': '#8a63b8', 'Science Fiction & Fantasy': '#0f8b8d',
  'History': '#a8651e', 'Nonfiction': '#8b9080', 'Biography & Memoir': '#d9a02b', 'Religion & Spirituality': '#4b2e6b',
  'Essays & Criticism': '#cf5a2b', "Children's & Young Adult": '#3fa34d', 'Arts & Literature': '#c2588b',
  'Politics & Society': '#3a3836', 'Psychology & Self-Help': '#5aa9d6', 'Cooking & Food': '#e58a73',
  'Science & Nature': '#24613f', 'Reference & Language': '#6b4a33', 'Travel & Geography': '#9bb83b', 'Drama': '#e0447c',
  'Comics & Graphic Novels': '#f0cb3c', 'Art, Design & Photography': '#b99add', 'Politics & Social Sciences': '#7488b5',
  'Economics & Business': '#5f6b1c', 'Health & Medicine': '#e9a9b0', 'Games & Hobbies': '#35b8a6',
  'Technology & Computing': '#3a3f9b', 'Politics & History': '#8f7f5f', 'Music & Film': '#a83279', 'Travel': '#7ccba3',
  'Home & Garden': '#b9cc9c', 'Graphic Novels & Comics': '#d6b257',
};
const SPARE_COLORS = ['#7b3f61', '#2f6f8f', '#b5732d', '#58795a', '#93506b', '#40608f', '#a08a3c', '#6a5a8c'];

export const isColor = (s) => /^#[0-9a-f]{6}$/i.test(s || '');
export function defaultColor(genre) {
  if (!genre) return '#a59c8d';
  if (Object.hasOwn(GENRE_COLORS, genre)) return GENRE_COLORS[genre];
  let h = 0;
  for (const ch of genre) h = (h * 31 + ch.codePointAt(0)) % 9973;
  return SPARE_COLORS[h % SPARE_COLORS.length];
}

const BOOK_TABS = ['Books', 'Shelf Books', 'Libib Library'];

// Heading in "All Books" -> heading in "Library"
const ALL_BOOKS_MAP = {
  'Source Tab': 'Source Tab', 'Title': 'Title', 'Author(s)': 'Author(s)', 'ISBN': 'ISBN',
  'ISBN-13': 'ISBN-13', 'ISBN-10': 'ISBN-10', 'Cover / List Price': 'Cover / List Price',
  'Market / Resale Price': 'Market / Resale Price', 'Page Count': 'Page Count',
  'Edition Notes': 'Edition Notes', 'Photo File': 'Photo File', 'Source URL': 'Source URL',
  'id': 'Libib ID', 'item_type': 'Item Type', 'first_name': 'First Name', 'last_name': 'Last Name',
  'collection': 'Collection', 'description': 'Description', 'publisher': 'Publisher',
  'publish_date': 'Publish Date', 'group': 'Group', 'tags': 'Tags', 'notes': 'Notes',
  'number_of_discs': 'Number of Discs', 'number_of_players': 'Number of Players',
  'age_group': 'Age Group', 'ensemble': 'Ensemble', 'aspect_ratio': 'Aspect Ratio', 'esrb': 'ESRB',
  'rating': 'Rating', 'review': 'Review', 'review_date': 'Review Date', 'status': 'Status',
  'began': 'Began', 'completed': 'Completed', 'added': 'Date Added', 'copies': 'Copies',
  'Genre': 'Genre', 'Sub-Genre': 'Sub-Genre',
};
const EBOOKS_MAP = {
  'Title': 'Title', 'Author(s)': 'Author(s)', 'Publisher': 'Publisher',
  'Publication Year': 'Publish Date', 'Pages': 'Page Count', 'ISBN-13': 'ISBN-13',
  'Genre': 'Genre', 'Sub-Genre': 'Sub-Genre', 'Source URL': 'Source URL', 'Notes': 'Notes',
};

export const newId = () => crypto.randomUUID();

export function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function blankBook() {
  return Object.fromEntries(COLUMNS.map((c) => [c, '']));
}

export function rowToObject(headers, row) {
  const o = {};
  headers.forEach((h, i) => { if (h) o[h] = row[i] == null ? '' : String(row[i]); });
  return o;
}

/** Value to store in the sheet: real numbers for counts, text for all else. */
export function toStored(column, value) {
  const s = String(value ?? '').trim();
  if (NUMBER_FIELDS.includes(column) && /^\d[\d,]*$/.test(s)) return Number(s.replace(/,/g, ''));
  return s;
}

function mapRows(values, map, tab) {
  const headers = (values[0] || []).map((h) => String(h).trim());
  if (!headers.includes('Title')) throw new Error(`The "${tab}" tab has no Title heading in row 1.`);
  const unknown = headers.filter((h) => h && !map[h]);
  if (unknown.length) throw new Error(`The "${tab}" tab has headings this app doesn't know: ${unknown.join(', ')}.`);
  return values.slice(1).map((row) => {
    const book = blankBook();
    headers.forEach((h, i) => { if (map[h]) book[map[h]] = String(row[i] ?? '').trim(); });
    return book;
  });
}

/** Build the starting library from the "All Books" and "eBooks" tabs. */
export function buildImport(allBooks, eBooks, blankDate) {
  const physical = mapRows(allBooks, ALL_BOOKS_MAP, 'All Books')
    .filter((b) => BOOK_TABS.includes(b['Source Tab']) && b.Title);
  const digital = mapRows(eBooks, EBOOKS_MAP, 'eBooks')
    .filter((b) => b.Title && b.Title !== 'Totals');
  physical.forEach((b) => { b.Format = 'Physical'; });
  digital.forEach((b) => { b.Format = 'eBook'; b['Source Tab'] = 'eBooks'; b.ISBN = b['ISBN-13']; });

  const books = [...physical, ...digital];
  let undated = 0;
  for (const b of books) {
    b['Book ID'] = newId();
    if (!b['Date Added']) { b['Date Added'] = blankDate; undated++; }
    if (!b['ISBN-13'] && isbn13(b.ISBN)) b['ISBN-13'] = isbn13(b.ISBN);
  }
  return { books, physical: physical.length, digital: digital.length, undated };
}

const isbn13 = (s) => {
  const d = String(s || '').replace(/[\s-]/g, '');
  return /^97[89]\d{10}$/.test(d) ? d : '';
};

/** First dollar amount in a price note, or null when there is none. */
export function parsePrice(text) {
  const t = String(text || '').trim();
  const m = t.match(/^~?\s*(\d[\d,]*(?:\.\d+)?)$/)
    || t.match(/\$\s*(\d[\d,]*(?:\.\d+)?|\.\d+)/)
    || t.match(/[£€¥]\s*(\d[\d,]*(?:\.\d+)?|\.\d+)/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

export const fold = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function lastName(book) {
  if (book['Last Name']) return book['Last Name'];
  const first = String(book['Author(s)'] || '').replace(/\(.*?\)/g, '').split(/,|;| and | & /)[0].trim();
  const words = first.split(/\s+/).filter((w) => !/^(jr|sr|ii|iii|iv|phd|md)\.?$/i.test(w));
  return words[words.length - 1] || '';
}

const sortText = (s) => fold(s).replace(/^[^\p{L}\p{N}]+/u, '');
const isoDate = (s) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '');

export const SORTS = {
  title: { label: 'Title', get: (b) => sortText(b.Title), dir: 1 },
  author: { label: 'Author, first name', get: (b) => sortText(b['Author(s)']), dir: 1 },
  authorLast: { label: 'Author, last name', get: (b) => sortText(lastName(b)), dir: 1 },
  cover: { label: 'Cover / list price', get: (b) => parsePrice(b['Cover / List Price']), dir: 1 },
  market: { label: 'Market / resale price', get: (b) => parsePrice(b['Market / Resale Price']), dir: 1 },
  added: { label: 'Date added', get: (b) => isoDate(b['Date Added']), dir: -1 },
};

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Sorted copy. Books with nothing to sort by always go last. */
export function sortBooks(books, key, dir) {
  const { get } = SORTS[key];
  const blank = (v) => v === null || v === '';
  return books
    .map((b) => ({ b, v: get(b), t: sortText(b.Title) }))
    .sort((x, y) => {
      if (blank(x.v) || blank(y.v)) return (blank(x.v) - blank(y.v)) || collator.compare(x.t, y.t);
      const c = typeof x.v === 'number' ? x.v - y.v : collator.compare(x.v, y.v);
      return c * dir || collator.compare(x.t, y.t);
    })
    .map((x) => x.b);
}

/** Every word must appear in the chosen column ('' means any column). */
export function searchBooks(books, column, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return books;
  const isbnLike = /^[\d\s-]{6,}x?$/i.test(query.trim());
  const compact = fold(query).replace(/[\s-]/g, '');
  const columns = column ? [column] : COLUMNS.filter((c) => c !== 'Book ID');
  return books.filter((b) => {
    if (isbnLike && columns.some((c) => c.startsWith('ISBN') && fold(b[c]).replace(/[\s-]/g, '').includes(compact))) return true;
    const text = fold(columns.map((c) => b[c] || '').join('\n'));
    return words.every((w) => text.includes(w));
  });
}

/* Labels that filter the list when clicked */

export const LABEL_FIELDS = ['Author(s)', 'Genre', 'Sub-Genre'];

/** "R. F. Kuang" and "R F Kuang" are the same person; accents and capitals don't matter either. */
const nameKey = (s) => fold(s).replace(/[.\s]+/g, ' ').trim();

/** Cut an author entry into names and the text between them: commas, "(trans.)", "ed." and so on. */
export function authorParts(text) {
  return [...String(text || '').matchAll(/\([^)]*\)?|[,;]\s*|[^,;(]+/g)].flatMap(([piece]) => {
    if (/^[(,;]/.test(piece)) return [{ text: piece }];
    const [, before, name, after] = piece.match(/^(\s*(?:(?:eds?|trans)\.\s+)?)(.*?)(\s*)$/is);
    const isName = /\p{L}/u.test(name) && !/^(et al\.?|na)$/i.test(name);
    return [{ text: before }, { text: name, isName }, { text: after }].filter((p) => p.text);
  });
}

/** Books carrying every chosen label, e.g. { 'Author(s)': 'Plato', Genre: 'Philosophy' }. */
export function withLabels(books, labels) {
  return Object.entries(labels).reduce((left, [column, value]) => {
    if (column !== 'Author(s)') return left.filter((b) => fold(b[column]).trim() === fold(value).trim());
    const key = nameKey(value);
    return left.filter((b) => authorParts(b[column]).some((p) => p.isName && nameKey(p.text) === key));
  }, books);
}

/** IDs of books sharing an ISBN-13 with another book of the same format. */
export function duplicateIds(books) {
  const groups = new Map();
  for (const b of books) {
    const isbn = isbn13(b['ISBN-13']) || isbn13(b.ISBN);
    if (!isbn) continue;
    const k = `${b.Format}|${isbn}`;
    groups.set(k, [...(groups.get(k) || []), b['Book ID']]);
  }
  return new Set([...groups.values()].filter((g) => g.length > 1).flat());
}
