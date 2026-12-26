// Looking a book up by title and author in Open Library (free, no account).
// Only the title and author are sent. Nothing here changes the library.
import { lastName, tidy } from './library.js';
import { mainTitle } from './covers.js';
import { get, publishDate, suggestGenre, toIsbn10, toIsbn13 } from './scan.js';

const PAGE = 1000; // the most editions Open Library sends at once
const words = (s) => String(s || '').replace(/[-+&|!(){}[\]^"~*?:\\/]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const plain = (text) => String(text?.value ?? text ?? '').replace(/\r\n?/g, '\n').trim();
const isLatin = (s) => !/[^\p{Script=Latin}\P{L}]/u.test(s);
const real = (id) => (id > 0 ? String(id) : '');
const surname = (author) => tidy(lastName({ 'Author(s)': author }));
const wrote = (names, author) => names.some((n) => ` ${tidy(n)} `.includes(` ${surname(author)} `));

async function search(params) {
  const query = new URLSearchParams({ ...params, lang: 'en', limit: 12,
    fields: 'key,title,author_name,first_publish_year,edition_count,cover_i,subject,editions,editions.title,editions.language' });
  return ((await get(`/search.json?${query}`, 25)).docs || []).filter((d) => /^\/works\/OL\d+W$/.test(d.key) && d.title);
}

/** Books that may be the one typed, best first: { key, title, authors, year, editions, cover, subjects }. */
export async function findBooks(title, author) {
  let docs = await search(author ? { q: words(`${title} ${author}`) } : { title: words(title) });
  // A misspelled author finds nothing useful, so try the title alone.
  if (author && !docs.some((d) => wrote(d.author_name || [], author))) {
    const more = await search({ title: words(title.split(/[:(]/)[0]) });
    docs = [...more, ...docs.filter((d) => !more.some((m) => m.key === d.key))];
  }
  const typed = mainTitle(title);
  const books = docs.map((d) => {
    // A translated book is filed under its original title, so prefer the English edition's.
    const edition = d.editions?.docs?.[0];
    const names = [d.title, ...(edition?.title && edition.language?.includes('eng') ? [edition.title] : [])].map(clean);
    return {
      key: d.key, title: names.find((n) => mainTitle(n) === typed) || names.at(-1), authors: d.author_name || [],
      year: d.first_publish_year || '', editions: d.edition_count || 0, cover: real(d.cover_i), subjects: d.subject || [],
    };
  });
  // The right author counts most, so study guides stay below the book. A name in another alphabet can't be compared, so it passes.
  const score = (b) => (author && (wrote(b.authors, author) || !b.authors.every(isLatin)) ? 2 : 0) + (mainTitle(b.title) === typed ? 1 : 0);
  return books.sort((a, b) => score(b) - score(a)).slice(0, 12);
}

/** Open Library sometimes has names only in their own alphabet. Then what was typed is better: '' says to keep it. */
export const authorText = (found) => (found.authors.every(isLatin) ? found.authors.join(', ') : '');

/** Books already in the library with this title and author, in any edition. */
export const ownedCopies = (books, found, author) => books.filter((b) => mainTitle(b.Title) && mainTitle(b.Title) === mainTitle(found.title)
  && lastName(b) && (wrote(found.authors, b['Author(s)']) || (author && surname(author) === tidy(lastName(b)))));

/** Many editions are listed without their first word: "Hobbit" for "The Hobbit". */
function withArticle(title, full) {
  const article = full.match(/^(the|a|an) /i)?.[0];
  return article && mainTitle(title) === mainTitle(full) && !/^(the|a|an) /i.test(title) ? article + title : title;
}

export const describe = async (found) => plain((await get(`${found.key}.json`, 8).catch(() => ({}))).description);

const isAudio = (format) => /audio|cassette|\bcds?\b|\bmp3|sound|braille|video/i.test(format);
export const isEbook = (edition) => /e-?book|epub|kindle|electronic|online/i.test(edition.format);

/** A book's editions, newest first: English ones, or every language when none are in English. */
export async function findEditions(found) {
  const page = (offset) => get(`${found.key}/editions.json?limit=${PAGE}&offset=${offset}`, 45);
  const first = await page(0);
  const offsets = [];
  for (let at = PAGE; at < Math.min(first.size || 0, PAGE * 5); at += PAGE) offsets.push(at);
  const rest = await Promise.all(offsets.map((at) => page(at).catch(() => ({}))));
  const all = [first, ...rest].flatMap((r) => r.entries || []).map((e) => {
    const isbn = [...(e.isbn_13 || []), ...(e.isbn_10 || [])].map(toIsbn13).find(Boolean) || '';
    const date = publishDate(e.publish_date);
    return {
      key: e.key, title: withArticle([e.title, e.subtitle].map(clean).filter(Boolean).join(': '), found.title), publisher: clean(e.publishers?.[0]), date, year: date.slice(0, 4),
      format: clean(e.physical_format), name: clean(e.edition_name), pages: e.number_of_pages > 0 ? String(e.number_of_pages) : '',
      isbn, isbn10: isbn && toIsbn10(isbn), cover: real((e.covers || []).find((c) => c > 0)), description: plain(e.description),
      subjects: (e.subjects || []).filter((s) => typeof s === 'string'), languages: (e.languages || []).map((l) => l.key),
    };
  }).filter((e) => (e.publisher || e.isbn) && !isAudio(e.format));
  const english = all.filter((e) => (e.languages.length ? e.languages.includes('/languages/eng') : mainTitle(e.title) === mainTitle(found.title)));
  return { english: english.length > 0, editions: (english.length ? english : all).sort((a, b) => b.year - a.year) };
}

/** Editions matching every word typed, or an ISBN with or without dashes. */
export function narrow(editions, text) {
  const isbn = toIsbn13(text);
  if (isbn) return editions.filter((e) => e.isbn === isbn);
  const wanted = tidy(text).split(' ').filter(Boolean);
  return editions.filter((e) => {
    const has = `${tidy([e.publisher, e.date, e.format, e.name, e.title, e.pages && `${e.pages} pages`].join(' '))} ${e.isbn} ${e.isbn10}`;
    return wanted.every((w) => has.includes(w));
  });
}

/** Columns a lookup can fill, apart from Title, Author(s) and Format. */
export const ISBN_FIELDS = ['ISBN-13', 'ISBN-10'];
export const FILLS = ['Description', 'Genre', 'Sub-Genre', 'Publisher', 'Publish Date', 'Page Count', 'Edition Notes', 'Source URL', ...ISBN_FIELDS];

/** Form fields for a book, with an edition's own details only when one was chosen. */
export function fieldsFrom(found, edition, description, books) {
  const { genre, sub, choices } = suggestGenre([...found.subjects, ...(edition?.subjects || [])], books);
  const about = { Title: found.title, 'Author(s)': authorText(found), Genre: genre, 'Sub-Genre': sub, Description: edition?.description || description };
  if (!edition) return { choices, fields: { ...about, 'Source URL': `https://openlibrary.org${found.key}` } };
  return { choices, fields: {
    ...about, Title: edition.title || found.title, Publisher: edition.publisher, 'Publish Date': edition.date, 'Page Count': edition.pages,
    'ISBN-13': edition.isbn, 'ISBN-10': edition.isbn10,
    'Edition Notes': [edition.publisher, edition.year, edition.format, edition.name].filter(Boolean).join(', '),
    'Source URL': /^\/books\/OL\d+M$/.test(edition.key) ? `https://openlibrary.org${edition.key}` : '',
  } };
}
