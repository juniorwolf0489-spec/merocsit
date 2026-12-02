'use strict';

const $ = (selector) => document.querySelector(selector);
const SUBJECTS = ['All notes', 'IIT', 'Digital Logic', 'Mathematics', 'Physics', 'C Programming'];
let notes = [];
let activeSubject = 'All notes';
let selectedNoteId = null;
let editingNoteId = null;
let currentViewerImage = null;
let viewerZoom = 1;
let readingScale = 1;
let toastTimer;

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await response.json() : null;
  if (response.status === 401) {
    showLogin();
    throw new Error(data?.error || 'Please log in again.');
  }
  if (!response.ok) throw new Error(data?.error || 'Something went wrong.');
  return data;
}

function showLogin() {
  $('#appShell').classList.add('hidden');
  $('#loginScreen').classList.remove('hidden');
  $('#accessCode').value = '';
}

function showApp() {
  $('#loginScreen').classList.add('hidden');
  $('#appShell').classList.remove('hidden');
  renderSubjects();
  renderNotes();
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

// A small offline math formatter: typed fractions such as 1/2 become stacked fractions.
// It deliberately keeps the editor input plain text so it is easy to type on a phone.
function fractionHtml(numerator, denominator) {
  return `<span class="math-frac" role="math" aria-label="${escapeHtml(numerator)} over ${escapeHtml(denominator)}"><span class="math-num">${numerator}</span><span class="math-den">${denominator}</span></span>`;
}

function formatMathLine(line) {
  let safe = escapeHtml(line);
  // Fractions with grouped expressions, e.g. (x+1)/(x-2), 1/(x+2), (a+b)/2.
  safe = safe.replace(/\(([^()\n]{1,70})\)\s*\/\s*\(([^()\n]{1,70})\)/g, (_m, n, d) => fractionHtml(n, d));
  safe = safe.replace(/\(([^()\n]{1,70})\)\s*\/\s*([A-Za-z0-9.]+)/g, (_m, n, d) => fractionHtml(n, d));
  safe = safe.replace(/([A-Za-z0-9.]+)\s*\/\s*\(([^()\n]{1,70})\)/g, (_m, n, d) => fractionHtml(n, d));
  // Simple fractions: 1/2, a/b, 3x/4y (keeps spaces around division as an operator).
  safe = safe.replace(/\b([A-Za-z0-9.]+)\s*\/\s*([A-Za-z0-9.]+)\b/g, (_m, n, d) => fractionHtml(n, d));
  safe = safe.replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>');
  safe = safe.replace(/\^([A-Za-z0-9+-]+)/g, '<sup>$1</sup>');
  safe = safe.replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>');
  safe = safe.replace(/_([A-Za-z0-9]+)/g, '<sub>$1</sub>');
  safe = safe.replace(/\b(sqrt)\(([^()]+)\)/gi, '<span class="math-root"><span class="root-symbol">√</span><span class="root-content">$2</span></span>');
  return safe || '&nbsp;';
}

function formatMathText(value = '') {
  return String(value).replace(/\r\n?/g, '\n').split('\n').map(line =>
    `<div class="math-line">${formatMathLine(line)}</div>`
  ).join('');
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatBytes(value = 0) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function noteHeading(note) {
  const explicit = (note.title || '').trim();
  if (explicit) return explicit;
  const question = (note.question || '').replace(/\s+/g, ' ').trim();
  return question.length > 72 ? `${question.slice(0, 69)}…` : question || 'Untitled question';
}

function notesForSubject() {
  const query = $('#searchInput').value.trim().toLowerCase();
  return notes.filter(note => {
    const matchesSubject = activeSubject === 'All notes' || note.subject === activeSubject;
    const haystack = `${note.title || ''} ${note.question || ''} ${note.answer || ''} ${note.subject}`.toLowerCase();
    return matchesSubject && (!query || haystack.includes(query));
  });
}

function renderSubjects() {
  const nav = $('#subjectNav');
  nav.innerHTML = SUBJECTS.map(subject => {
    const count = subject === 'All notes' ? notes.length : notes.filter(note => note.subject === subject).length;
    return `<button class="subject-link ${activeSubject === subject ? 'active' : ''}" data-subject="${escapeHtml(subject)}"><span>${escapeHtml(subject)}</span><span class="count">${count}</span></button>`;
  }).join('');
  nav.querySelectorAll('[data-subject]').forEach(button => button.addEventListener('click', () => {
    activeSubject = button.dataset.subject;
    $('#pageTitle').textContent = activeSubject;
    renderSubjects();
    renderNotes();
  }));
}

function renderNotes() {
  const filtered = notesForSubject();
  $('#resultCount').textContent = `${filtered.length} ${filtered.length === 1 ? 'question' : 'questions'} saved`;
  $('#notesGrid').innerHTML = filtered.map(note => {
    const preview = note.answer || note.question || (note.file ? `Attached: ${note.file.originalName}` : 'Open to view this note');
    const attachment = note.file ? `<span class="file-chip">▤ ${note.file.mimeType === 'application/pdf' ? 'PDF' : 'IMAGE'}</span>` : '<span class="file-chip">QUESTION + ANSWER</span>';
    return `<article class="note-card" data-note="${note.id}" tabindex="0" role="button" aria-label="Open ${escapeHtml(noteHeading(note))}"><div class="card-top"><span class="subject-chip">${escapeHtml(note.subject)}</span>${attachment}</div><h3>${escapeHtml(noteHeading(note))}</h3><p class="card-question"><strong>Question</strong><div class="card-math">${formatMathText(note.question || 'Question not available in this older note.')}</div></p><p class="note-preview"><strong>Answer preview</strong><span>${escapeHtml(preview)}</span></p><div class="card-bottom"><span>Saved ${formatDate(note.updatedAt)}</span><span class="card-arrow">Open note →</span></div></article>`;
  }).join('');
  $('#notesGrid').querySelectorAll('[data-note]').forEach(card => {
    const open = () => openNote(card.dataset.note);
    card.addEventListener('click', open);
    card.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
  });
  const empty = filtered.length === 0;
  $('#emptyState').classList.toggle('hidden', !empty);
  $('#notesGrid').classList.toggle('hidden', empty);
  if (empty) {
    const hasAny = notes.length > 0;
    $('#emptyTitle').textContent = hasAny ? 'No matching questions' : 'Your notebook is ready';
    $('#emptyText').textContent = hasAny ? 'Try another search or choose a different subject.' : 'Add your first question and answer. You can leave the title blank.';
    $('#emptyAddBtn').classList.toggle('hidden', hasAny);
  }
}

function openModal(id) { $(`#${id}`).classList.remove('hidden'); }
function closeModal(id) { $(`#${id}`).classList.add('hidden'); }

function makeNoteContent(note) {
  let body = '';
  body += `<section class="qa-block"><h3>Question</h3><div class="rich-content">${formatMathText(note.question || 'Question not available in this older note.')}</div></section>`;
  body += `<section class="qa-block answer-block"><h3>Answer / solution</h3><div class="rich-content">${formatMathText(note.answer || 'Answer not available in this older note.')}</div></section>`;
  if (note.file) {
    body += `<div class="detail-attachment"><div><strong>${escapeHtml(note.file.originalName)}</strong><small>${escapeHtml(note.file.mimeType === 'application/pdf' ? 'PDF document' : 'Image')} · ${formatBytes(note.file.size)}</small></div><button data-open-attachment="true" class="secondary-btn small-btn">Open attachment ↗</button></div>`;
  }
  return body;
}

function openNote(id) {
  const note = notes.find(item => item.id === id);
  if (!note) return;
  selectedNoteId = id;
  $('#detailSubject').textContent = note.subject.toUpperCase();
  $('#detailTitle').textContent = noteHeading(note);
  $('#detailBody').innerHTML = makeNoteContent(note);
  $('#detailBody [data-open-attachment]')?.addEventListener('click', () => openViewer(note));
  openModal('detailDialog');
}

function openReadingView() {
  const note = notes.find(item => item.id === selectedNoteId);
  if (!note) return;
  $('#readingSubject').textContent = note.subject.toUpperCase();
  $('#readingContent').innerHTML = `<div class="reading-page-heading"><p>${escapeHtml(note.subject)}</p><h1>${escapeHtml(noteHeading(note))}</h1><span>Saved ${formatDate(note.updatedAt)}</span></div>${makeNoteContent(note)}`;
  $('#readingContent [data-open-attachment]')?.addEventListener('click', () => openViewer(note));
  readingScale = 1;
  applyReadingScale();
  closeModal('detailDialog');
  openModal('readingDialog');
  $('#readingScroll').scrollTop = 0;
}

function applyReadingScale() {
  $('#readingContent').style.setProperty('--reading-scale', String(readingScale));
}

function openViewer(note) {
  const fileUrl = `/api/files/${encodeURIComponent(note.file.storedName)}`;
  $('#viewerName').textContent = note.file.originalName;
  const stage = $('#viewerStage');
  if (note.file.mimeType === 'application/pdf') {
    currentViewerImage = null;
    stage.innerHTML = `<iframe title="${escapeHtml(note.file.originalName)}" src="${fileUrl}#toolbar=1&navpanes=0&view=FitH"></iframe>`;
    $('#zoomOutBtn').disabled = true;
    $('#zoomInBtn').disabled = true;
    $('#zoomResetBtn').disabled = true;
  } else {
    stage.innerHTML = `<img id="viewerImage" src="${fileUrl}" alt="${escapeHtml(note.file.originalName)}">`;
    currentViewerImage = $('#viewerImage');
    viewerZoom = 1;
    applyImageZoom();
    $('#zoomOutBtn').disabled = false;
    $('#zoomInBtn').disabled = false;
    $('#zoomResetBtn').disabled = false;
  }
  closeModal('detailDialog');
  openModal('viewerDialog');
}

function applyImageZoom() { if (currentViewerImage) currentViewerImage.style.transform = `scale(${viewerZoom})`; }

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function updateMathPreview(input, preview) {
  const value = input.value.trim();
  preview.innerHTML = value ? formatMathText(value) : '<span class="muted">Your formatted preview will appear here as you type.</span>';
  preview.classList.remove('hidden');
}

function openNewNote() {
  editingNoteId = null;
  $('#noteFile').disabled = false;
  $('#noteForm').reset();
  $('#formTitle').textContent = 'Add a question';
  $('#saveNoteBtn').innerHTML = 'Save question &amp; answer <span>→</span>';
  $('#noteFormError').textContent = '';
  $('#noteSubject').value = activeSubject === 'All notes' ? 'IIT' : activeSubject;
  updateMathPreview($('#noteQuestion'), $('#questionPreview'));
  updateMathPreview($('#noteAnswer'), $('#answerPreview'));
  openModal('noteDialog');
  setTimeout(() => $('#noteQuestion').focus(), 50);
}

function editSelectedNote() {
  const note = notes.find(item => item.id === selectedNoteId);
  if (!note) return;
  editingNoteId = note.id;
  $('#noteForm').reset();
  $('#noteSubject').value = note.subject;
  $('#noteQuestion').value = note.question || '';
  $('#noteAnswer').value = note.answer || '';
  $('#noteFile').disabled = true;
  $('#formTitle').textContent = 'Edit question and answer';
  $('#saveNoteBtn').textContent = 'Save changes';
  $('#noteFormError').textContent = note.file ? 'The existing attachment will be kept.' : '';
  updateMathPreview($('#noteQuestion'), $('#questionPreview'));
  updateMathPreview($('#noteAnswer'), $('#answerPreview'));
  closeModal('detailDialog');
  openModal('noteDialog');
}

async function loadNotes() {
  const data = await api('/api/notes');
  notes = data.notes || [];
  renderSubjects();
  renderNotes();
}

function setTheme(theme) {
  const chosen = theme === 'dark' ? 'dark' : 'light';
  document.body.dataset.theme = chosen;
  localStorage.setItem('meronotes-theme', chosen);
  const dark = chosen === 'dark';
  $('#themeToggle').innerHTML = dark ? '☀ <span>Light mode</span>' : '☾ <span>Dark mode</span>';
  $('#themeToggle').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#111827' : '#f4f6fb');
}

$('#loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  $('#loginError').textContent = '';
  try {
    await api('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $('#accessCode').value }) });
    await loadNotes();
    showApp();
  } catch (error) { $('#loginError').textContent = error.message; }
});

$('#addBtn').addEventListener('click', openNewNote);
$('#mobileAddBtn').addEventListener('click', openNewNote);
$('#emptyAddBtn').addEventListener('click', openNewNote);
$('#searchInput').addEventListener('input', renderNotes);
$('#themeToggle').addEventListener('click', () => setTheme(document.body.dataset.theme === 'dark' ? 'light' : 'dark'));
$('#noteQuestion').addEventListener('input', () => updateMathPreview($('#noteQuestion'), $('#questionPreview')));
$('#noteAnswer').addEventListener('input', () => updateMathPreview($('#noteAnswer'), $('#answerPreview')));

$('#noteForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#saveNoteBtn');
  const errorBox = $('#noteFormError');
  errorBox.textContent = '';
  const question = $('#noteQuestion').value.trim();
  const answer = $('#noteAnswer').value.trim();
  if (!question || !answer) {
    errorBox.textContent = 'Please fill in both the question and the answer before saving.';
    (!question ? $('#noteQuestion') : $('#noteAnswer')).focus();
    return;
  }
  button.disabled = true;
  button.textContent = editingNoteId ? 'Saving changes…' : 'Saving your note…';
  try {
    let saved;
    if (editingNoteId) {
      const payload = { subject: $('#noteSubject').value, question, answer };
      saved = await api(`/api/notes/${editingNoteId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    } else {
      const form = new FormData($('#noteForm'));
      saved = await api('/api/notes', { method: 'POST', body: form });
    }
    const savedId = saved?.note?.id;
    closeModal('noteDialog');
    $('#noteFile').disabled = false;
    editingNoteId = null;
    await loadNotes();
    showToast('Saved! Your note will still be here after you restart MeroNotes.');
    if (savedId) openNote(savedId);
  } catch (error) {
    errorBox.textContent = error.message;
  } finally {
    button.disabled = false;
    button.innerHTML = editingNoteId ? 'Save changes' : 'Save question &amp; answer <span>→</span>';
  }
});

$('#editNoteBtn').addEventListener('click', editSelectedNote);
$('#readFullBtn').addEventListener('click', openReadingView);
$('#deleteNoteBtn').addEventListener('click', async () => {
  const note = notes.find(item => item.id === selectedNoteId);
  if (!note || !window.confirm('Delete this question and its answer? This also removes its attached file.')) return;
  try {
    await api(`/api/notes/${note.id}`, { method: 'DELETE' });
    closeModal('detailDialog');
    await loadNotes();
    showToast('Question deleted.');
  } catch (error) { showToast(error.message); }
});

$('#logoutBtn').addEventListener('click', async () => {
  try { await api('/api/logout', { method: 'POST' }); } catch (_) {}
  showLogin();
});

$('#zoomInBtn').addEventListener('click', () => { viewerZoom = Math.min(3, viewerZoom + .2); applyImageZoom(); });
$('#zoomOutBtn').addEventListener('click', () => { viewerZoom = Math.max(.4, viewerZoom - .2); applyImageZoom(); });
$('#zoomResetBtn').addEventListener('click', () => { viewerZoom = 1; applyImageZoom(); });
$('#fullscreenBtn').addEventListener('click', async () => {
  try {
    const target = $('.viewer-card');
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (target.requestFullscreen) await target.requestFullscreen();
  } catch (_) { showToast('Full screen is not available in this browser.'); }
});

$('#readingZoomIn').addEventListener('click', () => { readingScale = Math.min(1.8, readingScale + .1); applyReadingScale(); });
$('#readingZoomOut').addEventListener('click', () => { readingScale = Math.max(.75, readingScale - .1); applyReadingScale(); });
$('#readingZoomReset').addEventListener('click', () => { readingScale = 1; applyReadingScale(); });
$('#readingFullscreen').addEventListener('click', async () => {
  try {
    const target = $('.reading-card');
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (target.requestFullscreen) await target.requestFullscreen();
  } catch (_) { showToast('Full screen is not available in this browser.'); }
});

document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => closeModal(button.dataset.close)));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') ['noteDialog', 'detailDialog', 'readingDialog', 'viewerDialog'].forEach(closeModal);
});

(async function init() {
  setTheme(localStorage.getItem('meronotes-theme') || 'light');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try { await loadNotes(); showApp(); }
  catch (_) { showLogin(); }
})();
