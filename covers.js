// Book covers from Open Library (free, no account). The library keeps only a cover's number;
// the picture itself loads from Open Library. Nothing here changes the library.
import { lastName, tidy } from './library.js';
import { get, toIsbn13 } from './scan.js';

export const NONE = 'none'; // the owner chose no cover
export const MISSING = 'missing'; // looked up, but nothing found
const isNumber = (v) => /^\d+$/.test(v || '');
export const hasCover = (v) => isNumber(v) || /^https:\/\/\S+$/.test(v || '');
/** Sizes: M for lists, L for the largest. A pasted link has only one size. */
export const coverUrl = (v, size) => (isNumber(v) ? `https://covers.openlibrary.org/b/id/${v}-${size}.jpg` : v);
export const isFromOpenLibrary = isNumber;
/** The Google Books page for a cover that came from there, or ''. */
export const googlePage = (v) => {
  const id = (v || '').match(/^https:\/\/books\.google\.com\/books\/content\?id=([\w-]+)&/)?.[1];
  return id ? `https://books.google.com/books?id=${id}` : '';
};
/** What to keep for a pasted link: Open Library's own pictures become a number. '' when it isn't a secure link. */
export function fromLink(text) {
  const link = text.trim();
  return link.match(/^https:\/\/covers\.openlibrary\.org\/b\/id\/(\d+)/)?.[1] || (hasCover(link) && !isNumber(link) && link.length < 2000 ? link : '');
}

export function isbnOf(book) {
  for (const column of ['ISBN-13', 'ISBN', 'ISBN-10']) {
    const v = String(book[column] || '').trim();
    // Number cells drop the leading zeros of older ISBNs.
    const isbn = toIsbn13(v) || (/^\d{5,8}[\dX]$/i.test(v) && toIsbn13(v.padStart(10, '0')));
    if (isbn) return isbn;
  }
  return '';
}

const search = (q, fields, limit) => get(`/search.json?q=${encodeURIComponent(q)}&fields=${fields}&limit=${limit}`, 45);
const real = (id) => (id > 0 ? String(id) : '');

/** Covers by ISBN as a Map of book ID to number: the exact edition's, or else another edition's. */
export async function byIsbn(books) {
  const found = new Map();
  const wanted = books.map((book) => ({ id: book['Book ID'], isbn: isbnOf(book) })).filter((w) => w.isbn);
  if (!wanted.length) return found;
  const exact = await get(`/api/books?bibkeys=${wanted.map((w) => `ISBN:${w.isbn}`).join(',')}&format=json`, 45);
  for (const { id, isbn } of wanted) {
    const number = exact[`ISBN:${isbn}`]?.thumbnail_url?.match(/\/b\/id\/(\d+)-/)?.[1];
    if (number) found.set(id, number);
  }
  const rest = wanted.filter((w) => !found.has(w.id));
  if (!rest.length) return found;
  const { docs = [] } = await search(`isbn:(${rest.map((w) => w.isbn).join(' OR ')})`, 'cover_i,isbn', 100);
  const others = new Map();
  for (const doc of docs) if (real(doc.cover_i)) for (const isbn of doc.isbn || []) others.set(toIsbn13(isbn), real(doc.cover_i));
  for (const { id, isbn } of rest) if (others.has(isbn)) found.set(id, others.get(isbn));
  return found;
}

/** A title without its subtitle, punctuation or first article, for comparing. */
export const mainTitle = (title) => tidy(String(title || '').split(/[:(]/)[0]).replace(/^(the|a|an) (?=.)/, '');
const titleQuery = (book) => {
  const title = mainTitle(book.Title);
  const author = tidy(lastName(book));
  return title && author ? `(title:"${title}" AND author:"${author}")` : '';
};
export const sameBook = (book, doc) => mainTitle(doc.title) === mainTitle(book.Title)
  && (doc.author_name || []).some((name) => ` ${tidy(name)} `.includes(` ${tidy(lastName(book))} `));

/** The title as written, without its subtitle, and the author's last name; null when either is missing. */
export function titleAndAuthor(book) {
  const title = String(book.Title || '').split(/[:(]/)[0].trim();
  const author = lastName(book);
  return tidy(title) && tidy(author) ? { title, author } : null;
}

/** Covers by title and author, for books an ISBN didn't settle. These are likely matches, not certain ones. */
export async function byTitle(books) {
  const found = new Map();
  const queries = books.map(titleQuery).filter(Boolean);
  if (!queries.length) return found;
  const { docs = [] } = await search(queries.join(' OR '), 'title,author_name,cover_i', 100);
  for (const book of books) {
    const doc = titleQuery(book) && docs.find((d) => real(d.cover_i) && sameBook(book, d));
    if (doc) found.set(book['Book ID'], real(doc.cover_i));
  }
  return found;
}

/** Every cover Open Library has for a book's editions, up to 60. */
export async function choices(book) {
  const isbn = isbnOf(book);
  let docs = isbn ? (await search(`isbn:${isbn}`, 'key,cover_i', 3)).docs || [] : [];
  if (!docs.length && titleQuery(book)) docs = ((await search(titleQuery(book), 'key,title,author_name,cover_i', 20)).docs || []).filter((d) => sameBook(book, d)).slice(0, 3);
  const works = docs.map((d) => d.key).filter((key) => /^\/works\/OL\d+W$/.test(key));
  const editions = await Promise.all(works.map((key) => get(`${key}/editions.json?limit=200`, 30).catch(() => ({}))));
  const numbers = [...docs.map((d) => d.cover_i), ...editions.flatMap((e) => e.entries || []).flatMap((e) => e.covers || [])];
  return [...new Set(numbers.map(real).filter(Boolean))].slice(0, 60);
}
