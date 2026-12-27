// More places to look a book up by ISBN when Open Library doesn't have it: Google Books and the
// Library of Congress. The helper script asks them, because one needs a private key and the other
// doesn't answer websites. Only the ISBN is sent, or the title and the author's last name to find a cover.
// Nothing here changes the library.
import { sameBook, titleAndAuthor } from './covers.js';
import { publishDate, suggestGenre, toIsbn10, toIsbn13 } from './scan.js';

const plain = (s) => String(s ?? '').replace(/\r\n?/g, '\n').trim();
const oneLine = (s) => plain(s).replace(/\s+/g, ' ');

/* ---------- Google Books ---------- */

/** Google can return near matches, so the ISBN must be the same. */
const withIsbn = (body, isbn) => (JSON.parse(body).items || []).filter(({ volumeInfo: v }) => v?.title && v.industryIdentifiers?.some((i) => toIsbn13(i.identifier) === isbn));

/** Picture links for the covers in Google's answer, wide enough to look sharp. */
const pictures = (items) => items.filter((i) => i.volumeInfo.imageLinks && /^[\w-]+$/.test(i.id))
  .map((i) => `https://books.google.com/books/content?id=${i.id}&printsec=frontcover&img=1&zoom=1&fife=w400`);

/** The book in Google's answer, or null. */
export function fromGoogle(body, isbn) {
  const [item] = withIsbn(body, isbn);
  if (!item) return null;
  const v = item.volumeInfo;
  return {
    source: 'Google Books', title: v.title, subtitle: v.subtitle, authors: v.authors || [], publisher: v.publisher, date: v.publishedDate,
    pages: v.pageCount, description: new DOMParser().parseFromString(plain(v.description).replace(/<br\s*\/?>|<\/p>/gi, '\n'), 'text/html').body.textContent,
    subjects: (v.categories || []).flatMap((c) => [c, ...c.split(' / ')]),
    url: /^[\w-]+$/.test(item.id) ? `https://books.google.com/books?id=${item.id}` : '',
  };
}

/* ---------- Library of Congress ---------- */

const SMALL = new Set('a an and as at but by for from in into nor of on or the to with'.split(' '));
/** The Library of Congress writes "The silent patient". Capitalize English titles like the rest of the library. */
const titleCase = (s) => s.split(' ').map((w, i) => (i && SMALL.has(w) ? w : w.replace(/^(["'“‘(]*)(\p{Ll})/u, (_, before, c) => before + c.toUpperCase()))).join(' ');

/** "King, Martin Luther, Jr.," becomes Martin Luther King Jr. */
function nameInOrder(text) {
  const [last, first, ...rest] = oneLine(text).replace(/,$/, '').split(/,\s*/);
  return [first, last, ...rest].filter(Boolean).join(' ');
}

/** The book in the Library of Congress's answer, or null. */
export function fromCongress(body, isbn) {
  const xml = new DOMParser().parseFromString(body, 'text/xml');
  if (xml.querySelector('parsererror')) throw new Error('unreadable answer');
  const sameIsbn = (r) => [...r.querySelectorAll(':scope > identifier[type="isbn"]:not([invalid])')].some((i) => toIsbn13(i.textContent.trim().split(/[\s(:]/)[0]) === isbn);
  const book = [...xml.getElementsByTagName('mods')].find(sameIsbn);
  if (!book) return null;
  const all = (selector, from = book) => [...from.querySelectorAll(selector)].map((n) => oneLine(n.textContent)).filter(Boolean);
  const one = (selector, from) => all(selector, from)[0] || '';

  const heading = book.querySelector(':scope > titleInfo:not([type])');
  if (!heading) return null;
  const cased = one(':scope > language > languageTerm[type="code"]') === 'eng' ? titleCase : (s) => s;
  const part = [one('partNumber', heading), one('partName', heading)].filter(Boolean).join(' ');

  const people = [...book.querySelectorAll(':scope > name')].filter((n) => n.getAttribute('usage') === 'primary' || all('roleTerm', n).some((r) => /^(author|aut)\b/i.test(r)));
  const authors = people.map((n) => {
    const name = all('namePart:not([type="date"])', n).join(' ');
    return n.getAttribute('type') === 'personal' ? nameInOrder(name) : name;
  });
  const publisher = one(':scope > originInfo > publisher') || [...book.querySelectorAll(':scope > originInfo > agent')].filter((a) => /publisher|^$/i.test(one('role', a))).map((a) => one('namePart', a))[0] || '';
  const lccn = one(':scope > identifier[type="lccn"]').replace(/\s/g, '');
  return {
    source: 'the Library of Congress',
    title: cased([one('nonSort', heading), one('title', heading)].filter(Boolean).join(' ') + (part && `, ${part}`)), subtitle: cased(one('subTitle', heading)),
    authors: [...new Set(authors)], publisher: publisher.replace(/[\s,;:]+$/, ''), date: all(':scope > originInfo > dateIssued').map(publishDate).find(Boolean),
    pages: one(':scope > physicalDescription > extent').match(/(\d+)\s*(?:unnumbered )?(?:pages|p\.)/)?.[1], edition: one(':scope > originInfo > edition').replace(/\.$/, ''),
    description: one(':scope > abstract').replace(/\s*--\s*(?:Provided by publisher|From publisher|Publisher)[^"]*$/i, '').replace(/^"([^"]*)"$/, '$1'),
    subjects: all(':scope > genre, :scope > subject > topic, :scope > subject > genre'),
    url: /^\w+$/.test(lccn) ? `https://lccn.loc.gov/${lccn}` : '',
  };
}

/* ---------- Both ---------- */

function toResult(b, isbn, books) {
  const { genre, sub, choices } = suggestGenre(b.subjects, books);
  const publisher = oneLine(b.publisher);
  const date = publishDate(b.date);
  const isbn10 = toIsbn10(isbn);
  return {
    source: b.source, choices,
    fields: {
      Title: [b.title, b.subtitle].map(oneLine).filter(Boolean).join(': '), 'Author(s)': b.authors.map(oneLine).join(', '),
      Genre: genre, 'Sub-Genre': sub, Publisher: publisher, 'Publish Date': date, 'Page Count': b.pages > 0 ? String(b.pages) : '',
      ISBN: isbn, 'ISBN-13': isbn, 'ISBN-10': isbn10,
      'Edition Notes': [publisher, date.slice(0, 4), b.edition].filter(Boolean).join(', '),
      Description: plain(b.description), 'Source URL': b.url,
    },
  };
}

/** One catalog's answer, as { book } from `read`, or { problem } saying why it couldn't be checked. */
async function check(ask, source, name, read) {
  try {
    const answer = await ask();
    if (answer.noKey) return { problem: `${name} wasn't checked, because the spreadsheet has no key for it yet.` };
    if (answer.status === 429) return { problem: `${name} has reached its limit for today.` };
    if (source === 'google' && [400, 401, 403].includes(answer.status)) return { problem: `${name} refused the key saved in the spreadsheet.` };
    if (answer.status !== 200) return { problem: `${name} didn't answer.` };
    return { book: read(answer.body) };
  } catch (e) {
    return { problem: e instanceof SyntaxError || e.message === 'unreadable answer' ? `${name} sent an answer the app couldn't read.` : e.message };
  }
}

/** Google Books' covers for an ISBN, as { covers, problem }. */
export async function googleCovers(isbn, ask) {
  const { book: covers = [], problem = '' } = await check(() => ask('google', isbn, toIsbn10(isbn)), 'google', 'Google Books', (body) => pictures(withIsbn(body, isbn)));
  return { covers, problem };
}

/** Google Books' covers for books with the same title and author. These are likely matches, not certain ones. */
export async function googleCoversByTitle(book, askTitle) {
  const wanted = titleAndAuthor(book);
  if (!wanted) return { covers: [], problem: '' };
  const same = (body) => (JSON.parse(body).items || []).filter(({ volumeInfo: v }) => v?.title && sameBook(book, { title: v.title, author_name: v.authors }));
  const { book: covers = [], problem = '' } = await check(() => askTitle(wanted.title, wanted.author), 'google', 'Google Books', (body) => pictures(same(body)));
  return { covers, problem };
}

/**
 * Ask both at once and prefer Google Books, which usually has more details.
 * `ask` is the helper script's lookup. Returns { result, problems }: result is null when neither has the book,
 * and problems says why a catalog couldn't be checked.
 */
export async function lookUpElsewhere(isbn, books, ask) {
  const from = (source) => () => ask(source, isbn, toIsbn10(isbn));
  const congress = check(from('congress'), 'congress', 'The Library of Congress', (body) => fromCongress(body, isbn));
  const google = await check(from('google'), 'google', 'Google Books', (body) => fromGoogle(body, isbn));
  const second = google.book ? {} : await congress;
  const book = google.book || second.book;
  return { result: book ? toResult(book, isbn, books) : null, problems: [...new Set([google.problem, second.problem].filter(Boolean))] };
}
