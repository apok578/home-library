// Book data rules: columns, labels, search, sort, prices, duplicates.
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
  'Narrator(s)', 'Length', 'Audiobook Service', 'Series',
];
export const REMOVED_COLUMNS = [...COLUMNS, 'Removed On'];

export const MAIN_FIELDS = [
  'Title', 'Author(s)', 'Description', 'Genre', 'Sub-Genre', 'Status',
  'Date Added', 'ISBN-13', 'Page Count', 'Copies', 'Publisher',
  'Publish Date', 'Format', 'Notes',
];
export const LONG_FIELDS = ['Description', 'Notes', 'Review', 'Edition Notes'];
export const STATUSES = ['To be Read', 'Currently Reading', 'Read'];
export const NUMBER_FIELDS = ['Page Count', 'Copies'];
export const DATE_FIELDS = ['Date Added', 'Began', 'Completed', 'Review Date'];

/** Columns that can be shown or hidden. The title always shows. */
export const VIEW_COLUMNS = COLUMNS.filter((c) => c !== 'Book ID' && c !== 'Title');
// Under "More fields", but listed even while empty because the owner uses or plans to use them.
const KEPT_FIELDS = ['Cover / List Price', 'Market / Resale Price', 'Tags', 'Rating', 'Review', 'Review Date', 'Began', 'Completed'];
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

const isSuffix = (w) => /^(jr|sr|ii|iii|iv|phd|md)\.?$/i.test(w);
export function lastName(book) {
  const given = String(book['Last Name'] || '').trim();
  if (given && !/[()]/.test(given) && !isSuffix(given)) return given; // some imported ones hold "(Editor)" or "Jr."
  const first = String(book['Author(s)'] || '').replace(/\(.*?\)/g, '').split(/,|;| and | & /)[0].trim();
  const words = first.split(/\s+/).filter((w) => !isSuffix(w));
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

/**
 * Sorted copy. Books with nothing to sort by always go last. Dates have no time of day, so books added on the
 * same day go by their place in `all`, the whole tab in sheet order: new books are saved at the bottom.
 * `dated` gives the version whose date counts for a listing.
 */
export function sortBooks(books, key, dir, all = books, dated = (b) => b) {
  const { get } = SORTS[key];
  const blank = (v) => v === null || v === '';
  const place = key === 'added' ? new Map(all.map((b, i) => [b, i])) : null;
  return books
    .map((b) => { const d = place ? dated(b) : b; return { b, v: get(d), t: sortText(b.Title), at: place?.get(d) }; })
    .sort((x, y) => {
      if (blank(x.v) || blank(y.v)) return (blank(x.v) - blank(y.v)) || collator.compare(x.t, y.t);
      const c = typeof x.v === 'number' ? x.v - y.v : collator.compare(x.v, y.v);
      return (c || (place ? x.at - y.at : 0)) * dir || collator.compare(x.t, y.t);
    })
    .map((x) => x.b);
}

/* Searching */

/** What a search covers until a field is chosen. */
const PRIMARY_FIELDS = ['Title', 'Author(s)', 'Genre', 'Sub-Genre', 'Description'];
// Searched by whole words. The rest hold codes, prices, dates and links.
const WORD_FIELDS = [...PRIMARY_FIELDS, 'Publisher', 'Tags', 'Group', 'Collection', 'Narrator(s)', 'Series', 'Notes', 'Review', 'Edition Notes'];
/** Typed alone, this finds books with nothing in the chosen field. In quotes, it searches for the words. */
export const IS_EMPTY = 'is empty';
export const asksEmpty = (query) => /^is\s+empty$/i.test(query.trim());

const LETTERS = { ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', ß: 'ss', đ: 'd', ð: 'd', þ: 'th' };
const spaced = (s) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const simple = (s) => fold(s).replace(/[øæœłßđðþ]/g, (c) => LETTERS[c]).replace(/&/g, ' and ');
/** Lower-case words with single spaces: "Handmaid's" becomes "handmaids". */
export const tidy = (s) => spaced(simple(s).replace(/['’‘ʼ`]/g, ''));
const noArticle = (s) => s.replace(/^(the|a|an) (?=.)/, '');

/** All the words in a field, with a space around each. Adds "brien" for "O'Brien" and "rf" for "R. F.". */
function wordsIn(value) {
  const text = ` ${tidy(value)} `;
  const initials = (text.match(/(?<= )\p{L}(?: \p{L})+(?= )/gu) || []).map((s) => s.replace(/ /g, ''));
  return `${text}${[/['’‘ʼ`]/.test(value) ? spaced(simple(value)) : '', ...initials].join(' ')} `;
}
const remembered = new WeakMap(); // each book's words, so typing stays quick
function bookWords(book, column) {
  if (!remembered.has(book)) remembered.set(book, {});
  const words = remembered.get(book);
  words[column] ??= wordsIn(book[column] || '');
  return words[column];
}

export const LETTER_CHOICES = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'];
/** First letter of the first author's last name; '#' when it isn't A to Z or there's no author. */
export function authorLetter(book) {
  const first = tidy(lastName(book)).charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '#';
}

// Chinese and Japanese have no spaces between words, so those match anywhere.
const startsWord = (text, word) => text.includes(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(word) ? word : ` ${word}`);

/** Whether every word typed starts a word in the book's title or author. */
export function matchesTitleOrAuthor(book, query) {
  const text = ['Title', 'Author(s)'].map((c) => bookWords(book, c)).join('');
  const words = tidy(query).split(' ').filter(Boolean);
  return words.length > 0 && words.every((w) => startsWord(text, w));
}

/**
 * The books that match, each with a rank. Every word must start a word in the book.
 * 0 exact title or ISBN, 1 title or author starts with it, 2 whole words in title or author,
 * 3 starts of words there, 4 with the genre and sub-genre, 5 only with the description.
 * A chosen column is searched on its own. `column` '' means the primary fields, and an ISBN.
 */
export function rankBooks(books, column, query) {
  const ranks = new Map();
  if (asksEmpty(query)) {
    if (column) for (const b of books) if (!String(b[column] ?? '').trim()) ranks.set(b, 4);
    return ranks;
  }
  const phrase = tidy(query);
  const words = phrase.split(' ').filter(Boolean);
  const digits = fold(query).replace(/[\s-]/g, '');
  const isbnLike = /^\d{6,}x?$/.test(digits);
  const hasIsbn = (b, columns) => isbnLike && columns.some((c) => fold(b[c]).replace(/[\s-]/g, '').includes(digits));

  if (!words.length || (column && !WORD_FIELDS.includes(column))) {
    const parts = fold(query).split(/\s+/).filter(Boolean);
    for (const b of books) {
      const text = fold((column ? [column] : PRIMARY_FIELDS).map((c) => b[c] || '').join('\n'));
      if (parts.every((w) => text.includes(w)) || (column.startsWith('ISBN') && hasIsbn(b, [column]))) ranks.set(b, 4);
    }
    return ranks;
  }

  const front = column ? [column] : ['Title', 'Author(s)'];
  const found = (b, columns) => { const text = columns.map((c) => bookWords(b, c)).join(''); return words.every((w) => startsWord(text, w)); };
  const wanted = noArticle(phrase);
  for (const b of books) {
    if (!column && hasIsbn(b, ['ISBN', 'ISBN-13', 'ISBN-10'])) ranks.set(b, 0);
    else if (found(b, front)) {
      const titles = [b.Title, String(b.Title || '').split(/[:(]/)[0]].map((t) => noArticle(tidy(t)));
      if (front.includes('Title') && titles.includes(wanted)) ranks.set(b, 0);
      else if (front.some((c) => `${noArticle(tidy(b[c]))} `.startsWith(`${wanted} `))) ranks.set(b, 1);
      else {
        const text = front.map((c) => bookWords(b, c)).join('');
        ranks.set(b, words.every((w) => text.includes(` ${w} `)) ? 2 : 3);
      }
    } else if (!column && found(b, ['Title', 'Author(s)', 'Genre', 'Sub-Genre'])) ranks.set(b, 4);
    else if (!column && found(b, PRIMARY_FIELDS)) ranks.set(b, 5);
  }
  return ranks;
}

/* Labels that filter the list when clicked */

export const LABEL_FIELDS = ['Author(s)', 'Genre', 'Sub-Genre', 'Status'];

const sameText = (a, b) => fold(a).trim() === fold(b).trim();
export const currentlyReading = (books) => sortBooks(books.filter((b) => sameText(b.Status, 'Currently Reading')), 'title', 1);

/** Statuses to filter by, with how many books have each: the standard ones, any others in the sheet, then '' for not set. Linked versions count once. */
export function statusCounts(books, linked = new Map()) {
  const counts = new Map([...STATUSES, ''].map((s) => [fold(s), { status: s, count: 0 }]));
  const counted = new Map(); // status → the sets already counted
  for (const book of books) {
    const { Status = '' } = book;
    const key = fold(Status).trim();
    if (!counts.has(key)) counts.set(key, { status: Status.trim(), count: 0 });
    if (!counted.has(key)) counted.set(key, new Set());
    const set = linked.get(book['Book ID']) || book;
    if (counted.get(key).has(set)) continue;
    counted.get(key).add(set);
    counts.get(key).count++;
  }
  return [...counts.values()].sort((a, b) => !a.status - !b.status);
}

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
    if (column !== 'Author(s)') return left.filter((b) => sameText(b[column], value));
    const key = nameKey(value);
    return left.filter((b) => authorParts(b[column]).some((p) => p.isName && nameKey(p.text) === key));
  }, books);
}

/** What duplicates have in common: format and ISBN-13. Empty when a book has no usable ISBN. */
export function duplicateKey(book) {
  const isbn = isbn13(book['ISBN-13']) || isbn13(book.ISBN);
  return isbn && `${book.Format} ${isbn}`;
}

/**
 * `distinct` maps the IDs of books marked "not a duplicate" to the key they had at the time,
 * so a mark lapses if the book's ISBN or format is changed.
 */
export const isDistinct = (book, distinct) => Boolean(distinct[book['Book ID']]) && distinct[book['Book ID']] === duplicateKey(book);

/** Sets of two or more unmarked books sharing an ISBN-13 and format. */
export function duplicateGroups(books, distinct) {
  const groups = new Map();
  for (const b of books) {
    const k = duplicateKey(b);
    if (k && !isDistinct(b, distinct)) groups.set(k, [...(groups.get(k) || []), b]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
export const duplicateIds = (books, distinct) => new Set(duplicateGroups(books, distinct).flat().map((b) => b['Book ID']));

// Record-keeping says nothing about the book, and duplicates share their ISBN.
const INFO_FIELDS = COLUMNS.filter((c) => !['Book ID', 'Source Tab', 'Libib ID', 'ISBN', 'ISBN-13', 'ISBN-10'].includes(c));
export const filledFields = (book) => INFO_FIELDS.filter((c) => String(book[c] || '').trim());

/**
 * For each set of duplicates, keep the book with the most fields filled in. A tie goes to the one
 * with more text, then to the one higher in the sheet. `onlyIn` lists what the kept book lacks.
 */
export function duplicatePlan(books, distinct) {
  const length = (b) => INFO_FIELDS.reduce((n, c) => n + String(b[c] || '').trim().length, 0);
  return duplicateGroups(books, distinct).map((group) => {
    const [keep, ...extras] = [...group].sort((a, b) => filledFields(b).length - filledFields(a).length || length(b) - length(a));
    const kept = filledFields(keep);
    return {
      keep,
      extras: extras.map((book) => ({ book, onlyIn: filledFields(book).filter((c) => !kept.includes(c)) })),
      titlesDiffer: extras.some((b) => sortText(b.Title) !== sortText(keep.Title)),
    };
  });
}

/* Versions: the physical, eBook and audiobook copies, and other editions, of one book */

const FORMAT_ORDER = ['Physical', 'eBook', 'Audiobook'];
const formatRank = (b) => (FORMAT_ORDER.indexOf(b.Format) + 1) || FORMAT_ORDER.length + 1;
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
// Pieces of a title that describe the copy or the kind of book, not which book it is.
const EDITION = /(?:^| )(?:(?:the|new|revised|expanded|updated|enlarged|annotated|illustrated|deluxe|special|limited|exclusive|collectors|anniversary|audio|unabridged|abridged|complete|first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)?) )+edition$/;
const KIND = /^(?:a novel|a memoir|novel|stories|essays|poems)$/;
const OTHERS = / and other (?:essays|stories|poems|writings)$/;
const PART = /^(?:volume|vol|book|part|act|number|no) (\d+|[ivx]+)\b ?/;

/** A title as its main part, its volume ('' when it has none) and its subtitle. Notes in brackets are left out. */
export function titleParts(title) {
  const text = String(title || '');
  const [first, ...rest] = text.replace(/\([^)]*\)?/g, ' ').split(':');
  // "My Struggle, Book 3" is written like "My Struggle: Book 3".
  const [main, ...after] = [...first.split(/,\s*(?=(?:volume|vol\.?|book|part)\s+[\divx]+\s*$)/i), ...rest].map(tidy);
  let part = '';
  const takePart = (piece) => piece.replace(PART, (all, n) => {
    if (!part && (ROMAN[n] || /^\d/.test(n))) part = String(ROMAN[n] || Number(n));
    return '';
  });
  for (const [, note] of text.matchAll(/\(([^)]*)/g)) takePart(tidy(note));
  const subtitle = [];
  for (const piece of after.map(takePart)) {
    if (piece.replace(EDITION, '') === '' && piece) break; // what follows describes the edition
    if (piece && !KIND.test(piece)) subtitle.push(piece);
  }
  return { main: noArticle(main.replace(EDITION, '').replace(OTHERS, '') || main), part, subtitle: subtitle.join(' ') };
}

const peopleIn = (book) => new Set(authorParts(book['Author(s)']).filter((p) => p.isName && !isSuffix(p.text)).map((p) => tidy(p.text)).filter(Boolean));
const begins = (long, short) => `${long} `.startsWith(`${short} `);

/**
 * Sets of two or more versions of the same book, as a Map from each book's ID to its set, physical copies first.
 * They share an author, a main title and a volume. A missing subtitle is fine unless the author has
 * several books it could mean; two different subtitles are two books.
 */
export function linkVersions(books) {
  const alike = new Map();
  for (const book of books) {
    const title = titleParts(book.Title);
    if (!title.main) continue;
    const key = `${title.main}|${title.part}`;
    if (!alike.has(key)) alike.set(key, []);
    alike.get(key).push({ book, subtitle: title.subtitle });
  }
  const linked = new Map();
  for (const found of alike.values()) {
    if (found.length < 2) continue;
    for (const x of found) { x.people = peopleIn(x.book); x.last = tidy(lastName(x.book)); x.set = [x]; }
    const sameAuthor = (x, y) => (x.last && x.last === y.last) || [...x.people].some((p) => y.people.has(p));
    const oneMeaning = (x) => {
      const subtitles = [...new Set(found.filter((y) => y.subtitle && sameAuthor(x, y)).map((y) => y.subtitle))];
      return subtitles.filter((s) => !subtitles.some((t) => t !== s && begins(s, t))).length === 1;
    };
    const sameTitle = (x, y) => (x.subtitle && y.subtitle ? begins(x.subtitle, y.subtitle) || begins(y.subtitle, x.subtitle)
      : x.subtitle === y.subtitle || oneMeaning(x.subtitle ? y : x));
    found.forEach((x, i) => found.slice(i + 1).forEach((y) => {
      if (x.set === y.set || !sameAuthor(x, y) || !sameTitle(x, y)) return;
      const set = [...x.set, ...y.set];
      for (const z of set) z.set = set;
    }));
    for (const x of found) {
      if (x.set.length > 1 && !linked.has(x.book['Book ID'])) {
        const set = x.set.map((z) => z.book).sort((a, b) => formatRank(a) - formatRank(b));
        for (const b of set) linked.set(b['Book ID'], set);
      }
    }
  }
  return linked;
}

/** The version added last in each set, by book ID. `books` is in sheet order, which settles equal dates. */
export function newestVersions(books, linked) {
  const newest = new Map(); // set → book
  for (const b of books) {
    const set = linked.get(b['Book ID']);
    if (set && (!newest.has(set) || isoDate(b['Date Added']) >= isoDate(newest.get(set)['Date Added']))) newest.set(set, b);
  }
  return new Map([...linked].map(([id, set]) => [id, newest.get(set)]));
}

/** One book for each set of versions: the first of those given, physical before eBook before audiobook. */
export function combineVersions(books, linked) {
  const shown = new Map(); // set, or a book with no other version → the book to show
  for (const b of books) {
    const set = linked.get(b['Book ID']) || b;
    if (!shown.has(set) || formatRank(b) < formatRank(shown.get(set))) shown.set(set, b);
  }
  return [...shown.values()];
}

/** "Physical + eBook", or "2 Physical + Audiobook". */
export function formatsIn(set) {
  const counts = new Map();
  for (const { Format } of set) counts.set(Format || 'No format', (counts.get(Format || 'No format') || 0) + 1);
  return [...counts].map(([format, n]) => (n > 1 ? `${n} ${format}` : format)).join(' + ');
}
