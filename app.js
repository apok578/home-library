// Screens and interactions.
import { GOOGLE_CLIENT_ID } from './config.js';
import * as L from './library.js';
import * as S from './sheets.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const PAGE = 100;
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const demo = isLocal && new URLSearchParams(location.search).has('demo');

const state = {
  books: [], removed: [], duplicates: new Set(),
  view: 'library', filter: 'all', column: '', query: '', sort: 'title', dir: 1,
  shown: PAGE, results: [], busy: false,
};

/* ---------- Small helpers ---------- */

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  if ($('toast').matches(':popover-open')) $('toast').hidePopover();
  $('toast').showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').hidePopover(), 5000);
}

function ask(title, body, yes) {
  $('ask-title').textContent = title;
  $('ask-body').textContent = body;
  $('ask-yes').textContent = yes;
  const dialog = $('ask');
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}
$('ask-yes').onclick = () => $('ask').close('yes');
$('ask-no').onclick = () => $('ask').close('');

function sync(text) { $('sync').textContent = text; }

/* ---------- Connecting ---------- */

function panel(...children) {
  $('library').hidden = true;
  $('start').hidden = false;
  $('start').replaceChildren(...children);
}

/** Run a button's work once at a time and show any failure beside it. */
function action(label, work) {
  const error = el('p', { className: 'error', hidden: true });
  error.setAttribute('role', 'alert');
  const button = el('button', { className: 'primary', type: 'button', textContent: label });
  button.onclick = async () => {
    button.disabled = true;
    error.hidden = true;
    try { await work(); } catch (e) { error.textContent = e.message; error.hidden = false; }
    button.disabled = false;
  };
  return [error, button];
}

function showConnect() {
  if (!GOOGLE_CLIENT_ID && !demo) {
    panel(el('h2', { textContent: 'One setup step left' }),
      el('p', { textContent: 'This copy of the app has no Google client ID yet. Follow the setup guide, add the ID to config.js, then reload.' }));
    return;
  }
  const input = el('input', { type: 'url', placeholder: 'https://docs.google.com/spreadsheets/d/…', autocomplete: 'off' });
  panel(
    el('h2', { textContent: 'Connect your book spreadsheet' }),
    el('p', { textContent: 'Paste the link to your Google Sheet, then sign in with the Google account that can edit it. The link is saved only on this device.' }),
    el('label', {}, 'Spreadsheet link', input),
    ...action('Connect', async () => {
      const id = input.value.match(/\/spreadsheets\/d\/([\w-]+)/)?.[1];
      if (!id) throw new Error("That doesn't look like a Google Sheets link.");
      S.configure({ sheetId: id, clientId: GOOGLE_CLIENT_ID });
      await S.signIn();
      const { tabs } = await S.readTabs();
      localStorage.setItem('sheetId', id);
      if (S.LIBRARY in tabs && S.REMOVED in tabs) await refresh();
      else await showImport();
    }),
  );
}

async function showImport() {
  const [allBooks, eBooks] = await S.readSourceTabs();
  const date = el('input', { type: 'date', value: '2026-12-22' });
  const preview = L.buildImport(allBooks, eBooks, date.value);
  const facts = el('dl');
  for (const [k, v] of [
    ['Physical books, from All Books', preview.physical],
    ['eBooks, from eBooks', preview.digital],
    ['Books with no date added', preview.undated],
    ['Possible duplicates to review later', L.duplicateIds(preview.books).size],
  ]) facts.append(el('dt', { textContent: k }), el('dd', { textContent: v.toLocaleString() }));
  panel(
    el('h2', { textContent: 'Set up your library' }),
    el('p', { textContent: 'This adds two tabs to your spreadsheet: Library, which the app uses, and Removed. Your existing tabs are not changed.' }),
    facts,
    el('label', {}, 'Date added for undated books', date),
    ...action('Create Library tab', async () => {
      if (!date.value) throw new Error('Choose a date for undated books.');
      await S.signIn();
      const { books } = L.buildImport(...await S.readSourceTabs(), date.value);
      await S.createLibrary(books);
      await refresh();
      toast(`${books.length.toLocaleString()} books added to your library.`);
    }),
  );
}

/** Read everything from the sheet and keep a copy for offline viewing. */
async function refresh() {
  sync('Updating…');
  try {
    Object.assign(state, await S.readLibrary());
    state.duplicates = L.duplicateIds(state.books);
    const at = new Date();
    await store.save({ books: state.books, removed: state.removed, at });
    showLibrary();
    synced(at);
  } catch (e) {
    sync(state.books.length ? 'Not up to date' : '');
    throw e;
  }
}

function synced(at) {
  const d = new Date(at);
  const sameDay = d.toDateString() === new Date().toDateString();
  sync(`Synced ${sameDay ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString()}`);
}

/* ---------- The list ---------- */

function showLibrary() {
  $('start').hidden = true;
  $('library').hidden = false;
  $('refresh').hidden = $('menu-open').hidden = false;
  render();
}

function render() {
  const removedView = state.view === 'removed';
  document.querySelector('.filters').hidden = $('add').hidden = removedView;
  $('removed-bar').hidden = !removedView;

  let books = removedView ? state.removed : state.books;
  if (!removedView && state.filter === 'duplicates') books = books.filter((b) => state.duplicates.has(b['Book ID']));
  else if (!removedView && state.filter !== 'all') books = books.filter((b) => b.Format === state.filter);
  const total = books.length;
  books = L.searchBooks(books, state.column, state.query);
  if (!removedView && state.filter === 'duplicates') {
    // Keep each pair side by side.
    state.results = [...books].sort((a, b) => a['ISBN-13'].localeCompare(b['ISBN-13']));
  } else state.results = L.sortBooks(books, state.sort, state.dir);

  $('count').textContent = state.query
    ? `${books.length.toLocaleString()} of ${total.toLocaleString()} books match`
    : `${total.toLocaleString()} ${total === 1 ? 'book' : 'books'}`;
  document.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.filter === state.filter));
  $('sort').value = state.sort;
  const kind = { cover: ['Low to high', 'High to low'], market: ['Low to high', 'High to low'], added: ['Oldest first', 'Newest first'] }[state.sort] || ['A to Z', 'Z to A'];
  $('direction').textContent = state.dir === 1 ? kind[0] : kind[1];
  $('sort').disabled = $('direction').disabled = !removedView && state.filter === 'duplicates';

  $('empty').hidden = books.length > 0;
  $('empty').textContent = state.query ? 'No books match. Try another word, or search all columns.'
    : removedView ? 'Books you remove will appear here.' : 'No books here yet.';
  state.shown = PAGE;
  $('list').replaceChildren(...state.results.slice(0, PAGE).map(rowFor));
  $('more').hidden = state.results.length <= PAGE;
}

function showMore() {
  $('list').append(...state.results.slice(state.shown, state.shown + PAGE).map(rowFor));
  state.shown += PAGE;
  $('more').hidden = state.shown >= state.results.length;
}

function hue(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

function rowFor(book) {
  // The spine is as thick as the book: page count sets its width, genre its color.
  const pages = Number(String(book['Page Count']).replace(/\D/g, '')) || 0;
  const spine = el('span', { className: `spine${book.Format === 'eBook' ? ' ebook' : ''}` });
  spine.style.width = `${Math.min(24, Math.max(6, pages / 32))}px`;
  spine.style.setProperty('--spine', book.Genre ? `hsl(${hue(book.Genre)} 42% 48%)` : 'var(--soft)');
  spine.setAttribute('aria-hidden', 'true');

  const cell = (label, text, key) => el('span', { className: `cell${key ? ' key' : ''}` }, el('small', { textContent: label }), text || '–');
  const content = [
    spine,
    el('span', { className: 'name' }, el('b', { textContent: book.Title || 'Untitled' }), el('span', { textContent: book['Author(s)'] || 'Unknown author' })),
    cell(book.Format, book.Genre, ['title', 'author', 'authorLast'].includes(state.sort)),
    cell('Cover / list', book['Cover / List Price'], state.sort === 'cover'),
    cell('Market / resale', book['Market / Resale Price'], state.sort === 'market'),
    state.view === 'removed' ? cell('Removed', book['Removed On'], state.sort === 'added')
      : cell('Added', book['Date Added'], state.sort === 'added'),
  ];
  if (state.view === 'removed') {
    const restore = el('button', { type: 'button', textContent: 'Restore' });
    restore.setAttribute('aria-label', `Restore ${book.Title}`);
    restore.onclick = () => change(restore, () => S.restoreBook(book['Book ID']), `Restored “${book.Title}”.`);
    return el('li', {}, el('div', { className: 'row' }, ...content), restore);
  }
  const button = el('button', { type: 'button', className: 'row' }, ...content);
  button.onclick = () => openEditor(book);
  return el('li', {}, button);
}

/* ---------- Changing books ---------- */

/** Sign in if needed, write, then re-read the sheet. Returns true when the write landed. */
async function change(button, write, done, onError = (e) => toast(e.message)) {
  if (state.busy) return false;
  state.busy = button.disabled = true;
  let written = false;
  try {
    await S.signIn();
    await write();
    written = true;
    await refresh();
    toast(done);
  } catch (e) {
    if (written) toast(`${done} The list couldn't refresh, so tap Refresh.`);
    else {
      onError(e);
      if (e instanceof S.ConflictError) await refresh().catch(() => {});
    }
  }
  state.busy = button.disabled = false;
  return written;
}

let editing = null; // { original, isNew }

function fieldFor(column, value) {
  const id = `f-${L.COLUMNS.indexOf(column)}`;
  let input;
  if (column === 'Format') {
    input = el('select', {}, ...[...new Set(['Physical', 'eBook', value])].filter(Boolean).map((f) => el('option', { textContent: f, value: f })));
  } else if (L.LONG_FIELDS.includes(column)) input = el('textarea');
  else if (L.DATE_FIELDS.includes(column) && (!value || /^\d{4}-\d{2}-\d{2}$/.test(value))) input = el('input', { type: 'date' });
  else input = el('input', { type: 'text', autocomplete: 'off', inputMode: L.NUMBER_FIELDS.includes(column) ? 'numeric' : 'text' });
  Object.assign(input, { id, name: column, value });
  if (column === 'Genre' || column === 'Sub-Genre') {
    const list = el('datalist', { id: `${id}-list` }, ...[...new Set(state.books.map((b) => b[column]))].filter(Boolean).sort().map((v) => el('option', { value: v })));
    input.setAttribute('list', list.id);
    input.after(list);
    return wrap(column, input, list);
  }
  if (column === 'Source URL' && /^https?:\/\//i.test(value)) {
    return wrap(column, input, el('a', { href: value, target: '_blank', rel: 'noopener noreferrer', textContent: 'Open link' }));
  }
  return wrap(column, input);
}

function wrap(column, input, ...extra) {
  const wide = column === 'Title' || column === 'Source URL' || L.LONG_FIELDS.includes(column);
  return el('div', { className: `field${wide ? ' wide' : ''}` }, el('label', { htmlFor: input.id, textContent: column === 'Title' ? 'Title (required)' : column }), input, ...extra);
}

function openEditor(book) {
  const original = book ? { ...L.blankBook(), ...book }
    : { ...L.blankBook(), 'Book ID': L.newId(), Format: 'Physical', Copies: '1', 'Date Added': L.today(), 'Source Tab': 'Added in app' };
  editing = { original, isNew: !book };
  $('editor-title').textContent = book ? 'Edit book' : 'Add book';
  $('save').textContent = book ? 'Save changes' : 'Add book';
  $('remove').hidden = !book;
  $('editor-error').hidden = true;
  $('main-fields').replaceChildren(...L.MAIN_FIELDS.map((c) => fieldFor(c, original[c])));
  $('more-fields').replaceChildren(...L.COLUMNS.filter((c) => c !== 'Book ID' && !L.MAIN_FIELDS.includes(c)).map((c) => fieldFor(c, original[c])));
  document.querySelector('#form details').open = false;
  $('editor').showModal();
  document.querySelector('.body').scrollTop = 0;
}

function formChanges() {
  const changes = {};
  for (const input of $('form').querySelectorAll('[name]')) {
    // Browsers normalize line breaks in text areas; ignore that difference.
    const before = editing.original[input.name].replace(/\r\n?/g, '\n').trim();
    if (input.value.trim() !== before) changes[input.name] = input.value.trim();
  }
  return changes;
}

function formError(message) {
  $('editor-error').textContent = message;
  $('editor-error').hidden = false;
  $('editor-error').scrollIntoView({ block: 'nearest' });
}

$('form').onsubmit = async (event) => {
  event.preventDefault();
  const changes = formChanges();
  const { original, isNew } = editing;
  const book = { ...original, ...changes };
  if (!book.Title) { formError('Enter a title.'); document.getElementsByName('Title')[0].focus(); return; }
  for (const c of L.NUMBER_FIELDS) {
    if (c in changes && changes[c] && !/^\d[\d,]*$/.test(changes[c])) { formError(`${c} must be a whole number.`); return; }
  }
  if (!isNew && !Object.keys(changes).length) { $('editor').close(); return; }
  if (isNew && !book.ISBN) book.ISBN = book['ISBN-13'];
  $('editor-error').hidden = true;
  const ok = await change($('save'), () => (isNew ? S.addBook(book) : S.updateBook(original, changes)),
    isNew ? `Added “${book.Title}”.` : `Saved “${book.Title}”.`, (e) => formError(e.message));
  if (ok) $('editor').close();
};

$('remove').onclick = async () => {
  const { original } = editing;
  const yes = await ask('Remove this book?', `“${original.Title}” leaves your library and moves to Removed books, where you can restore it.`, 'Remove book');
  if (!yes) return;
  const ok = await change($('remove'), () => S.removeBook(original['Book ID']), `Removed “${original.Title}”.`, (e) => formError(e.message));
  if (ok) $('editor').close();
};

async function closeEditor() {
  if (state.busy) return;
  if (Object.keys(formChanges()).length && !await ask('Discard your changes?', 'What you typed will be lost.', 'Discard changes')) return;
  $('editor').close();
}
$('editor-close').onclick = closeEditor;
$('editor').addEventListener('cancel', (e) => { e.preventDefault(); closeEditor(); });

/* ---------- Toolbar ---------- */

$('column').append(el('option', { value: '', textContent: 'All columns' }),
  ...L.COLUMNS.filter((c) => c !== 'Book ID').map((c) => el('option', { value: c, textContent: c })));
$('sort').append(...Object.entries(L.SORTS).map(([value, s]) => el('option', { value, textContent: s.label })));

let typing;
$('query').oninput = (e) => {
  clearTimeout(typing);
  typing = setTimeout(() => { state.query = e.target.value.trim(); render(); }, 150);
};
$('column').onchange = (e) => {
  state.column = e.target.value;
  $('query').placeholder = state.column ? `Search ${state.column}` : 'Search books';
  render();
};
$('sort').onchange = (e) => { state.sort = e.target.value; state.dir = L.SORTS[state.sort].dir; render(); };
$('direction').onclick = () => { state.dir *= -1; render(); };
document.querySelectorAll('[data-filter]').forEach((b) => { b.onclick = () => { state.filter = b.dataset.filter; render(); }; });
$('add').onclick = () => openEditor(null);
$('more').onclick = showMore;
$('show-removed').onclick = () => { $('menu').hidePopover(); state.view = 'removed'; render(); };
$('back').onclick = () => { state.view = 'library'; render(); };
$('refresh').onclick = async () => {
  if (state.busy) return;
  state.busy = $('refresh').disabled = true;
  try { await S.signIn(); await refresh(); } catch (e) { toast(e.message); }
  state.busy = $('refresh').disabled = false;
};
$('forget').onclick = async () => {
  $('menu').hidePopover();
  if (!await ask('Clear this device?', 'This signs out and deletes the saved copy on this device. Your spreadsheet is not affected.', 'Clear device')) return;
  S.setToken(null);
  localStorage.removeItem('sheetId');
  await store.clear();
  location.reload();
};

let installPrompt;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; $('install').hidden = false; });
$('install').onclick = () => { $('menu').hidePopover(); installPrompt?.prompt(); $('install').hidden = true; };

/* ---------- Start ---------- */

async function start() {
  if (demo) await (await import('/dev/fake-sheet.js')).install(S);
  else if (GOOGLE_CLIENT_ID) S.loadGoogle().catch(() => {}); // signing in retries this
  if ('serviceWorker' in navigator && !isLocal) navigator.serviceWorker.register('sw.js');

  const sheetId = localStorage.getItem('sheetId');
  if (!sheetId) return showConnect();
  S.configure({ sheetId, clientId: GOOGLE_CLIENT_ID });
  const saved = await store.load();
  if (!saved) return showConnect();
  Object.assign(state, { books: saved.books, removed: saved.removed, duplicates: L.duplicateIds(saved.books) });
  showLibrary();
  synced(saved.at);
  if (S.signedIn() && navigator.onLine) await refresh().catch((e) => toast(e.message));
}
start();
