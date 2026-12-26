// Screens and interactions.
import * as L from './library.js';
import * as S from './sheets.js';
import * as store from './store.js';
import * as scan from './scan.js';

const $ = (id) => document.getElementById(id);
const PAGE_SIZES = [20, 50, 100];
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const demo = isLocal && new URLSearchParams(location.search).has('demo');

const state = {
  books: [], removed: [], fields: [], colors: {}, distinct: {}, canEdit: true, duplicates: new Set(),
  view: 'library', filter: 'all', labels: {}, column: '', query: '', sort: 'title', dir: 1, best: true, deep: false,
  letter: '', page: 1, perPage: PAGE_SIZES.find((n) => String(n) === localStorage.getItem('perPage')) || 100, showing: '', results: [], busy: false,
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
    button.textContent = 'Connecting…';
    error.hidden = true;
    try { await work(); } catch (e) { error.textContent = e.message; error.hidden = false; }
    button.disabled = false;
    button.textContent = label;
  };
  return [error, button];
}

function showConnect(message, offered) {
  const address = el('input', { type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off', value: offered ? S.addressOf(offered) : '' });
  const key = el('input', { type: 'password', autocomplete: 'off', value: offered?.key || '' });
  panel(
    el('h2', { textContent: 'Connect your library' }),
    el('p', { textContent: message || (offered
      ? 'This link connects this device to a library. Continue only if it came from someone you know.'
      : 'Enter the address of your spreadsheet’s helper script and your private key. You only do this once on each device.') }),
    el('label', {}, 'Helper address', address),
    el('label', {}, 'Private key', key),
    ...action('Connect', async () => {
      S.useConnection(S.parseConnection(address.value, key.value));
      await refresh();
      S.keepConnection();
      localStorage.removeItem('sheetId'); // left over from when the app used Google sign-in
    }),
  );
}

/** Open a "connect this device" link, and take the key out of the address bar straight away. */
async function followLink() {
  const offered = S.connectionInLink(location.hash);
  if (!offered) return false;
  history.replaceState(null, '', location.pathname + location.search);
  if (S.sameConnection(offered)) return false;
  if (S.connected() && !await ask('Switch to another library?', 'This device is already connected. The link leads to a different library, or gives different access.', 'Continue')) return false;
  showConnect('', offered);
  return true;
}
window.addEventListener('hashchange', followLink);

let latest = 0;
/** Read everything from the sheet and keep a copy for offline viewing. */
async function refresh() {
  const turn = ++latest;
  sync('Updating…');
  try {
    const fresh = await S.readLibrary();
    if (turn !== latest) return; // a newer read has started, so this one may be out of date
    const { books, removed, colors, distinct, canEdit } = state;
    const unchanged = !$('library').hidden && JSON.stringify(fresh) === JSON.stringify({ books, removed, colors, distinct, canEdit });
    const at = new Date();
    if (!unchanged) {
      Object.assign(state, fresh);
      state.duplicates = L.duplicateIds(state.books, state.distinct);
    }
    await store.save({ ...fresh, at });
    if (!unchanged) showLibrary(); // otherwise keep the reader's place in the list
    synced(at);
  } catch (e) {
    if (turn === latest) sync(state.books.length ? 'Not up to date' : '');
    throw e;
  }
}

function synced(at) {
  const d = new Date(at);
  const sameDay = d.toDateString() === new Date().toDateString();
  sync(`Synced ${sameDay ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString()}`);
}

/* ---------- The list ---------- */

/** Leave out unused fields, apart from the kept ones. One comes back once a book has a value for it. */
function listFields() {
  state.fields = L.usedFields(state.books);
  if (!state.fields.includes(state.column)) state.column = '';
  $('column').replaceChildren(el('option', { value: '', textContent: 'All main fields' }),
    ...state.fields.map((c) => el('option', { value: c, textContent: c })));
  $('column').value = state.column;
  $('query').placeholder = state.column ? `Search ${state.column}` : 'Search books';
}

function showLibrary() {
  $('start').hidden = true;
  $('library').hidden = false;
  $('refresh').hidden = $('menu-open').hidden = false;
  $('share').hidden = !state.canEdit;
  listFields();
  render();
}

function render() {
  const removedView = state.view === 'removed';
  document.querySelector('.filters').hidden = $('open-colors').hidden = removedView;
  $('add').hidden = removedView || !state.canEdit;
  $('removed-bar').hidden = !removedView;
  const marked = state.books.filter((b) => L.isDistinct(b, state.distinct));
  if (state.filter === 'marked' && !marked.length) state.filter = 'duplicates';
  const markedView = state.filter === 'marked';
  $('duplicates-bar').hidden = removedView || !state.canEdit || !(markedView || (state.filter === 'duplicates' && (state.duplicates.size || marked.length)));
  $('duplicates-about').textContent = markedView ? 'You marked these books as not duplicates.'
    : state.duplicates.size ? 'These books share an ISBN and format with another book.' : '';
  $('clean').hidden = markedView || !state.duplicates.size;
  $('show-marked').hidden = !marked.length;
  $('show-marked').textContent = markedView ? 'Back to possible duplicates' : `Show ${marked.length.toLocaleString()} marked as not duplicates`;

  let books = removedView ? state.removed : state.books;
  if (!removedView && state.filter === 'duplicates') books = books.filter((b) => state.duplicates.has(b['Book ID']));
  else if (!removedView && markedView) books = marked;
  else if (!removedView && state.filter !== 'all') books = books.filter((b) => b.Format === state.filter);
  const total = books.length;
  const labels = removedView ? {} : state.labels;
  books = L.withLabels(books, labels);
  const labelled = Object.keys(labels).length > 0;
  const pairs = !removedView && state.filter === 'duplicates';
  const ranks = state.query ? L.rankBooks(books, state.column, state.query) : null;
  const inText = ranks ? [...ranks.values()].filter((r) => r === L.IN_TEXT).length : 0;
  if (ranks) books = books.filter((b) => ranks.has(b) && (state.deep || ranks.get(b) !== L.IN_TEXT));
  const best = Boolean(ranks) && state.best && !pairs;
  if (state.column !== 'Author(s)') state.letter = '';
  showLetters(books);
  if (state.letter) books = books.filter((b) => L.authorLetter(b) === state.letter);
  showChosen(labels);
  showStatuses();
  showReading();
  if (pairs) {
    // Keep each pair side by side.
    state.results = [...books].sort((a, b) => a['ISBN-13'].localeCompare(b['ISBN-13']));
  } else state.results = L.sortBooks(books, state.sort, state.dir);
  if (best) state.results.sort((a, b) => ranks.get(a) - ranks.get(b)); // equal matches keep the chosen order

  $('count').textContent = state.query || labelled || state.letter
    ? `${books.length.toLocaleString()} of ${total.toLocaleString()} books match`
    : `${total.toLocaleString()} ${total === 1 ? 'book' : 'books'}`;
  document.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.filter === (markedView ? 'duplicates' : state.filter)));
  // "Best match" is offered only during a search.
  const offered = $('sort').querySelector('[value=best]');
  if (ranks && !pairs) { if (!offered) $('sort').prepend(el('option', { value: 'best', textContent: 'Best match' })); } else offered?.remove();
  $('sort').value = best ? 'best' : state.sort;
  const kind = { cover: ['Low to high', 'High to low'], market: ['Low to high', 'High to low'], added: ['Oldest first', 'Newest first'] }[state.sort] || ['A to Z', 'Z to A'];
  $('direction').textContent = best ? 'Best first' : state.dir === 1 ? kind[0] : kind[1];
  $('sort').disabled = pairs;
  $('direction').disabled = pairs || best;

  $('empty').hidden = books.length > 0;
  $('empty').textContent = state.letter ? `No books match with a last name under ${state.letter}. Try another letter, or All.`
    : labelled ? 'No books match all of these. Try removing a filter above.'
    : state.query ? state.column ? 'No books match. Try another word, or search all main fields.'
      : inText ? 'No books match by title, author, genre or other main fields.' : 'No books match. Try another word.'
    : removedView ? 'Books you remove will appear here.'
    : state.filter === 'duplicates' ? 'No possible duplicates.' : 'No books here yet.';
  // A different list starts at page 1. The same one, after a save or refresh, keeps the reader's page.
  const { view, filter, column, query, sort, dir, letter } = state;
  const showing = JSON.stringify([view, filter, labels, column, query, sort, dir, best, letter]);
  if (showing !== state.showing) state.page = 1;
  state.showing = showing;
  $('shelf').hidden = !books.length;
  layOut();
  showPage();
  $('deeper').hidden = !inText;
  $('deeper').textContent = state.deep ? 'Hide matches from descriptions and notes'
    : `Show ${inText.toLocaleString()} ${books.length ? 'more ' : ''}from descriptions and notes`;
}

/** The books being read now, above everything else. */
function showReading() {
  const books = L.currentlyReading(state.books);
  $('reading').hidden = state.view === 'removed' || (!books.length && !state.canEdit);
  $('reading-none').hidden = books.length > 0;
  $('reading-list').hidden = !books.length;
  $('reading-list').replaceChildren(...books.map((book) => el('li', {}, el('button', { type: 'button', onclick: () => openEditor(book) },
    spineFor(book), el('span', {}, el('b', { textContent: book.Title || 'Untitled' }), el('small', { textContent: book['Author(s)'] || 'Unknown author' }))))));
}

const ANY = 'any'; // option values are prefixed, so no status in the sheet can clash with it
function showStatuses() {
  const chosen = state.labels.Status;
  const options = L.statusCounts(state.books).filter((s) => s.count || L.STATUSES.includes(s.status) || s.status === chosen);
  $('status').replaceChildren(el('option', { value: ANY, textContent: 'Any status' }),
    ...options.map(({ status, count }) => el('option', { value: `=${status}`, textContent: `${status || 'Not set'} (${count.toLocaleString()})` })));
  const current = options.find((s) => chosen !== undefined && L.fold(s.status).trim() === L.fold(chosen).trim());
  $('status').value = current ? `=${current.status}` : ANY;
  $('status').classList.toggle('on', chosen !== undefined);
}
$('status').onchange = (e) => {
  const { Status: _, ...rest } = state.labels;
  state.labels = e.target.value === ANY ? rest : { ...rest, Status: e.target.value.slice(1) };
  render();
};

/* Clicking an author, genre, sub-genre or status narrows the list to it */

function filterBy(column, value) {
  state.labels = { ...state.labels, [column]: value };
  render();
  $('chosen').querySelector(`[data-label="${column}"]`).focus(); // also brings the filters into view
}

function showChosen(labels) {
  const names = { 'Author(s)': 'Author' };
  const chips = Object.entries(labels).map(([column, chosen]) => {
    const value = chosen || 'Not set';
    const chip = el('button', { type: 'button', className: 'chip' }, el('span', { textContent: `${names[column] || column}: ` }), el('b', { textContent: value }), ' ×');
    chip.dataset.label = column;
    chip.setAttribute('aria-label', `Remove filter ${names[column] || column}: ${value}`);
    chip.onclick = () => { const { [column]: _, ...rest } = state.labels; state.labels = rest; render(); };
    return chip;
  });
  if (chips.length > 1) chips.push(el('button', { type: 'button', className: 'clear', textContent: 'Clear all', onclick: () => { state.labels = {}; render(); } }));
  $('chosen').hidden = !chips.length;
  $('chosen').replaceChildren(...chips);
}

function label(column, value) {
  const button = el('button', { type: 'button', className: 'label', textContent: value, title: `Show only ${value}` });
  button.onclick = () => filterBy(column, value);
  return button;
}

/** A field's text, with clickable labels where it has any. */
function contents(book, column) {
  const value = book[column];
  if (!value || state.view === 'removed' || !L.LABEL_FIELDS.includes(column)) return [value || '–'];
  if (column !== 'Author(s)') return [label(column, value)];
  return L.authorParts(value).map((p) => (p.isName ? label(column, p.text) : p.text));
}

/* Pages */

const pageCount = () => Math.max(1, Math.ceil(state.results.length / state.perPage));

function showPage() {
  const pages = pageCount();
  state.page = Math.min(Math.max(1, state.page), pages);
  const start = (state.page - 1) * state.perPage;
  $('list').replaceChildren(...state.results.slice(start, start + state.perPage).map(rowFor));
  for (const pager of document.querySelectorAll('.pager')) {
    pager.hidden = state.results.length <= PAGE_SIZES[0];
    const part = (name) => pager.querySelector(`[data-part=${name}]`);
    part('previous').disabled = state.page === 1;
    part('next').disabled = state.page === pages;
    part('page').value = state.page;
    part('page').max = pages;
    part('pages').textContent = `of ${pages.toLocaleString()}`;
    part('size').value = state.perPage;
  }
}

/** Go to a page. From below the list, go back to its top as well. */
function goTo(page, fromBelow) {
  state.page = page;
  showPage();
  if (!fromBelow) return;
  $('count').scrollIntoView({ block: 'start' });
  $('count').focus({ preventScroll: true });
}

for (const pager of document.querySelectorAll('.pager')) {
  const below = pager.id === 'pager-below';
  const button = (part, textContent, step) => {
    const b = el('button', { type: 'button', textContent, onclick: () => goTo(state.page + step, below) });
    b.dataset.part = part;
    return b;
  };
  const page = el('input', { type: 'number', min: 1, step: 1, inputMode: 'numeric', autocomplete: 'off' });
  page.dataset.part = 'page';
  page.onfocus = () => page.select();
  page.onchange = () => {
    const wanted = Math.round(Number(page.value));
    if (page.value.trim() && wanted !== state.page) goTo(wanted, below); else page.value = state.page;
  };
  const pages = el('span');
  pages.dataset.part = 'pages';
  const size = el('select', {}, ...PAGE_SIZES.map((n) => el('option', { value: n, textContent: n })));
  size.dataset.part = 'size';
  size.onchange = () => {
    const first = (state.page - 1) * state.perPage; // stay near the same book
    state.perPage = Number(size.value);
    localStorage.setItem('perPage', state.perPage);
    goTo(Math.floor(first / state.perPage) + 1, below);
  };
  pager.append(el('div', {}, button('previous', 'Previous', -1), el('label', {}, 'Page ', page), pages, button('next', 'Next', 1)),
    el('label', {}, 'Books per page ', size));
}

/* Authors by the first letter of their last name, while searching the author column */

$('letters').append(...['', ...L.LETTER_CHOICES].map((letter) => {
  const button = el('button', { type: 'button', textContent: letter || 'All', onclick: () => { state.letter = letter; render(); } });
  button.dataset.letter = letter;
  if (letter === '#') { button.title = 'Other, or no author'; button.setAttribute('aria-label', 'Other, or no author'); }
  return button;
}));

function showLetters(books) {
  $('letters').hidden = state.column !== 'Author(s)';
  if ($('letters').hidden) return;
  const used = new Set(books.map(L.authorLetter));
  for (const button of $('letters').querySelectorAll('button')) {
    const { letter } = button.dataset;
    button.setAttribute('aria-pressed', letter === state.letter);
    button.disabled = Boolean(letter) && letter !== state.letter && !used.has(letter);
  }
}

/* What each row shows */

const narrow = window.matchMedia('(max-width: 760px)');
const savedColumns = () => { try { return JSON.parse(localStorage.getItem('columns')); } catch { return null; } };
function shownColumns() {
  const saved = savedColumns();
  const chosen = Array.isArray(saved) ? saved : narrow.matches ? L.NARROW_VIEW : L.WIDE_VIEW;
  const list = L.VIEW_COLUMNS.filter((c) => chosen.includes(c) && state.fields.includes(c));
  return state.view === 'removed' ? [...list, 'Removed On'] : list;
}
const minWidth = (c) => (L.LONG_FIELDS.includes(c) || c === 'Source URL' ? 230
  : ['Page Count', 'Copies', 'Format', 'Rating'].includes(c) ? 84 : ['Date Added', 'Removed On'].includes(c) ? 104 : 128);
const genreColor = (genre) => state.colors[genre] || L.defaultColor(genre);

/** Column headings, and the track sizes every row shares so they line up. */
function layOut() {
  const columns = shownColumns().filter((c) => c !== 'Author(s)');
  const shelf = $('shelf');
  shelf.style.setProperty('--tracks', ['26px', 'minmax(230px, 2.4fr)', ...columns.map((c) => `minmax(${minWidth(c)}px, 1fr)`)].join(' '));
  shelf.style.setProperty('--least', `${26 + 230 + 28 + columns.reduce((n, c) => n + minWidth(c) + 14, 14)}px`);
  shelf.classList.toggle('restoring', state.canEdit && (state.view === 'removed' || ['duplicates', 'marked'].includes(state.filter)));
  $('heads').replaceChildren(el('span'), ...['Title', ...columns].map((c) => el('span', { textContent: c })));
}

/** A spine as thick as the book: page count sets its width, genre its color. */
function spineFor(book) {
  const pages = Number(String(book['Page Count']).replace(/\D/g, '')) || 0;
  const spine = el('span', { className: 'spine' });
  spine.style.width = `${Math.min(24, Math.max(6, pages / 32))}px`;
  spine.style.setProperty('--spine', genreColor(book.Genre));
  spine.setAttribute('aria-hidden', 'true');
  return spine;
}

function rowFor(book) {
  const spine = spineFor(book);
  const columns = shownColumns();
  const removed = state.view === 'removed';
  const title = el('b', { textContent: book.Title || 'Untitled' });
  // The title's button covers the whole row, underneath the labels.
  const name = el('div', { className: 'name' }, removed ? title : el('button', { type: 'button', className: 'open', onclick: () => openEditor(book) }, title));
  if (columns.includes('Author(s)')) name.append(el('span', {}, ...(book['Author(s)'] ? contents(book, 'Author(s)') : ['Unknown author'])));
  const cells = columns.filter((c) => c !== 'Author(s)').map((c) => el('span', { className: `cell${book[c] ? '' : ' blank'}` },
    el('small', { textContent: `${c} ` }), ...contents(book, c)));
  const row = el('div', { className: 'row' }, spine, name, el('div', { className: 'cells' }, ...cells));

  if (removed && state.canEdit) {
    const restore = el('button', { type: 'button', textContent: 'Restore' });
    restore.setAttribute('aria-label', `Restore ${book.Title}`);
    restore.onclick = () => change(restore, () => S.restoreBook(book['Book ID']), `Restored “${book.Title}”.`);
    return el('li', {}, row, restore);
  }
  if (!removed && state.canEdit && ['duplicates', 'marked'].includes(state.filter)) {
    const undo = state.filter === 'marked';
    const mark = el('button', { type: 'button', textContent: undo ? 'Undo' : 'Not a duplicate' });
    mark.setAttribute('aria-label', undo ? `Undo not a duplicate: ${book.Title}` : `Not a duplicate: ${book.Title}`);
    mark.onclick = () => markDistinct(mark, [book], undo);
    return el('li', {}, row, mark);
  }
  return el('li', {}, row);
}

/* ---------- Choosing columns ---------- */

function openColumns() {
  const shown = shownColumns();
  const box = (c) => {
    const input = el('input', { type: 'checkbox', value: c, checked: shown.includes(c) });
    input.onchange = () => {
      const chosen = [...$('columns').querySelectorAll('input:checked')].map((i) => i.value);
      localStorage.setItem('columns', JSON.stringify(chosen));
      render();
    };
    return el('label', {}, input, c === 'Author(s)' ? 'Author(s), under the title' : c);
  };
  $('column-boxes').replaceChildren(...L.VIEW_COLUMNS.filter((c) => state.fields.includes(c)).map(box));
  if (!$('columns').open) $('columns').showModal();
}
$('open-columns').onclick = openColumns;
$('columns-done').onclick = () => $('columns').close();
$('columns-reset').onclick = () => { localStorage.removeItem('columns'); render(); openColumns(); };
narrow.addEventListener('change', () => { if (!$('library').hidden) render(); });

/* ---------- Choosing colors ---------- */

const colorInputs = () => [...$('color-rows').querySelectorAll('input')];
function colorChanges() {
  const changes = {};
  for (const input of colorInputs()) {
    const { genre } = input.dataset;
    if (input.value !== genreColor(genre).toLowerCase()) changes[genre] = input.value === L.defaultColor(genre) ? null : input.value;
  }
  return changes;
}
function openColors() {
  const counts = new Map();
  for (const b of state.books) if (b.Genre) counts.set(b.Genre, (counts.get(b.Genre) || 0) + 1);
  $('colors-error').hidden = true;
  $('color-rows').replaceChildren(...[...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([genre, n]) => {
    const input = el('input', { type: 'color', value: genreColor(genre), disabled: !state.canEdit });
    input.dataset.genre = genre;
    return el('label', {}, input, el('span', { textContent: genre }), el('small', { textContent: `${n.toLocaleString()} ${n === 1 ? 'book' : 'books'}` }));
  }));
  $('colors-save').hidden = $('colors-reset').hidden = $('colors-help').hidden = !state.canEdit;
  $('colors-cancel').textContent = state.canEdit ? 'Cancel' : 'Close';
  $('colors').showModal();
}
async function closeColors() {
  if (state.busy) return;
  if (Object.keys(colorChanges()).length && !await ask('Discard your color changes?', 'Your new colors have not been saved.', 'Discard changes')) return;
  $('colors').close();
}
$('open-colors').onclick = openColors;
$('colors-cancel').onclick = closeColors;
$('colors').addEventListener('cancel', (e) => { e.preventDefault(); closeColors(); });
$('colors-reset').onclick = () => colorInputs().forEach((i) => { i.value = L.defaultColor(i.dataset.genre); });
$('colors-save').onclick = async () => {
  const changes = colorChanges();
  if (!Object.keys(changes).length) { $('colors').close(); return; }
  $('colors-error').hidden = true;
  const ok = await change($('colors-save'), () => S.saveColors(changes), 'Colors saved.', (e) => {
    $('colors-error').textContent = e.message;
    $('colors-error').hidden = false;
    $('colors-error').scrollIntoView({ block: 'nearest' });
  });
  if (ok) $('colors').close();
};

/* ---------- Changing books ---------- */

/** Write, then re-read the sheet. Returns true when the write landed. */
async function change(button, write, done, onError = (e) => toast(e.message)) {
  if (state.busy) return false;
  state.busy = button.disabled = true;
  const label = button.textContent;
  button.textContent = 'Saving…';
  let written = false;
  try {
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
  button.textContent = label;
  return written;
}

let editing = null; // { original, isNew }

function fieldFor(column, value) {
  const id = `f-${L.COLUMNS.indexOf(column)}`;
  let input;
  if (column === 'Format') {
    input = el('select', {}, ...[...new Set(['Physical', 'eBook', value])].filter(Boolean).map((f) => el('option', { textContent: f, value: f })));
  } else if (column === 'Status') {
    // Any other value already in the sheet stays listed, so opening a book never changes it.
    input = el('select', {}, ...[...new Set(['', ...L.STATUSES, value])].map((s) => el('option', { textContent: s || 'Not set', value: s })));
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
  const wide = ['Title', 'Author(s)', 'Source URL'].includes(column) || L.LONG_FIELDS.includes(column);
  return el('div', { className: `field${wide ? ' wide' : ''}` }, el('label', { htmlFor: input.id, textContent: column === 'Title' ? 'Title (required)' : column }), input, ...extra);
}

/** Open a book, or a new one. A scanned book starts with the fields found for it. */
function openEditor(book, found = {}, note = '') {
  const original = book ? { ...L.blankBook(), ...book }
    : { ...L.blankBook(), 'Book ID': L.newId(), Format: 'Physical', Copies: '1', Status: 'To be Read', 'Date Added': L.today(), 'Source Tab': 'Added in app', ...found };
  editing = { original, isNew: !book };
  $('editor-title').textContent = !state.canEdit ? 'Book details' : book ? 'Edit book' : 'Add book';
  $('save').textContent = book ? 'Save changes' : 'Add book';
  $('remove').hidden = !book || !state.canEdit;
  $('save').hidden = !state.canEdit;
  $('editor-error').hidden = true;
  $('editor-note').textContent = note;
  $('editor-note').hidden = !note;
  $('main-fields').replaceChildren(...L.MAIN_FIELDS.map((c) => fieldFor(c, original[c])));
  $('more-fields').replaceChildren(...state.fields.filter((c) => !L.MAIN_FIELDS.includes(c)).map((c) => fieldFor(c, original[c])));
  if (!state.canEdit) for (const f of $('form').querySelectorAll('[name]')) { if (f.tagName === 'SELECT') f.disabled = true; else f.readOnly = true; }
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

/* Books that share an ISBN but aren't duplicates */

async function markDistinct(button, books, undo = false, onError) {
  const top = window.scrollY;
  const marks = Object.fromEntries(books.map((b) => [b['Book ID'], undo ? null : L.duplicateKey(b)]));
  const what = books.length === 1 ? `“${books[0].Title}”` : plural(books.length);
  const ok = await change(button, () => S.saveDistinct(marks), undo ? `${what} can be listed as a duplicate again.` : `Marked ${what} as not a duplicate.`, onError);
  window.scrollTo(0, top); // keep the reader's place
  return ok;
}
$('show-marked').onclick = () => { state.filter = state.filter === 'marked' ? 'duplicates' : 'marked'; render(); };

/* Removing duplicates in one go */

let plan = [];
let stopCleaning = false;
const leftAlone = new Set(); // kept books whose sets were unticked, remembered if the list is shown again
const plural = (n) => `${n.toLocaleString()} ${n === 1 ? 'book' : 'books'}`;
const extrasIn = (boxes) => [...boxes].flatMap((i) => plan[i.value].extras.map((x) => x.book));
const chosenExtras = () => extrasIn($('cleaning-list').querySelectorAll('input:checked'));
// Marking all but the kept book clears the set, and still lets a copy added later show up beside the kept one.
const untickedExtras = () => extrasIn($('cleaning-list').querySelectorAll('input:not(:checked)'));

function countExtras() {
  const n = chosenExtras().length;
  $('cleaning-go').textContent = `Remove ${plural(n)}`;
  $('cleaning-go').disabled = !n;
  $('cleaning-mark').hidden = !untickedExtras().length;
}

function cleaningError(message) {
  $('cleaning-error').textContent = message;
  $('cleaning-error').hidden = !message;
  if (message) $('cleaning-error').scrollIntoView({ block: 'nearest' });
}

function listPlan() {
  // Sets whose titles differ may not be true duplicates, so they come first.
  plan = L.duplicatePlan(state.books, state.distinct).sort((a, b) => b.titlesDiffer - a.titlesDiffer);
  const line = (text, className = '') => el('span', { textContent: text, className });
  const about = (b) => `${b.Title || 'Untitled'} (${L.filledFields(b).length} details)`;
  $('cleaning-list').replaceChildren(...plan.map(({ keep, extras, titlesDiffer }, i) => el('li', {}, el('label', {},
    el('input', { type: 'checkbox', value: i, checked: !leftAlone.has(keep['Book ID']), onchange: (e) => {
      if (e.target.checked) leftAlone.delete(keep['Book ID']); else leftAlone.add(keep['Book ID']);
      countExtras();
    } }),
    el('span', {}, el('b', { textContent: `Keep ${about(keep)}` }),
      line([keep['Author(s)'], keep.Format, keep['ISBN-13'] || keep.ISBN].filter(Boolean).join(' · ')),
      ...(titlesDiffer ? [line('The titles are different. Check that these are the same book.', 'warn')] : []),
      ...extras.flatMap(({ book, onlyIn }) => [line(`Remove ${about(book)}`),
        ...(onlyIn.length ? [line(`Only the removed copy has: ${onlyIn.join(', ')}`, 'warn')] : [])]))))));
  countExtras();
}

$('clean').onclick = async () => {
  if (state.busy) return;
  $('clean').disabled = true;
  try {
    await refresh(); // choose from what the sheet holds now
    listPlan();
    cleaningError('');
    if (plan.length) $('cleaning').showModal(); else toast('No duplicates left.');
  } catch (e) { toast(e.message); }
  $('clean').disabled = false;
};

$('cleaning-mark').onclick = async () => {
  if (state.busy) return;
  cleaningError('');
  const boxes = $('cleaning-list').querySelectorAll('input');
  boxes.forEach((b) => { b.disabled = true; });
  $('cleaning-go').disabled = $('cleaning-cancel').disabled = true;
  const ok = await markDistinct($('cleaning-mark'), untickedExtras(), false, (e) => cleaningError(e.message));
  $('cleaning-cancel').disabled = false;
  $('cleaning-cancel').textContent = 'Cancel';
  boxes.forEach((b) => { b.disabled = false; });
  countExtras();
  if (!ok) return;
  listPlan();
  if (!plan.length) $('cleaning').close();
};

$('cleaning-go').onclick = async () => {
  if (state.busy) return;
  const extras = chosenExtras();
  const boxes = $('cleaning-list').querySelectorAll('input');
  state.busy = $('cleaning-go').disabled = true;
  stopCleaning = false;
  boxes.forEach((b) => { b.disabled = true; });
  $('cleaning-cancel').textContent = 'Stop';
  $('cleaning-mark').hidden = true;
  cleaningError('');
  let done = 0;
  let problem = '';
  for (const book of extras) {
    if (stopCleaning) break;
    $('cleaning-go').textContent = `Removing ${done + 1} of ${extras.length}…`;
    try { await S.removeBook(book['Book ID']); } catch (e) {
      if (!(e instanceof S.ConflictError)) { problem = e.message; break; } // a conflict means it's already gone
    }
    done++;
  }
  let stale = false;
  try { await refresh(); } catch { stale = true; }
  state.busy = false;
  $('cleaning-cancel').disabled = false;
  $('cleaning-cancel').textContent = 'Cancel';
  if (problem && !stale) {
    listPlan();
    cleaningError(`Removed ${done} of ${extras.length}, then stopped. ${problem}`);
    if (plan.length) return;
  }
  $('cleaning').close();
  toast(`Removed ${plural(done)}${done < extras.length ? ` of ${extras.length}` : ''}.${stale ? " The list couldn't refresh, so tap Refresh." : ' You can restore them from Menu > Removed books.'}`);
};

function closeCleaning() {
  if (!state.busy) { $('cleaning').close(); return; }
  stopCleaning = true; // finishes the book being moved first
  $('cleaning-cancel').disabled = true;
  $('cleaning-cancel').textContent = 'Stopping…';
}
$('cleaning-cancel').onclick = closeCleaning;
$('cleaning').addEventListener('cancel', (e) => { e.preventDefault(); closeCleaning(); });

async function closeEditor() {
  if (state.busy) return;
  if (Object.keys(formChanges()).length && !await ask('Discard your changes?', 'What you typed will be lost.', 'Discard changes')) return;
  $('editor').close();
}
$('editor-close').onclick = closeEditor;
$('editor').addEventListener('cancel', (e) => { e.preventDefault(); closeEditor(); });

/* ---------- Toolbar ---------- */

$('sort').append(...Object.entries(L.SORTS).map(([value, s]) => el('option', { value, textContent: s.label })));

let typing;
$('query').oninput = (e) => {
  clearTimeout(typing);
  typing = setTimeout(() => {
    const query = e.target.value.trim();
    if (query === state.query) return;
    if (!state.query) state.best = true; // each new search starts with the best matches
    state.query = query;
    state.deep = false;
    render();
  }, 150);
};
$('column').onchange = (e) => {
  state.column = e.target.value;
  state.deep = false;
  $('query').placeholder = state.column ? `Search ${state.column}` : 'Search books';
  render();
};
$('sort').onchange = (e) => {
  state.best = e.target.value === 'best';
  if (!state.best) { state.sort = e.target.value; state.dir = L.SORTS[state.sort].dir; }
  render();
};
$('direction').onclick = () => { state.dir *= -1; render(); };
document.querySelectorAll('[data-filter]').forEach((b) => { b.onclick = () => { state.filter = b.dataset.filter; render(); }; });
/* Adding: by hand, or from the barcode */

let hasCamera = false;
$('add').onclick = async () => {
  hasCamera = await scan.canScan();
  $('scan-about').textContent = hasCamera ? 'Point the camera at the barcode to fill in the details' : 'Type the ISBN or use a USB scanner to fill in the details';
  if (!$('adding').open) $('adding').showModal();
};
$('adding-close').onclick = () => $('adding').close();
$('add-manual').onclick = () => { $('adding').close(); openEditor(null); };
$('add-scan').onclick = () => { $('adding').close(); openScan(); };

let scanTurn = 0; // answers for an earlier scan are ignored
function scanStatus(text, ...buttons) {
  $('scan-status').textContent = text;
  $('scan-actions').replaceChildren(...buttons.map(([label, work], i) => el('button', { type: 'button', textContent: label, className: i ? '' : 'primary', onclick: work })));
}

function openScan() {
  scanTurn++;
  $('scan-title').textContent = hasCamera ? 'Scan a book' : 'Look up a book';
  $('isbn').value = '';
  $('isbn-form').hidden = false;
  scanStatus('');
  if (!$('scan').open) $('scan').showModal();
  $('finder').hidden = !hasCamera;
  if (!hasCamera) { $('isbn').focus(); return; }
  $('scan-close').focus(); // keeps the phone's keyboard out of the way
  scan.startCamera($('camera'), (code) => {
    const isbn = scan.toIsbn13(code);
    if (isbn) findBook(isbn);
    else scanStatus("That isn't a book barcode. Look for the one that starts with 978 or 979.");
  }).catch((e) => {
    $('finder').hidden = true;
    if (!$('scan').open) return;
    scanStatus(e.name === 'NotAllowedError'
      ? "The app isn't allowed to use the camera. Allow it in your browser's settings for this site, or type the ISBN."
      : "The camera couldn't start. You can type the ISBN instead.");
  });
}

$('isbn-form').onsubmit = (event) => {
  event.preventDefault();
  const isbn = scan.toIsbn13($('isbn').value);
  if (isbn) findBook(isbn);
  else { scanStatus("That isn't a complete ISBN. Check the 10 or 13 digits near the barcode."); $('isbn').select(); }
};

/** Turn the camera off and drop any lookup still running, then close. */
function closeScan() {
  scanTurn++;
  scan.stopCamera($('camera'));
  $('scan').close();
}

function finishScan(book, fields, note) {
  closeScan();
  openEditor(book, fields, note);
}

/** Check for a copy already in the library, then look the book up. */
function findBook(isbn) {
  scan.stopCamera($('camera'));
  $('finder').hidden = $('isbn-form').hidden = true;
  const [owned, ...others] = scan.booksWithIsbn(state.books, isbn);
  if (!owned) { fetchBook(isbn); return; }
  scanStatus(`You already have “${owned.Title}” (${owned.Format || 'no format'})${others.length ? ` and ${others.length} more with this ISBN` : ''}.`,
    ['Open it', () => finishScan(owned)], ['Add another anyway', () => fetchBook(isbn)], ['Scan another book', openScan], ['Cancel', closeScan]);
}

async function fetchBook(isbn) {
  const turn = ++scanTurn;
  const byHand = ['Enter details myself', () => finishScan(null, { ISBN: isbn, 'ISBN-13': isbn })];
  if (!navigator.onLine) { scanStatus("You're offline. Looking up a book needs a connection.", ['Try again', () => fetchBook(isbn)], byHand); return; }
  scanStatus(`Looking up ${isbn}…`);
  try {
    const result = await scan.lookUp(isbn, state.books);
    if (turn !== scanTurn) return;
    if (!result) { scanStatus(`Open Library has no details for ${isbn}.`, byHand, ['Scan another book', openScan]); return; }
    finishScan(null, result.fields, `Details from Open Library. Check them before adding.${result.choices.length ? ` Possible genres: ${result.choices.join(', ')}.` : ''}`);
  } catch {
    if (turn === scanTurn) scanStatus("Couldn't reach Open Library.", ['Try again', () => fetchBook(isbn)], byHand);
  }
}

$('scan-close').onclick = closeScan;
$('scan').addEventListener('cancel', (e) => { e.preventDefault(); closeScan(); }); // Escape, or Back on a phone
document.addEventListener('visibilitychange', () => {
  if ($('finder').hidden || !$('scan').open) return;
  if (document.hidden) scan.stopCamera($('camera')); else openScan();
});
$('deeper').onclick = () => {
  const top = window.scrollY;
  state.deep = !state.deep;
  render();
  window.scrollTo(0, top); // keep the reader's place
};
$('show-removed').onclick = () => { $('menu').hidePopover(); state.view = 'removed'; render(); };
$('back').onclick = () => { state.view = 'library'; render(); };
$('refresh').onclick = async () => {
  $('refresh').disabled = true; // saving is still allowed meanwhile
  try { await refresh(); } catch (e) { toast(e.message); }
  $('refresh').disabled = false;
};

/** Each device remembers its own look. */
function markLook() {
  const look = window.setLook(localStorage.getItem('look'));
  document.querySelectorAll('[data-look]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.look === look));
}
document.querySelectorAll('[data-look]').forEach((b) => b.onclick = () => {
  localStorage.setItem('look', b.dataset.look);
  markLook();
});
markLook();

$('forget').onclick = async () => {
  $('menu').hidePopover();
  if (!await ask('Disconnect this device?', 'This deletes the key and the saved copy on this device. You\'ll need the address and key, or a link, to connect again. Your spreadsheet is not affected.', 'Disconnect')) return;
  S.forgetConnection();
  await store.clear();
  location.reload();
};

/* Connecting another device */

async function copyLink(button, getLink, done) {
  button.disabled = true;
  try {
    const link = await getLink();
    try { await navigator.clipboard.writeText(link); toast(done); } catch { window.prompt('Copy this link:', link); }
  } catch (e) { toast(e.message); }
  button.disabled = false;
}
$('share').onclick = () => { $('menu').hidePopover(); $('devices').showModal(); };
$('devices-close').onclick = () => $('devices').close();
$('copy-edit').onclick = (e) => copyLink(e.target, S.editLink, 'Full-access link copied. Send it only to yourself.');
$('copy-view').onclick = (e) => copyLink(e.target, S.viewLink, 'View-only link copied.');

let installPrompt;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; $('install').hidden = false; });
$('install').onclick = () => { $('menu').hidePopover(); installPrompt?.prompt(); $('install').hidden = true; };

/* ---------- Start ---------- */

async function start() {
  if (demo) await (await import('/dev/fake-sheet.js')).install();
  if ('serviceWorker' in navigator && !isLocal) navigator.serviceWorker.register('sw.js');

  if (await followLink()) return;
  if (!S.connected()) return showConnect();
  const saved = await store.load();
  if (saved) {
    Object.assign(state, { books: saved.books, removed: saved.removed, colors: saved.colors || {}, distinct: saved.distinct || {}, canEdit: saved.canEdit !== false, duplicates: L.duplicateIds(saved.books, saved.distinct || {}) });
    showLibrary();
    synced(saved.at);
  }
  if (!navigator.onLine && saved) return;
  if (!saved) panel(el('p', { textContent: 'Opening your library…' }));
  try { await refresh(); } catch (e) {
    if (saved) toast(e.message);
    else panel(el('p', { textContent: e.message }), ...action('Try again', refresh));
  }
}
start();
