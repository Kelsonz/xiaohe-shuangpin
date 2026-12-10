import {
  LEVELS,
  KEY_ROWS,
  KEY_MAP,
  ZERO_INITIALS,
  CHARACTERS,
  SOURCE,
  getLevel,
  getLevelChars,
} from './data.js';
import { EXTRA_CHARACTERS } from './data-extended.js';
import { GUWEN_BOOK, GUWEN_EXTRA_CHARS } from './guwen.js';

/* =========================================================
   Constants & tiny helpers
   ========================================================= */

const STORAGE_KEY = 'hezi-xiaohe-practice-v1';
const SESSION_SIZE = 50;
const MAX_LEVEL = LEVELS.length;
const TEXT_PAGE_SIZE = SESSION_SIZE;
const TEXT_PAGE_SIZES = [10, 20, 30, 50, 100];
const TEXT_SOFT_LIMIT = 2000;
const TEXT_HARD_LIMIT = 5000;
const TEXT_FILE_MAX_BYTES = 1024 * 1024;
const BOOK_FORMAT = 'hezi.book';
const BOOK_FILE_MAX_BYTES = 2 * 1024 * 1024;
const BOOK_MAX_ARTICLES = 500;
const ALL_CHARACTERS = [
  ...CHARACTERS,
  ...EXTRA_CHARACTERS.map(([char, pinyin, code, cum], index) => ({
    rank: CHARACTERS.length + index + 1,
    char,
    pinyin,
    code,
    alts: [],
    altPinyin: [],
    cum,
  })),
];
const FULL_TOTAL_CHARS = ALL_CHARACTERS.length;
const GUWEN_EXTRA_BY_CHAR = new Map(GUWEN_EXTRA_CHARS.map((item) => [item.char, {
  ...item,
  rank: null,
  alts: [],
  altPinyin: [],
  cum: 100,
  supplemental: true,
}]));
const CHAR_BY_CHAR = new Map([
  ...ALL_CHARACTERS.map((item) => [item.char, item]),
  ...GUWEN_EXTRA_BY_CHAR,
]);
const INITIAL_KEY_BY_PINYIN = {};
const FINAL_KEY_BY_PINYIN = {};
for (const [letter, info] of Object.entries(KEY_MAP)) {
  if (info.initial) INITIAL_KEY_BY_PINYIN[info.initial] = letter;
  for (const final of info.finals) FINAL_KEY_BY_PINYIN[final.replace(/ü/g, 'v')] = letter;
}
const ZERO_CODE_BY_PINYIN = Object.fromEntries(ZERO_INITIALS.map((item) => [item.pinyin, item.code]));

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const pad2 = (value) => String(value).padStart(2, '0');
const pad3 = (value) => String(value).padStart(3, '0');
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

function formatDuration(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${pad2(seconds)}`;
}

function formatLiveCpm(cpm) {
  return Math.max(0, Math.round(Number(cpm) || 0));
}

function formatCpm(cpm) {
  const value = Number(cpm) || 0;
  return value >= 100 ? Math.round(value).toString() : value.toFixed(1).replace(/\.0$/, '');
}

function formatPct(value) {
  const number = Number(value) || 0;
  return number >= 100 ? '100' : number.toFixed(1).replace(/\.0$/, '');
}

function formatFinal(final) {
  return String(final).replace(/v/g, 'ü');
}

function formatPinyinDisplay(pinyin) {
  return String(pinyin || '').replace(/v/g, 'ü');
}

function splitPinyin(pinyin) {
  const value = String(pinyin || '').toLowerCase();
  let initial = '';
  if (value.startsWith('zh') || value.startsWith('ch') || value.startsWith('sh')) {
    initial = value.slice(0, 2);
  } else if (/^[bpmfdtnlgkhjqxrzcsyw]/.test(value)) {
    initial = value.slice(0, 1);
  }
  return { initial, final: value.slice(initial.length) };
}

function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function dateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatDate(ts) {
  if (!ts) return '—';
  const date = new Date(ts);
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function formatShortDate(ts) {
  const date = new Date(ts);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function levelRange(level) {
  return `${pad3(level.start)}–${pad3(level.end)}`;
}

function customGroupInfo(target = session) {
  if (!target || target.mode !== 'custom' || !target.customRange) return null;
  const range = target.customRange;
  const span = range.end - range.start + 1;
  const offset = clamp(Number(target.customOffset) || 0, 0, Math.max(span - 1, 0));
  const groupStart = range.start + offset;
  const groupEnd = groupStart + target.chars.length - 1;
  const nextOffset = offset + target.chars.length;
  const hasNext = nextOffset < span;
  const groupCount = Math.max(1, Math.ceil(span / SESSION_SIZE));
  const groupNumber = Math.floor(offset / SESSION_SIZE) + 1;
  const nextGroupStart = range.start + Math.min(nextOffset, span - 1);
  const nextGroupEnd = hasNext ? Math.min(range.end, nextGroupStart + SESSION_SIZE - 1) : null;
  return { range, span, offset, groupStart, groupEnd, nextOffset, hasNext, groupCount, groupNumber, nextGroupStart, nextGroupEnd };
}

function keyFromEvent(event) {
  if (event.key && /^[a-zA-Z]$/.test(event.key)) return event.key.toUpperCase();
  if (event.code && /^Key[A-Z]$/.test(event.code)) return event.code.slice(3);
  return null;
}

/* =========================================================
   Icons
   ========================================================= */

const ICON_PATHS = {
  practice:
    '<rect x="2.6" y="5" width="18.8" height="14" rx="3"/><path d="M6.5 9.2h.01M10.2 9.2h.01M13.9 9.2h.01M17.6 9.2h.01M6.5 12.7h.01M10.2 12.7h.01M13.9 12.7h.01M17.6 12.7h.01M8 16.1h8"/>',
  keymap:
    '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  stats:
    '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  lock:
    '<rect x="4.5" y="10" width="15" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  check:
    '<path d="m4.5 12.5 5 5L19.5 7"/>',
  refresh:
    '<path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 4v7h-7"/>',
  skip:
    '<path d="m5 5 9 7-9 7V5Z"/><path d="M18 5v14"/>',
  volume:
    '<path d="M11 5 6.5 9H3v6h3.5L11 19V5Z"/><path d="M15 9.5a4 4 0 0 1 0 5M17.8 7a7.5 7.5 0 0 1 0 10"/>',
  volumeOff:
    '<path d="M11 5 6.5 9H3v6h3.5L11 19V5Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  eye:
    '<path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.7"/>',
  eyeOff:
    '<path d="M3 3l18 18"/><path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6.1 0 9.5 6 9.5 6a16 16 0 0 1-3 3.6M6.6 6.7C4 8.5 2.5 12 2.5 12s3.4 6 9.5 6a10 10 0 0 0 3.8-.7"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.09A1.7 1.7 0 0 0 9 19.35a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.63 15a1.7 1.7 0 0 0-1.56-1.03H3v-4h.09A1.7 1.7 0 0 0 4.65 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.63a1.7 1.7 0 0 0 1.03-1.56V3h4v.09A1.7 1.7 0 0 0 15 4.65a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.37 9a1.7 1.7 0 0 0 1.56 1.03H21v4h-.09A1.7 1.7 0 0 0 19.4 15Z"/>',
  sun:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"/>',
  moon:
    '<path d="M20.5 14.1A8.5 8.5 0 0 1 9.9 3.5 8.5 8.5 0 1 0 20.5 14.1Z"/>',
  arrow:
    '<path d="M5 12h14M13 6l6 6-6 6"/>',
  clock:
    '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  route:
    '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H13a4 4 0 0 0 4-4V8.2"/>',
  spark:
    '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
  x:
    '<path d="M6 6l12 12M18 6L6 18"/>',
  chevron:
    '<path d="m9 18 6-6-6-6"/>',
  target:
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  sliders:
    '<path d="M4 7h7M15 7h5M4 17h4M12 17h8"/><circle cx="13" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  search:
    '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  fileText:
    '<path d="M6 2.5h8l4 4V21H6z"/><path d="M14 2.5v5h5M9 12h6M9 16h6"/>',
};

function icon(name, className = '') {
  const path = ICON_PATHS[name] || ICON_PATHS.spark;
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

/* =========================================================
   Persistent state
   ========================================================= */

function defaultState() {
  return {
    version: 1,
    unlockedLevel: 1,
    activeLevel: 1,
    levels: {},
    sessions: [],
    keyErrors: {},
    extraCharStats: {},
    view: 'practice',
    resume: null,
    mode: 'level',
    customRange: null,
    customOffset: 0,
    customText: null,
    books: [],
    articleOverrides: {},
    settings: {
      hints: true,
      sound: false,
      theme: 'light',
    },
  };
}

function loadState() {
  const fallback = defaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return fallback;
    const merged = {
      ...fallback,
      ...saved,
      levels: saved.levels && typeof saved.levels === 'object' ? saved.levels : {},
      sessions: Array.isArray(saved.sessions) ? saved.sessions : [],
      keyErrors: saved.keyErrors && typeof saved.keyErrors === 'object' ? saved.keyErrors : {},
      extraCharStats: saved.extraCharStats && typeof saved.extraCharStats === 'object' ? saved.extraCharStats : {},
      books: Array.isArray(saved.books) ? saved.books.filter((book) => book && typeof book === 'object' && Array.isArray(book.articles)) : [],
      articleOverrides: saved.articleOverrides && typeof saved.articleOverrides === 'object' ? saved.articleOverrides : {},
      settings: {
        ...fallback.settings,
        ...(saved.settings && typeof saved.settings === 'object' ? saved.settings : {}),
      },
    };
    merged.unlockedLevel = clamp(Number(merged.unlockedLevel) || 1, 1, MAX_LEVEL);
    merged.activeLevel = clamp(Number(merged.activeLevel) || 1, 1, merged.unlockedLevel);
    if (!['practice', 'keymap', 'stats'].includes(merged.view)) merged.view = 'practice';
    if (!merged.resume || typeof merged.resume !== 'object') merged.resume = null;
    merged.mode = ['level', 'custom', 'text'].includes(merged.mode) ? merged.mode : 'level';
    merged.customText = sanitizeCustomText(merged.customText);
    if (merged.mode === 'text' && !merged.customText) merged.mode = 'level';
    const savedRange = normalizeRange(merged.customRange);
    merged.customRange = savedRange;
    merged.customOffset = Math.max(0, Math.round(Number(merged.customOffset) || 0));
    if (savedRange) {
      const span = savedRange.end - savedRange.start + 1;
      if (merged.customOffset >= span) merged.customOffset = 0;
    } else {
      merged.mode = 'level';
    }
    if (!['light', 'dark'].includes(merged.settings.theme)) merged.settings.theme = 'light';
    merged.settings.hints = Boolean(merged.settings.hints);
    merged.settings.sound = Boolean(merged.settings.sound);
    return merged;
  } catch (error) {
    console.warn('Unable to read saved practice data.', error);
    return fallback;
  }
}

function saveState() {
  state.view = ['practice', 'keymap', 'stats'].includes(view) ? view : 'practice';
  if (session) {
    if (session.mode === 'text') {
      state.mode = 'text';
      if (!session.finished && state.customText) state.customText.pageIndex = session.textPageIndex;
    } else if (session.mode === 'custom') {
      state.mode = 'custom';
      if (session.customRange) state.customRange = { ...session.customRange };
      if (!session.finished) state.customOffset = session.customOffset;
    } else {
      state.mode = 'level';
      if (!session.finished && session.levelId) state.activeLevel = session.levelId;
    }
  }
  state.resume = session && !session.finished ? serializeSession() : null;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn('Unable to save practice data.', error);
  }
}

function getLevelStat(levelId) {
  const key = String(levelId);
  if (!state.levels[key] || typeof state.levels[key] !== 'object') {
    state.levels[key] = {
      completed: false,
      attempts: 0,
      bestCpm: 0,
      bestAccuracy: 0,
      charStats: {},
    };
  }
  const levelStat = state.levels[key];
  if (!levelStat.charStats || typeof levelStat.charStats !== 'object') levelStat.charStats = {};
  return levelStat;
}

/* =========================================================
   Runtime state
   ========================================================= */

const state = loadState();
document.documentElement.dataset.theme = state.settings.theme;

let view = resolveInitialView();
let restoredSession = restoreSession(state.resume);
let fallbackLevelId = clamp(Number(state.activeLevel) || 1, 1, state.unlockedLevel);
const initialRange = restoredSession?.customRange || normalizeRange(state.customRange);
const initialOffset = restoredSession?.customOffset ?? state.customOffset;
const initialMode = restoredSession?.mode || (state.mode === 'text' && state.customText
  ? 'text'
  : state.mode === 'custom' && initialRange
    ? 'custom'
    : 'level');
let levelId = restoredSession?.mode === 'level' ? restoredSession.levelId : fallbackLevelId;
let session = restoredSession;
if (!session && initialMode === 'text' && state.customText) {
  session = createTextSession(state.customText.pageIndex);
}
if (!session && initialMode === 'custom' && initialRange) {
  session = createCustomSession(initialRange, initialOffset);
}
if (!session) {
  session = createSession(levelId);
}
if (session.mode === 'text') {
  state.mode = 'text';
  if (state.customText) state.customText.pageIndex = session.textPageIndex;
} else if (session.mode === 'custom') {
  state.mode = 'custom';
  state.customRange = { ...session.customRange };
  state.customOffset = session.customOffset;
} else {
  state.mode = 'level';
  levelId = session.levelId;
}
let lastRenderIndex = restoredSession ? restoredSession.index : -1;
let keymapSelected = 'Q';
let toastTimer = null;
let sessionSaveTimer = null;
let lastAutoSaveAt = 0;
let audioContext = null;
let compositionWarned = false;
let textDraftSourceName = '';
let textDraftBook = null;
let textDraftReadings = [];
let textValidateTimer = null;
const restoredNotice = Boolean(restoredSession && (restoredSession.index > 0 || restoredSession.started));

const app = $('#app');
const toast = $('#toast');
const settingsDialog = $('#settingsDialog');
const resetDialog = $('#resetDialog');
const rangeDialog = $('#rangeDialog');
const textDialog = $('#textDialog');

/* =========================================================
   Session model
   ========================================================= */

function normalizeRange(range) {
  if (!range || typeof range !== 'object') return null;
  const start = Math.round(Number(range.start));
  const end = Math.round(Number(range.end));
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const low = clamp(start, 1, FULL_TOTAL_CHARS);
  const high = clamp(end, 1, FULL_TOTAL_CHARS);
  return low <= high ? { start: low, end: high } : { start: high, end: low };
}

function buildSession(chars, meta = {}) {
  return {
    mode: ['custom', 'text'].includes(meta.mode) ? meta.mode : 'level',
    levelId: meta.levelId ?? null,
    customRange: meta.customRange ? { ...meta.customRange } : null,
    customOffset: Number(meta.customOffset) || 0,
    chars,
    index: 0,
    keyIndex: 0,
    activeCode: chars[0]?.code || '',
    typedKeys: '',
    correctKeys: 0,
    errors: 0,
    skipped: 0,
    started: false,
    finished: false,
    startedAtTs: null,
    elapsedMs: 0,
    runningSince: null,
    currentCharErrors: 0,
    charErrorMap: {},
    keyErrorMap: {},
    durationMs: 0,
    cpm: 0,
    accuracy: 0,
    nextLevelId: null,
    nextCustomOffset: null,
    rangeCompleted: false,
    textPageIndex: 0,
    textPageCount: 1,
    textTokens: [],
    textSourceName: '',
    textTotalTargets: 0,
    nextTextPage: null,
    textComplete: false,
    isBestCpm: false,
    isBestAccuracy: false,
  };
}

function createSession(id) {
  const chars = getLevelChars(id).map((item) => ({ ...item }));
  return buildSession(chars, { mode: 'level', levelId: id });
}

function createCustomSession(range, offset = 0) {
  const normalized = normalizeRange(range);
  if (!normalized) return createSession(1);
  const span = normalized.end - normalized.start + 1;
  const safeOffset = clamp(Math.round(Number(offset)) || 0, 0, Math.max(span - 1, 0));
  const startIndex = normalized.start - 1 + safeOffset;
  const endIndex = Math.min(normalized.end, startIndex + SESSION_SIZE);
  const chars = ALL_CHARACTERS.slice(startIndex, endIndex).map((item) => ({ ...item }));
  return buildSession(chars, {
    mode: 'custom',
    levelId: null,
    customRange: normalized,
    customOffset: safeOffset,
  });
}

function sanitizeCountMap(value) {
  const clean = {};
  if (!value || typeof value !== 'object') return clean;
  for (const [key, raw] of Object.entries(value)) {
    const count = Number(raw);
    if (Number.isFinite(count) && count > 0) clean[key] = Math.round(count);
  }
  return clean;
}

function restoreSession(saved) {
  if (!saved || typeof saved !== 'object') return null;

  const mode = ['custom', 'text'].includes(saved.mode) ? saved.mode : 'level';
  let restored;
  if (mode === 'text') {
    if (!state.customText?.text) return null;
    const pageIndex = Math.round(Number(saved.textPageIndex ?? state.customText.pageIndex) || 0);
    if (!Number.isInteger(pageIndex) || pageIndex < 0) return null;
    restored = createTextSession(pageIndex);
    if (!restored) return null;
  } else if (mode === 'custom') {
    const range = normalizeRange(saved.customRange);
    if (!range) return null;
    const span = range.end - range.start + 1;
    const offset = Math.round(Number(saved.customOffset) || 0);
    if (!Number.isInteger(offset) || offset < 0 || offset >= span) return null;
    restored = createCustomSession(range, offset);
  } else {
    const savedLevel = Number(saved.levelId);
    const level = getLevel(savedLevel);
    if (!level || savedLevel > state.unlockedLevel) return null;
    restored = createSession(savedLevel);
  }

  const chars = restored.chars;
  const index = Number(saved.index);
  if (!Number.isInteger(index) || index < 0 || index >= chars.length) return null;

  const char = chars[index];
  const options = [char.code, ...(char.alts || [])];
  const keyIndex = Number(saved.keyIndex) === 1 ? 1 : 0;
  const activeCode = options.includes(saved.activeCode) ? saved.activeCode : char.code;
  const typedKeys = typeof saved.typedKeys === 'string' ? saved.typedKeys.slice(0, 2) : '';
  const correctKeys = Math.max(0, Math.round(Number(saved.correctKeys) || 0));
  const errors = Math.max(0, Math.round(Number(saved.errors) || 0));
  const elapsedMs = clamp(Number(saved.elapsedMs) || 0, 0, 12 * 60 * 60 * 1000);

  restored.index = index;
  restored.keyIndex = keyIndex;
  restored.activeCode = activeCode;
  restored.typedKeys = typedKeys;
  restored.correctKeys = correctKeys;
  restored.errors = errors;
  restored.skipped = Math.max(0, Math.round(Number(saved.skipped) || 0));
  restored.started = Boolean(saved.started) || index > 0 || correctKeys > 0 || errors > 0 || elapsedMs > 0;
  restored.startedAtTs = Number(saved.startedAtTs) || null;
  restored.elapsedMs = elapsedMs;
  restored.runningSince = null;
  restored.currentCharErrors = Math.max(0, Math.round(Number(saved.currentCharErrors) || 0));
  restored.charErrorMap = sanitizeCountMap(saved.charErrorMap);
  restored.keyErrorMap = sanitizeCountMap(saved.keyErrorMap);
  return restored;
}

function serializeSession() {
  if (!session || session.finished || !session.chars.length || session.index >= session.chars.length) {
    return null;
  }
  return {
    mode: session.mode,
    levelId: session.levelId,
    customRange: session.customRange ? { ...session.customRange } : null,
    customOffset: session.customOffset,
    textPageIndex: session.textPageIndex,
    index: session.index,
    keyIndex: session.keyIndex,
    activeCode: session.activeCode,
    typedKeys: session.typedKeys || '',
    correctKeys: session.correctKeys,
    errors: session.errors,
    skipped: session.skipped,
    started: session.started,
    startedAtTs: session.startedAtTs,
    elapsedMs: Math.round(getElapsed()),
    currentCharErrors: session.currentCharErrors,
    charErrorMap: { ...session.charErrorMap },
    keyErrorMap: { ...session.keyErrorMap },
  };
}

function resolveInitialView() {
  const hash = window.location.hash.replace(/^#/, '');
  if (['practice', 'keymap', 'stats'].includes(hash)) return hash;
  if (['practice', 'keymap', 'stats'].includes(state.view)) return state.view;
  return 'practice';
}

function syncViewHash() {
  try {
    const url = new URL(window.location.href);
    url.hash = view === 'practice' ? '' : view;
    window.history.replaceState(null, '', url);
  } catch (error) {
    // URL updates are a convenience; practice must still work without them.
  }
}

function scheduleSave() {
  if (sessionSaveTimer) window.clearTimeout(sessionSaveTimer);
  sessionSaveTimer = window.setTimeout(() => {
    sessionSaveTimer = null;
    saveState();
  }, 180);
}

function getElapsed() {
  if (!session) return 0;
  if (session.runningSince !== null) {
    return session.elapsedMs + (performance.now() - session.runningSince);
  }
  return session.elapsedMs;
}

function pauseSession() {
  if (!session || session.runningSince === null) return;
  session.elapsedMs += performance.now() - session.runningSince;
  session.runningSince = null;
}

function resumeSession() {
  if (
    view === 'practice' &&
    session &&
    !session.finished &&
    session.started &&
    session.runningSince === null &&
    !document.querySelector('dialog[open]')
  ) {
    session.runningSince = performance.now();
  }
}

function liveStats() {
  const elapsed = getElapsed();
  const cpm = elapsed > 400 ? session.index / (elapsed / 60000) : 0;
  const totalKeys = session.correctKeys + session.errors;
  const accuracy = totalKeys ? (session.correctKeys / totalKeys) * 100 : 100;
  return { elapsed, cpm, accuracy };
}

function startLevel(id) {
  const numeric = Number(id);
  if (!Number.isFinite(numeric) || !getLevel(numeric)) return;
  if (numeric > state.unlockedLevel) {
    showToast(`完成第 ${pad2(state.unlockedLevel)} 阶后解锁这一阶。`, 'accent');
    return;
  }
  pauseSession();
  levelId = numeric;
  state.activeLevel = numeric;
  session = createSession(numeric);
  lastRenderIndex = -1;
  view = 'practice';
  syncViewHash();
  saveState();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startCustomSession(range, offset = 0) {
  const normalized = normalizeRange(range);
  if (!normalized) {
    showToast('请选择有效的字频范围。', 'accent');
    return;
  }
  pauseSession();
  const nextSession = createCustomSession(normalized, offset);
  state.mode = 'custom';
  state.customRange = { ...normalized };
  state.customOffset = nextSession.customOffset;
  session = nextSession;
  lastRenderIndex = -1;
  view = 'practice';
  syncViewHash();
  saveState();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startTextPractice({ text, sourceName = '粘贴文本', pageSize = TEXT_PAGE_SIZE, pageMode = 'natural', pageSummary = false, hintLevel = 'keyboard', zen = true, pageIndex = 0, bookId = null, bookTitle = null, articleId = null, articleTitle = null, readings = [] }) {
  const cleaned = cleanText(text);
  if (!cleaned) {
    showToast('请先粘贴文本或上传 .txt 文件。', 'accent');
    return;
  }
  const normalizedPageSize = normalizeTextPageSize(pageSize);
  const normalizedPageMode = normalizeTextPageMode(pageMode);
  let safeReadings = [];
  try {
    safeReadings = normalizeReadings(readings, cleaned);
  } catch (error) {
    showToast(error.message, 'accent');
    return;
  }
  const data = buildTextData(cleaned, normalizedPageSize, normalizedPageMode, safeReadings);
  if (!data.targetCount) {
    showToast('文本中没有找到可练习的汉字。', 'accent');
    return;
  }
  if (data.targetCount > TEXT_HARD_LIMIT) {
    showToast(`可练习汉字 ${data.targetCount} 个，超过 ${TEXT_HARD_LIMIT} 字上限，请分批粘贴或分文件上传。`, 'accent');
    return;
  }
  pauseSession();
  state.customText = {
    text: cleaned,
    sourceName: String(sourceName || '粘贴文本').slice(0, 120),
    pageIndex: clamp(Math.round(Number(pageIndex)) || 0, 0, data.pages.length - 1),
    pageSize: normalizedPageSize,
    pageMode: normalizedPageMode,
    readings: safeReadings,
    pageSummary: Boolean(pageSummary),
    hintLevel: ['off', 'keys', 'keyboard'].includes(hintLevel) ? hintLevel : 'keyboard',
    zen: Boolean(zen),
    bookId: bookId || null,
    bookTitle: bookTitle || null,
    articleId: articleId || null,
    articleTitle: articleTitle || null,
  };
  state.mode = 'text';
  const nextSession = createTextSession(state.customText.pageIndex);
  if (!nextSession) {
    showToast('文本分页失败，请检查内容。', 'accent');
    return;
  }
  session = nextSession;
  lastRenderIndex = -1;
  view = 'practice';
  syncViewHash();
  saveState();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startTextPage(pageIndex) {
  if (!state.customText?.text) return;
  const data = buildTextData(state.customText.text, state.customText.pageSize, state.customText.pageMode, state.customText.readings);
  if (!data.pages.length) return;
  const index = clamp(Math.round(Number(pageIndex)) || 0, 0, data.pages.length - 1);
  pauseSession();
  state.mode = 'text';
  state.customText.pageIndex = index;
  const nextSession = createTextSession(index);
  if (!nextSession) return;
  session = nextSession;
  lastRenderIndex = -1;
  view = 'practice';
  syncViewHash();
  saveState();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function cycleTextHintLevel() {
  if (!session || session.mode !== 'text' || !state.customText) return;
  const order = ['keyboard', 'keys', 'off'];
  const current = textHintLevelNow();
  const next = order[(order.indexOf(current) + 1) % order.length];
  state.customText.hintLevel = next;
  saveState();
  render();
  showToast(`提示：${textHintLabel(next)}`);
}

function toggleTextZen() {
  if (!session || session.mode !== 'text' || !state.customText) return;
  state.customText.zen = !state.customText.zen;
  saveState();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function restartSession() {
  pauseSession();
  session = createSession(levelId);
  lastRenderIndex = -1;
  view = 'practice';
  syncViewHash();
  saveState();
  render();
  showToast('已重新开始本阶练习。');
}

function currentChar() {
  return session?.chars?.[session.index] || null;
}

function currentOptions() {
  const char = currentChar();
  if (!char) return [];
  return [char.code, ...(char.alts || [])];
}

function currentCode() {
  return session?.activeCode || currentChar()?.code || '';
}

function textHintLevelNow() {
  const level = state.customText?.hintLevel;
  if (['off', 'keys', 'keyboard'].includes(level)) return level;
  return state.customText?.hints === false ? 'off' : 'keyboard';
}

function textHintLabel(level = textHintLevelNow()) {
  return level === 'keyboard' ? '键盘提示' : level === 'keys' ? '键位提示' : '关闭';
}

function hintsOn() {
  if (session?.mode === 'text') return textHintLevelNow() !== 'off';
  return Boolean(state.settings.hints);
}

function keyboardHintsOn() {
  if (session?.mode === 'text') return textHintLevelNow() === 'keyboard';
  return Boolean(state.settings.hints);
}

function displayPinyinFor(char, code) {
  if (!char) return '';
  const altIndex = (char.alts || []).indexOf(code);
  if (altIndex >= 0) return char.altPinyin?.[altIndex] || char.pinyin;
  return char.pinyin;
}

function isHanChar(char) {
  return /[\u3400-\u9fff\uf900-\ufaff]/.test(char);
}

function cleanText(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .trim();
}

function normalizeTextPageSize(value) {
  const size = Math.round(Number(value));
  return TEXT_PAGE_SIZES.includes(size) ? size : TEXT_PAGE_SIZE;
}

function normalizeTextPageMode(value) {
  return value === 'size' ? 'size' : 'natural';
}

function normalizeReadings(rawReadings, text) {
  if (rawReadings === undefined || rawReadings === null || rawReadings === '') return [];
  let entries = rawReadings;
  if (!Array.isArray(entries)) {
    if (entries && typeof entries === 'object') {
      entries = Object.entries(entries).map(([char, pinyin]) => ({ char, pinyin }));
    } else {
      throw new Error('readings 必须是数组或「字 → 拼音」对象。');
    }
  }
  if (entries.length > 500) throw new Error('读音校正超过 500 条上限。');
  const body = String(text ?? '');
  const charCounts = new Map();
  for (const char of body) {
    if (isHanChar(char)) charCounts.set(char, (charCounts.get(char) || 0) + 1);
  }
  return entries.map((entry, index) => {
    if (!entry || typeof entry !== 'object') throw new Error(`第 ${index + 1} 条读音校正不是对象。`);
    const char = String(entry.char || '').trim();
    if (Array.from(char).length !== 1 || !isHanChar(char)) throw new Error(`第 ${index + 1} 条读音校正的 char 必须是单个汉字。`);
    const pinyinValue = String(entry.pinyin || '').trim();
    const codeValue = String(entry.code || '').trim().toUpperCase();
    const analysis = pinyinValue ? analyzePinyin(pinyinValue) : null;
    if (pinyinValue && !analysis) throw new Error(`「${char}」的拼音「${pinyinValue}」无法解析。`);
    if (!analysis && !/^[A-Z]{2}$/.test(codeValue)) throw new Error(`第 ${index + 1} 条读音校正需要有效的 pinyin 或 code。`);
    const code = /^[A-Z]{2}$/.test(codeValue) ? codeValue : analysis.code;
    const pinyin = analysis?.pinyin || normalizePinyinQuery(pinyinValue) || code.toLowerCase();
    const context = cleanText(entry.context).slice(0, 200);
    if (context) {
      if (!context.includes(char)) throw new Error(`「${context}」中不包含要校正的「${char}」。`);
      if (!body.includes(context)) throw new Error(`正文中找不到读音上下文「${context}」。`);
    }
    let occurrence = Math.round(Number(entry.occurrence));
    if (!Number.isFinite(occurrence) || occurrence < 1) occurrence = null;
    if (entry.occurrence !== undefined && entry.occurrence !== null && entry.occurrence !== '' && !occurrence) {
      throw new Error(`第 ${index + 1} 条读音校正的 occurrence 必须是正整数。`);
    }
    if (occurrence && !context && occurrence > (charCounts.get(char) || 0)) {
      throw new Error(`「${char}」在正文中只有 ${charCounts.get(char) || 0} 次，occurrence ${occurrence} 超出范围。`);
    }
    return { char, pinyin, code, context: context || null, occurrence };
  });
}

function buildReadingsMap(text, readings) {
  const map = new Map();
  if (!Array.isArray(readings) || !readings.length) return map;
  const body = String(text ?? '');
  const charIndices = new Map();
  let order = 0;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (!isHanChar(char)) continue;
    if (!charIndices.has(char)) charIndices.set(char, []);
    charIndices.get(char).push(order);
    order += 1;
  }
  const rawToOrder = new Map();
  let running = 0;
  for (let index = 0; index < body.length; index += 1) {
    if (isHanChar(body[index])) {
      rawToOrder.set(index, running);
      running += 1;
    }
  }
  for (const entry of readings) {
    const targets = [];
    if (entry.context) {
      let start = 0;
      while (start < body.length) {
        const found = body.indexOf(entry.context, start);
        if (found === -1) break;
        for (let offset = 0; offset < entry.context.length; offset += 1) {
          if (entry.context[offset] !== entry.char) continue;
          const orderIndex = rawToOrder.get(found + offset);
          if (orderIndex !== undefined) targets.push(orderIndex);
        }
        start = found + Math.max(entry.context.length, 1);
      }
    } else if (entry.occurrence) {
      const list = charIndices.get(entry.char) || [];
      if (list[entry.occurrence - 1] !== undefined) targets.push(list[entry.occurrence - 1]);
    } else {
      targets.push(...(charIndices.get(entry.char) || []));
    }
    for (const index of targets) map.set(index, entry);
  }
  return map;
}

function buildTextTokens(text, readingsMap = new Map(), hanOffset = 0) {
  const tokens = [];
  let buffer = '';
  let hanIndex = hanOffset;
  const flush = () => {
    if (!buffer) return;
    tokens.push({ type: 'text', text: buffer });
    buffer = '';
  };
  for (const char of Array.from(String(text ?? ''))) {
    if (!isHanChar(char)) {
      buffer += char;
      continue;
    }
    flush();
    const reading = readingsMap.get(hanIndex);
    hanIndex += 1;
    if (reading) {
      const base = CHAR_BY_CHAR.get(char);
      tokens.push({
        type: 'target',
        char,
        meta: {
          ...(base || { char, rank: null, cum: 100, supplemental: true }),
          char,
          pinyin: reading.pinyin,
          code: reading.code,
          alts: [],
          altPinyin: [],
          customReading: true,
        },
      });
      continue;
    }
    const meta = CHAR_BY_CHAR.get(char);
    if (meta) tokens.push({ type: 'target', char, meta });
    else tokens.push({ type: 'unsupported', char });
  }
  flush();
  return tokens;
}

function splitNaturalParagraphs(text) {
  const body = String(text ?? '');
  const hasBlankLine = /\n[ \t]*\n/.test(body);
  let parts;
  if (hasBlankLine) {
    parts = body.split(/(\n[ \t]*\n+)/);
  } else if (body.includes('\n')) {
    parts = body.split(/(\n+)/);
  } else {
    return body.match(/[^。！？；!?;]+[。！？；!?;]?/g) || [body];
  }
  const chunks = [];
  for (let index = 0; index < parts.length; index += 2) {
    const paragraph = parts[index] || '';
    const separator = parts[index + 1] || '';
    const chunk = paragraph + separator;
    if (chunk) chunks.push(chunk);
  }
  return chunks;
}

function buildTextPages(text, pageSize = TEXT_PAGE_SIZE, pageMode = 'natural', readings = []) {
  const size = normalizeTextPageSize(pageSize);
  const mode = normalizeTextPageMode(pageMode);
  const readingsMap = buildReadingsMap(text, readings);
  const rawPages = [];

  if (mode === 'size') {
    const tokens = buildTextTokens(text, readingsMap);
    let current = [];
    let count = 0;
    for (const token of tokens) {
      if (token.type === 'target') {
        if (count >= size) {
          rawPages.push(current);
          current = [];
          count = 0;
        }
        current.push(token);
        count += 1;
      } else {
        current.push(token);
      }
    }
    if (current.some((token) => token.type === 'target')) rawPages.push(current);
  } else {
    const chunks = splitNaturalParagraphs(text);
    let current = [];
    let count = 0;
    let hanOffset = 0;
    const finalize = () => {
      if (current.some((token) => token.type === 'target')) rawPages.push(current);
      current = [];
      count = 0;
    };
    for (const chunk of chunks) {
      const tokens = buildTextTokens(chunk, readingsMap, hanOffset);
      const targets = tokens.filter((token) => token.type === 'target').length;
      hanOffset += targets;
      if (count > 0 && targets > 0 && count + targets > size) finalize();
      current.push(...tokens);
      count += targets;
      if (count >= size) finalize();
    }
    finalize();
  }

  return rawPages.map((pageTokens) => {
    const targets = pageTokens.filter((token) => token.type === 'target');
    targets.forEach((token, index) => {
      token.pageIndex = index;
    });
    return {
      tokens: pageTokens,
      targets: targets.map((token) => ({ ...token.meta })),
    };
  });
}

function buildTextData(text, pageSize = TEXT_PAGE_SIZE, pageMode = 'natural', readings = []) {
  const mode = normalizeTextPageMode(pageMode);
  const safeReadings = Array.isArray(readings) ? readings : [];
  const pages = buildTextPages(text, pageSize, mode, safeReadings);
  const readingsMap = buildReadingsMap(text, safeReadings);
  const allTokens = buildTextTokens(text, readingsMap);
  let targetCount = 0;
  for (const page of pages) targetCount += page.targets.length;
  const unsupportedCount = allTokens.filter((token) => token.type === 'unsupported').length;
  return { pages, targetCount, unsupportedCount, pageCount: pages.length, pageMode: mode, readingCount: safeReadings.length };
}

function sanitizeCustomText(value) {
  if (!value || typeof value !== 'object' || typeof value.text !== 'string') return null;
  const text = cleanText(value.text);
  if (!text) return null;
  const pageSize = normalizeTextPageSize(value.pageSize);
  const pageMode = normalizeTextPageMode(value.pageMode);
  let readings = [];
  try {
    readings = normalizeReadings(value.readings, text);
  } catch {
    readings = [];
  }
  const data = buildTextData(text, pageSize, pageMode, readings);
  if (!data.pages.length || !data.targetCount) return null;
  const hintLevel = ['off', 'keys', 'keyboard'].includes(value.hintLevel)
    ? value.hintLevel
    : value.hints === false
      ? 'off'
      : 'keyboard';
  return {
    text,
    sourceName: String(value.sourceName || '粘贴文本').slice(0, 120),
    pageIndex: clamp(Math.round(Number(value.pageIndex)) || 0, 0, Math.max(data.pages.length - 1, 0)),
    pageSize,
    pageMode,
    readings,
    pageSummary: Boolean(value.pageSummary),
    hintLevel,
    zen: Boolean(value.zen),
    bookId: typeof value.bookId === 'string' && value.bookId ? value.bookId : null,
    bookTitle: typeof value.bookTitle === 'string' && value.bookTitle ? value.bookTitle : null,
    articleId: typeof value.articleId === 'string' && value.articleId ? value.articleId : null,
    articleTitle: typeof value.articleTitle === 'string' && value.articleTitle ? value.articleTitle : null,
  };
}

function createTextSession(pageIndex = 0) {
  if (!state.customText?.text) return null;
  const data = buildTextData(state.customText.text, state.customText.pageSize, state.customText.pageMode, state.customText.readings);
  if (!data.pages.length) return null;
  const index = clamp(Math.round(Number(pageIndex)) || 0, 0, data.pages.length - 1);
  const page = data.pages[index];
  if (!page || !page.targets.length) return null;

  const session = buildSession(page.targets.map((item) => ({ ...item })), { mode: 'text' });
  session.textPageIndex = index;
  session.textPageCount = data.pages.length;
  session.textTokens = page.tokens;
  session.textSourceName = state.customText.sourceName;
  session.textTotalTargets = data.targetCount;
  return session;
}

/* =========================================================
   Input
   ========================================================= */

function ensureStarted() {
  if (!session || session.started) return;
  session.started = true;
  session.startedAtTs = Date.now();
  if (view === 'practice') session.runningSince = performance.now();
}

function inputKey(letter) {
  if (view !== 'practice' || !session || session.finished) return;
  const char = currentChar();
  if (!char) return;
  const key = String(letter).toUpperCase();
  if (!/^[A-Z]$/.test(key)) return;

  ensureStarted();

  const options = currentOptions();
  const active = currentCode();
  const position = session.keyIndex;
  const activeOptions = position === 0
    ? options
    : options.filter((code) => code[0] === active[0]);
  const candidates = activeOptions.length ? activeOptions : options;
  const valid = candidates.some((code) => code[position] === key);

  if (!valid) {
    session.errors += 1;
    session.currentCharErrors += 1;
    const expected = candidates[0]?.[position] || active[position] || active[0];
    session.keyErrorMap[expected] = (session.keyErrorMap[expected] || 0) + 1;
    playSound('error');
    syncPractice();
    showErrorFeedback();
    scheduleSave();
    return;
  }

  session.correctKeys += 1;
  session.typedKeys = `${session.typedKeys || ''}${key}`.slice(0, 2);
  playSound('click');

  if (position === 0) {
    const matches = options.filter((code) => code[0] === key);
    session.activeCode = matches[0] || char.code;
    session.keyIndex = 1;
    syncPractice();
    scheduleSave();
    return;
  }

  advanceChar();
}

function advanceChar() {
  const char = currentChar();
  if (!char) return;
  if (session.currentCharErrors > 0) {
    session.charErrorMap[char.char] = (session.charErrorMap[char.char] || 0) + session.currentCharErrors;
  }
  session.index += 1;
  session.keyIndex = 0;
  session.typedKeys = '';
  session.currentCharErrors = 0;

  const next = session.chars[session.index];
  session.activeCode = next?.code || '';

  if (session.index >= session.chars.length) {
    finishSession();
    return;
  }
  syncPractice();
  scheduleSave();
}

function skipChar() {
  if (!session || session.finished || view !== 'practice') return;
  ensureStarted();
  const char = currentChar();
  if (!char) return;
  session.skipped += 1;
  session.errors += 2;
  session.currentCharErrors += 2;
  const expected = currentCode()[session.keyIndex] || char.code[0];
  session.keyErrorMap[expected] = (session.keyErrorMap[expected] || 0) + 1;
  showToast('已跳过，本字计为两次错键。');
  advanceChar();
}

function recordCharPracticeStats(chars, errorMap) {
  for (const char of chars) {
    if (Number.isFinite(char.rank) && char.rank <= CHARACTERS.length) {
      const ownerLevel = Math.max(1, Math.ceil(char.rank / SESSION_SIZE));
      const ownerStat = getLevelStat(ownerLevel);
      const stat = ownerStat.charStats[char.char] || { seen: 0, errors: 0 };
      stat.seen += 1;
      stat.errors += errorMap[char.char] || 0;
      ownerStat.charStats[char.char] = stat;
    } else {
      if (!state.extraCharStats || typeof state.extraCharStats !== 'object') state.extraCharStats = {};
      const stat = state.extraCharStats[char.char] || { seen: 0, errors: 0 };
      stat.seen += 1;
      stat.errors += errorMap[char.char] || 0;
      state.extraCharStats[char.char] = stat;
    }
  }
}

function finishSession() {
  if (!session || session.finished) return;
  pauseSession();
  session.finished = true;
  session.durationMs = Math.max(Math.round(session.elapsedMs), 1);

  const completed = session.chars.length;
  const cpm = session.durationMs > 0 ? completed / (session.durationMs / 60000) : 0;
  const totalKeys = session.correctKeys + session.errors;
  const accuracy = totalKeys ? (session.correctKeys / totalKeys) * 100 : 0;

  session.cpm = cpm;
  session.accuracy = accuracy;
  session.startedAtTs = session.startedAtTs || Date.now();

  const isCustom = session.mode === 'custom';
  const isText = session.mode === 'text';
  let recordRange = null;

  if (isText) {
    const nextPage = session.textPageIndex + 1;
    const textComplete = nextPage >= session.textPageCount;
    session.textComplete = textComplete;
    session.nextTextPage = textComplete ? 0 : nextPage;
    session.isBestCpm = false;
    session.isBestAccuracy = false;
    state.mode = 'text';
    if (state.customText) state.customText.pageIndex = session.nextTextPage;
    recordCharPracticeStats(session.chars, session.charErrorMap);
  } else if (isCustom) {
    const range = { ...session.customRange };
    const span = range.end - range.start + 1;
    const nextOffset = session.customOffset + completed;
    const rangeCompleted = nextOffset >= span;

    session.rangeCompleted = rangeCompleted;
    session.nextCustomOffset = rangeCompleted ? 0 : nextOffset;
    session.isBestCpm = false;
    session.isBestAccuracy = false;

    state.mode = 'custom';
    state.customRange = range;
    state.customOffset = session.nextCustomOffset;

    recordCharPracticeStats(session.chars, session.charErrorMap);

    recordRange = {
      rangeStart: range.start,
      rangeEnd: range.end,
      groupStart: range.start + session.customOffset,
      groupEnd: range.start + session.customOffset + completed - 1,
    };
  } else {
    const levelStat = getLevelStat(session.levelId);
    const previousBest = Number(levelStat.bestCpm) || 0;
    const previousBestAccuracy = Number(levelStat.bestAccuracy) || 0;
    const wasFrontier = session.levelId >= state.unlockedLevel;

    session.isBestCpm = previousBest === 0 || cpm > previousBest + 0.01;
    session.isBestAccuracy = previousBestAccuracy === 0 || accuracy > previousBestAccuracy + 0.01;

    levelStat.completed = true;
    levelStat.attempts = (Number(levelStat.attempts) || 0) + 1;
    levelStat.bestCpm = Math.max(previousBest, cpm);
    levelStat.bestAccuracy = Math.max(previousBestAccuracy, accuracy);
    levelStat.lastPracticeAt = Date.now();

    for (const char of session.chars) {
      const stat = levelStat.charStats[char.char] || { seen: 0, errors: 0 };
      stat.seen += 1;
      stat.errors += session.charErrorMap[char.char] || 0;
      levelStat.charStats[char.char] = stat;
    }

    const nextLevel = session.levelId < MAX_LEVEL ? session.levelId + 1 : null;
    if (wasFrontier && nextLevel) {
      state.unlockedLevel = Math.max(state.unlockedLevel, nextLevel);
      session.nextLevelId = nextLevel;
      state.activeLevel = nextLevel;
    } else {
      state.activeLevel = session.levelId;
    }
  }

  for (const [key, count] of Object.entries(session.keyErrorMap)) {
    state.keyErrors[key] = (Number(state.keyErrors[key]) || 0) + count;
  }

  const record = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ts: Date.now(),
    mode: session.mode,
    levelId: isCustom || isText ? null : session.levelId,
    rangeStart: recordRange?.rangeStart ?? null,
    rangeEnd: recordRange?.rangeEnd ?? null,
    groupStart: recordRange?.groupStart ?? null,
    groupEnd: recordRange?.groupEnd ?? null,
    textSourceName: isText ? session.textSourceName : null,
    textPageIndex: isText ? session.textPageIndex : null,
    textPageCount: isText ? session.textPageCount : null,
    bookId: isText ? (state.customText?.bookId || null) : null,
    bookTitle: isText ? (state.customText?.bookTitle || null) : null,
    articleId: isText ? (state.customText?.articleId || null) : null,
    articleTitle: isText ? (state.customText?.articleTitle || null) : null,
    chars: completed,
    cpm,
    accuracy,
    errors: session.errors,
    correctKeys: session.correctKeys,
    skipped: session.skipped,
    durationMs: session.durationMs,
  };
  state.sessions.unshift(record);
  if (state.sessions.length > 100) state.sessions.length = 100;

  if (isText && !session.textComplete && !state.customText?.pageSummary) {
    const completedPage = session.textPageIndex + 1;
    const nextPage = session.nextTextPage;
    const nextSession = createTextSession(nextPage);
    if (nextSession) {
      session = nextSession;
      lastRenderIndex = -1;
      view = 'practice';
      state.mode = 'text';
      if (state.customText) state.customText.pageIndex = nextPage;
      saveState();
      playSound('page');
      render();
      showToast(`第 ${completedPage} 页完成 · 自动进入第 ${nextPage + 1} 页`, 'accent');
      return;
    }
  }

  saveState();
  playSound('finish');
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showErrorFeedback() {
  const card = $('#practiceCard');
  const char = $('#focusChar');
  if (card) {
    card.classList.remove('is-flash');
    void card.offsetWidth;
    card.classList.add('is-error', 'is-flash');
    window.setTimeout(() => card.classList.remove('is-error', 'is-flash'), 360);
  }
  if (char) {
    char.classList.remove('char-wrong');
    void char.offsetWidth;
    char.classList.add('char-wrong');
    window.setTimeout(() => char.classList.remove('char-wrong'), 340);
  }
}

/* =========================================================
   Sound
   ========================================================= */

function ensureAudio() {
  if (state.settings.sound === false) return null;
  try {
    if (!audioContext) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioContext = new Ctx();
    }
    if (audioContext.state === 'suspended') audioContext.resume();
    return audioContext;
  } catch (error) {
    return null;
  }
}

function tone(frequency, duration, type, gain, delay = 0) {
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const volume = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    volume.gain.setValueAtTime(0.0001, now);
    volume.gain.exponentialRampToValueAtTime(gain, now + 0.006);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(volume);
    volume.connect(ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  } catch (error) {
    // Audio is optional; never let it interrupt practice.
  }
}

function playSound(kind) {
  if (!state.settings.sound) return;
  if (kind === 'click') {
    tone(740, 0.035, 'sine', 0.016);
    tone(1040, 0.025, 'sine', 0.007, 0.012);
  } else if (kind === 'error') {
    tone(146, 0.11, 'square', 0.018);
  } else if (kind === 'page') {
    tone(523.25, 0.12, 'sine', 0.018);
    tone(659.25, 0.18, 'sine', 0.02, 0.07);
  } else if (kind === 'finish') {
    tone(523.25, 0.18, 'sine', 0.024);
    tone(659.25, 0.18, 'sine', 0.024, 0.1);
    tone(783.99, 0.34, 'sine', 0.026, 0.2);
  }
}

/* =========================================================
   Toast & dialogs
   ========================================================= */

function showToast(message, variant = '') {
  if (!toast) return;
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.toggle('is-accent', variant === 'accent');
  toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2400);
}

function syncSettingsUI() {
  const hintSwitch = $('#hintSwitch');
  const soundSwitch = $('#soundSwitch');
  const themeSwitch = $('#themeSwitch');
  if (hintSwitch) hintSwitch.setAttribute('aria-checked', String(state.settings.hints));
  if (soundSwitch) soundSwitch.setAttribute('aria-checked', String(state.settings.sound));
  if (themeSwitch) themeSwitch.setAttribute('aria-checked', String(state.settings.theme === 'dark'));
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', state.settings.theme === 'dark' ? '#171914' : '#f3efe5');
  syncSettingsUI();
}

function openSettings() {
  pauseSession();
  saveState();
  syncSettingsUI();
  if (settingsDialog && !settingsDialog.open) settingsDialog.showModal();
}

function openResetDialog() {
  pauseSession();
  saveState();
  if (settingsDialog?.open) settingsDialog.close();
  if (resetDialog && !resetDialog.open) resetDialog.showModal();
}

function resetProgress() {
  const settings = { ...state.settings };
  const books = Array.isArray(state.books) ? [...state.books] : [];
  const articleOverrides = state.articleOverrides && typeof state.articleOverrides === 'object' ? { ...state.articleOverrides } : {};
  const fresh = defaultState();
  fresh.settings = settings;
  fresh.books = books;
  fresh.articleOverrides = articleOverrides;
  Object.assign(state, fresh);
  levelId = 1;
  session = createSession(1);
  view = 'practice';
  lastRenderIndex = -1;
  syncViewHash();
  saveState();
  applyTheme();
  render();
  if (resetDialog?.open) resetDialog.close();
  showToast('进度已清除，从第 1 阶重新开始。', 'accent');
}

function openRangeDialog() {
  pauseSession();
  saveState();
  const current = session?.mode === 'custom' ? session.customRange : normalizeRange(state.customRange);
  const fallbackLevel = session?.mode === 'level' ? getLevel(session.levelId) : getLevel(levelId);
  const range = current || { start: fallbackLevel.start, end: fallbackLevel.end };
  const startInput = $('#rangeStart');
  const endInput = $('#rangeEnd');
  if (startInput) startInput.value = String(range.start);
  if (endInput) endInput.value = String(range.end);
  const backButton = $('#rangeBack');
  if (backButton) backButton.textContent = session?.mode === 'custom' ? '返回十阶路线' : '取消';
  updateRangePreview();
  if (rangeDialog && !rangeDialog.open) rangeDialog.showModal();
}

function updateRangePreview() {
  const startInput = $('#rangeStart');
  const endInput = $('#rangeEnd');
  const summary = $('#rangeSummary');
  const preview = $('#rangePreview');
  const error = $('#rangeError');
  if (!startInput || !endInput || !summary || !preview) return;
  const rawStart = Number(startInput.value);
  const rawEnd = Number(endInput.value);
  const valid = Number.isFinite(rawStart) && Number.isFinite(rawEnd) && rawStart >= 1 && rawStart <= FULL_TOTAL_CHARS && rawEnd >= 1 && rawEnd <= FULL_TOTAL_CHARS;
  if (!valid) {
    summary.innerHTML = '<span class="range-summary-bad">请输入 1–9901 之间的字频序号。</span>';
    preview.innerHTML = '';
    if (error) error.hidden = true;
    $$('.range-preset').forEach((button) => button.classList.remove('is-active'));
    return;
  }
  const range = normalizeRange({ start: rawStart, end: rawEnd });
  const count = range.end - range.start + 1;
  const groups = Math.max(1, Math.ceil(count / SESSION_SIZE));
  const first = ALL_CHARACTERS[range.start - 1];
  const last = ALL_CHARACTERS[range.end - 1];
  summary.innerHTML = `将练习 <b>${count}</b> 字 · <b>${groups}</b> 组 · 从「${first.char}」（#${pad3(first.rank)}）到「${last.char}」（#${pad3(last.rank)}）`;
  const slice = ALL_CHARACTERS.slice(range.start - 1, Math.min(range.end, range.start - 1 + 14));
  preview.innerHTML = slice.map((item) => `<span class="range-preview-char">${item.char}</span>`).join('')
    + (count > 14 ? `<span class="range-preview-more">+${count - 14}</span>` : '');
  if (error) error.hidden = true;
  $$('.range-preset').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.rangePreset === `${range.start}-${range.end}`);
  });
}

function applyRangeSelection() {
  const startInput = $('#rangeStart');
  const endInput = $('#rangeEnd');
  const error = $('#rangeError');
  const rawStart = Number(startInput?.value);
  const rawEnd = Number(endInput?.value);
  if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawStart < 1 || rawStart > FULL_TOTAL_CHARS || rawEnd < 1 || rawEnd > FULL_TOTAL_CHARS) {
    if (error) {
      error.hidden = false;
      error.textContent = `请输入 1–${FULL_TOTAL_CHARS} 之间的字频序号。`;
    }
    return;
  }
  const range = normalizeRange({ start: rawStart, end: rawEnd });
  if (rangeDialog?.open) rangeDialog.close();
  startCustomSession(range, 0);
  showToast(`自定义范围 ${pad3(range.start)}–${pad3(range.end)} 已开始。`, 'accent');
}

function returnToLevelRoute() {
  if (rangeDialog?.open) rangeDialog.close();
  if (session?.mode === 'level') return;
  const target = clamp(Number(state.activeLevel) || 1, 1, MAX_LEVEL);
  startLevel(target);
}

function initRangeDialog() {
  if (!rangeDialog) return;
  const startInput = $('#rangeStart');
  const endInput = $('#rangeEnd');
  if (startInput) startInput.addEventListener('input', updateRangePreview);
  if (endInput) endInput.addEventListener('input', updateRangePreview);
  $$('.range-preset').forEach((button) => {
    button.addEventListener('click', () => {
      const [start, end] = String(button.dataset.rangePreset || '').split('-').map(Number);
      if (!Number.isFinite(start) || !Number.isFinite(end)) return;
      if (startInput) startInput.value = String(start);
      if (endInput) endInput.value = String(end);
      updateRangePreview();
    });
  });
  $$('[data-range-step]').forEach((button) => {
    button.addEventListener('click', () => {
      const step = Number(button.dataset.rangeStep) || 0;
      if (!step || !endInput) return;
      const current = Number(endInput.value);
      const base = Number.isFinite(current) ? current : 0;
      endInput.value = String(clamp(base + step, 1, FULL_TOTAL_CHARS));
      updateRangePreview();
    });
  });
  if ($('#rangeApply')) $('#rangeApply').addEventListener('click', applyRangeSelection);
  if ($('#rangeBack')) $('#rangeBack').addEventListener('click', returnToLevelRoute);
  rangeDialog.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      applyRangeSelection();
    }
  });
}

function setTextSegmented(groupId, attribute, value) {
  const group = document.getElementById(groupId);
  if (!group) return;
  $$(`#${groupId} [${attribute}]`).forEach((button) => {
    button.classList.toggle('is-active', button.getAttribute(attribute) === value);
    button.setAttribute('aria-checked', String(button.getAttribute(attribute) === value));
  });
}

function getTextDialogPageSize() {
  const active = $('#textPageSizeGroup [data-text-page-size].is-active');
  return normalizeTextPageSize(active?.dataset.textPageSize);
}

function getTextDialogPageMode() {
  const active = $('#textPageModeGroup [data-text-page-mode].is-active');
  return active?.dataset.textPageMode === 'size' ? 'size' : 'natural';
}

function updateReadingStatus(message) {
  const status = $('#textReadingStatus');
  if (!status) return;
  if (typeof message === 'string') {
    status.textContent = message;
    return;
  }
  const count = textDraftReadings.length;
  status.textContent = count ? `已启用 ${count} 处古音校正` : '未启用读音校正';
}

function getTextDialogHintLevel() {
  const active = $('#textHintLevelGroup [data-text-hint-level].is-active');
  return ['off', 'keys', 'keyboard'].includes(active?.dataset.textHintLevel)
    ? active.dataset.textHintLevel
    : (state.settings.hints ? 'keyboard' : 'off');
}

function articleOverrideKey(bookId, articleId) {
  return `${bookId}::${articleId}`;
}

function getArticleContent(book, article) {
  const override = state.articleOverrides?.[articleOverrideKey(book.id, article.id)];
  if (override && typeof override.text === 'string' && override.text.trim()) {
    return {
      text: override.text,
      readings: Array.isArray(override.readings) ? override.readings : [],
      corrected: true,
    };
  }
  return {
    text: article.text,
    readings: Array.isArray(article.readings) ? article.readings : [],
    corrected: false,
  };
}

function syncReadingsEditor() {
  const input = $('#textReadingsInput');
  const count = $('#textReadingsCount');
  if (count) count.textContent = textDraftReadings.length ? `· ${textDraftReadings.length} 条` : '· 0 条';
  if (!input) return;
  if (document.activeElement === input) return;
  const serial = textDraftReadings.map((item) => {
    const row = { char: item.char, pinyin: item.pinyin };
    if (item.context) row.context = item.context;
    if (item.occurrence) row.occurrence = item.occurrence;
    return row;
  });
  input.value = JSON.stringify(serial, null, 2);
}

function readReadingsEditor() {
  const input = $('#textReadingsInput');
  if (!input) return { readings: textDraftReadings };
  const text = cleanText($('#textInput')?.value);
  const rawValue = input.value.trim();
  if (!rawValue) {
    textDraftReadings = [];
    updateReadingStatus();
    return { readings: [] };
  }
  try {
    const parsed = JSON.parse(rawValue);
    const raw = Array.isArray(parsed) ? parsed : parsed?.readings;
    if (!Array.isArray(raw)) throw new Error('读音校正应是数组，或包含 readings 数组。');
    const readings = normalizeReadings(raw, text);
    textDraftReadings = readings;
    updateReadingStatus();
    const count = $('#textReadingsCount');
    if (count) count.textContent = readings.length ? `· ${readings.length} 条` : '· 0 条';
    return { readings };
  } catch (error) {
    return { error: error instanceof SyntaxError ? '读音校正 JSON 格式错误。' : error.message };
  }
}

function updateProofActions() {
  const save = $('#textSaveArticle');
  const restore = $('#textRestoreArticle');
  const status = $('#textProofStatus');
  if (!save || !restore) return;
  const book = textDraftBook ? getBookById(textDraftBook.bookId) : null;
  const article = book?.articles.find((item) => item.id === textDraftBook?.articleId);
  if (!book || !article) {
    save.hidden = true;
    restore.hidden = true;
    if (status) status.textContent = '';
    return;
  }
  const override = state.articleOverrides?.[articleOverrideKey(book.id, article.id)];
  save.hidden = false;
  restore.hidden = !override;
  if (status) status.textContent = override ? '当前篇目使用本机校对版' : '当前为书库原文';
}

function saveArticleDraft() {
  const book = textDraftBook ? getBookById(textDraftBook.bookId) : null;
  const article = book?.articles.find((item) => item.id === textDraftBook?.articleId);
  if (!book || !article) return;
  const textInput = $('#textInput');
  const text = cleanText(textInput?.value);
  if (!text) {
    showToast('正文不能为空。', 'accent');
    return;
  }
  const editor = readReadingsEditor();
  if (editor.error) {
    showToast(editor.error, 'accent');
    return;
  }
  let data;
  try {
    const readings = normalizeReadings(editor.readings, text);
    data = buildTextData(text, getTextDialogPageSize(), getTextDialogPageMode(), readings);
    if (!data.targetCount) throw new Error('正文中没有可练习的汉字。');
    state.articleOverrides[articleOverrideKey(book.id, article.id)] = {
      text,
      readings,
      updatedAt: Date.now(),
    };
  } catch (error) {
    showToast(error.message, 'accent');
    return;
  }
  textDraftBook = {
    bookId: book.id,
    bookTitle: book.title,
    articleId: article.id,
    articleTitle: article.title,
  };
  textDraftSourceName = `《${book.title}》· ${article.title}`;
  const sourceLabel = $('#textSourceName');
  if (sourceLabel) sourceLabel.textContent = textDraftSourceName;
  saveState();
  populateArticleSelect(book.id, article.id);
  updateProofActions();
  updateTextValidation();
  showToast(`已保存《${book.title}》· ${article.title} 的校对。`);
}

function restoreArticleDraft() {
  const book = textDraftBook ? getBookById(textDraftBook.bookId) : null;
  const article = book?.articles.find((item) => item.id === textDraftBook?.articleId);
  if (!book || !article) return;
  delete state.articleOverrides[articleOverrideKey(book.id, article.id)];
  saveState();
  populateArticleSelect(book.id, article.id);
  loadBookArticleToDraft(book, article);
  updateProofActions();
  showToast('已恢复书库原文。');
}

function getCurrentBookArticle() {
  if (!state.customText?.bookId || !state.customText?.articleId) return null;
  const book = getBookById(state.customText.bookId);
  if (!book) return null;
  const index = book.articles.findIndex((article) => article.id === state.customText.articleId);
  if (index < 0) return null;
  return { book, article: book.articles[index], index };
}

function getNextArticleForCurrentText() {
  const current = getCurrentBookArticle();
  if (!current) return null;
  const next = current.book.articles[current.index + 1];
  if (!next) return null;
  return { book: current.book, article: next };
}

function startNextArticle() {
  const current = getCurrentBookArticle();
  const next = getNextArticleForCurrentText();
  if (!current || !next) {
    showToast('已经是这本书的最后一篇了。', 'accent');
    return;
  }
  const content = getArticleContent(next.book, next.article);
  startTextPractice({
    text: content.text,
    sourceName: `《${next.book.title}》· ${next.article.title}`,
    pageSize: state.customText.pageSize,
    pageMode: state.customText.pageMode,
    readings: content.readings,
    pageSummary: Boolean(state.customText.pageSummary),
    hintLevel: state.customText.hintLevel,
    zen: Boolean(state.customText.zen),
    pageIndex: 0,
    bookId: next.book.id,
    bookTitle: next.book.title,
    articleId: next.article.id,
    articleTitle: next.article.title,
  });
  showToast(`下一篇：《${next.article.title}》`);
}

function getAllBooks() {
  return [GUWEN_BOOK, ...(Array.isArray(state.books) ? state.books : [])];
}

function getBookById(id) {
  return getAllBooks().find((book) => book.id === id) || null;
}

function normalizeImportedBook(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('不是有效的 JSON 对象。');
  if (raw.format !== BOOK_FORMAT) throw new Error(`格式标记应为 "${BOOK_FORMAT}"。`);
  if (raw.version !== undefined && Number(raw.version) !== 1) throw new Error('目前只支持 version: 1 的书库格式。');
  const title = cleanText(raw.title).slice(0, 120);
  if (!title) throw new Error('缺少书库标题 title。');
  if (!Array.isArray(raw.articles) || !raw.articles.length) throw new Error('articles 必须是非空数组。');
  if (raw.articles.length > BOOK_MAX_ARTICLES) throw new Error(`篇目超过 ${BOOK_MAX_ARTICLES} 篇上限。`);

  const articles = [];
  let totalChars = 0;
  raw.articles.forEach((article, index) => {
    if (!article || typeof article !== 'object') throw new Error(`第 ${index + 1} 篇不是对象。`);
    const articleTitle = cleanText(article.title).slice(0, 160);
    const text = cleanText(article.text);
    if (!articleTitle) throw new Error(`第 ${index + 1} 篇缺少标题 title。`);
    if (!text) throw new Error(`《${articleTitle}》缺少正文 text。`);
    const articleReadings = normalizeReadings(article.readings, text);
    const data = buildTextData(text, TEXT_PAGE_SIZE, 'natural', articleReadings);
    if (!data.targetCount) throw new Error(`《${articleTitle}》没有可练习的汉字。`);
    totalChars += text.length;
    const baseArticleId = String(article.id || `article-${index + 1}`).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
    let articleId = baseArticleId || `article-${index + 1}`;
    let suffix = 2;
    while (articles.some((item) => item.id === articleId)) {
      articleId = `${baseArticleId}-${suffix}`;
      suffix += 1;
    }
    articles.push({
      id: articleId,
      title: articleTitle,
      author: cleanText(article.author).slice(0, 80) || fileOrAuthorFallback(raw.author),
      source: cleanText(article.source).slice(0, 160),
      readings: articleReadings,
      text,
    });
  });
  if (totalChars > 500000) throw new Error('书库总字数超过 50 万字上限，请拆分后导入。');
  const storedChars = (state.books || []).reduce((sum, book) => sum + (book.articles || []).reduce((bookSum, article) => bookSum + String(article.text || '').length, 0), 0);
  if (storedChars + totalChars > 600000) throw new Error('已导入书库总容量接近上限，请先清理浏览器数据或拆分书库。');

  const baseId = String(raw.id || 'book').replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'book';
  let bookId = `imported-${baseId}`;
  let suffix = 2;
  while (getAllBooks().some((book) => book.id === bookId)) {
    bookId = `imported-${baseId}-${suffix}`;
    suffix += 1;
  }

  return {
    id: bookId,
    title,
    author: cleanText(raw.author).slice(0, 120) || '自定义书库',
    source: cleanText(raw.source).slice(0, 160),
    description: cleanText(raw.description).slice(0, 300),
    builtin: false,
    articles,
  };
}

function fileOrAuthorFallback(value) {
  return cleanText(value).slice(0, 80) || '佚名';
}

function populateArticleSelect(bookId, selectedArticleId = '') {
  const select = $('#textArticleSelect');
  if (!select) return;
  const book = getBookById(bookId);
  if (!book) {
    select.innerHTML = '<option value="">选择篇目</option>';
    select.disabled = true;
    return;
  }
  select.disabled = false;
  select.innerHTML = '<option value="">选择篇目</option>' + book.articles.map((article) =>
    `<option value="${escapeHTML(article.id)}">${escapeHTML(article.title)}${article.author ? ` · ${escapeHTML(article.author)}` : ''}${state.articleOverrides?.[articleOverrideKey(book.id, article.id)] ? ' · 已校对' : ''}</option>`
  ).join('');
  select.value = book.articles.some((article) => article.id === selectedArticleId) ? selectedArticleId : '';
}

function populateBookSelects(bookId = '', articleId = '') {
  const select = $('#textBookSelect');
  if (!select) return;
  select.innerHTML = '<option value="">自由文本 / 粘贴</option>' + getAllBooks().map((book) =>
    `<option value="${escapeHTML(book.id)}">${escapeHTML(book.title)}${book.builtin ? '（内置）' : ''}</option>`
  ).join('');
  const validBook = getAllBooks().some((book) => book.id === bookId);
  select.value = validBook ? bookId : '';
  populateArticleSelect(select.value, articleId);
}

function loadBookArticleToDraft(book, article) {
  if (!book || !article) return;
  const content = getArticleContent(book, article);
  const textInput = $('#textInput');
  if (textInput) textInput.value = content.text;
  textDraftBook = {
    bookId: book.id,
    bookTitle: book.title,
    articleId: article.id,
    articleTitle: article.title,
  };
  textDraftSourceName = `《${book.title}》· ${article.title}`;
  try {
    textDraftReadings = normalizeReadings(content.readings, content.text);
  } catch {
    textDraftReadings = [];
  }
  updateReadingStatus();
  syncReadingsEditor();
  updateProofActions();
  const sourceLabel = $('#textSourceName');
  if (sourceLabel) sourceLabel.textContent = textDraftSourceName;
  const status = $('#textBookStatus');
  if (status) status.textContent = `${article.author || ''}${article.author && article.source ? ' · ' : ''}${article.source || ''}`;
  updateTextValidation();
}

function clearDraftBookSelection() {
  textDraftBook = null;
  textDraftReadings = [];
  updateReadingStatus();
  syncReadingsEditor();
  updateProofActions();
  const bookSelect = $('#textBookSelect');
  const articleSelect = $('#textArticleSelect');
  if (bookSelect) bookSelect.value = '';
  if (articleSelect) {
    articleSelect.innerHTML = '<option value="">选择篇目</option>';
    articleSelect.disabled = true;
  }
  const status = $('#textBookStatus');
  if (status) status.textContent = '';
}

async function handleBookFile(file) {
  const status = $('#textBookStatus');
  if (!file) return;
  if (file.size > BOOK_FILE_MAX_BYTES) {
    if (status) status.textContent = '书库文件超过 2 MB。';
    showToast('书库文件超过 2 MB，请拆分后导入。', 'accent');
    return;
  }
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
    if (status) status.textContent = '请选择 .json 书库文件。';
    return;
  }
  if ((state.books || []).length >= 30) {
    if (status) status.textContent = '最多保存 30 个自导入书库。';
    return;
  }
  try {
    const raw = JSON.parse(await file.text());
    const book = normalizeImportedBook(raw);
    state.books = [...(state.books || []), book];
    saveState();
    populateBookSelects(book.id);
    if (book.articles[0]) {
      populateArticleSelect(book.id, book.articles[0].id);
      loadBookArticleToDraft(book, book.articles[0]);
    }
    if (status) status.textContent = `已导入《${book.title}》· ${book.articles.length} 篇`;
    showToast(`书库《${book.title}》已导入。`);
  } catch (error) {
    const message = error instanceof SyntaxError ? 'JSON 解析失败，请检查文件格式。' : error.message;
    if (status) status.textContent = message;
    showToast(message, 'accent');
  }
}

async function handleReadingFile(file) {
  const status = $('#textReadingStatus');
  if (!file) return;
  if (file.size > 200 * 1024) {
    if (status) status.textContent = '读音文件超过 200 KB。';
    return;
  }
  const textInput = $('#textInput');
  const text = cleanText(textInput?.value);
  if (!text) {
    if (status) status.textContent = '请先填入或上传正文，再上传读音校正。';
    return;
  }
  try {
    const parsed = JSON.parse(await file.text());
    const raw = Array.isArray(parsed) ? parsed : parsed?.readings;
    if (!Array.isArray(raw)) throw new Error('读音文件应是数组，或包含 readings 数组。');
    textDraftReadings = normalizeReadings(raw, text);
    updateReadingStatus(`已载入 ${textDraftReadings.length} 处读音校正`);
    syncReadingsEditor();
    updateTextValidation();
    showToast(`已载入 ${textDraftReadings.length} 处读音校正。`);
  } catch (error) {
    const message = error instanceof SyntaxError ? '读音 JSON 解析失败。' : error.message;
    if (status) status.textContent = message;
    showToast(message, 'accent');
  }
}

function openTextDialog() {
  pauseSession();
  saveState();
  const textInput = $('#textInput');
  if (textInput) textInput.value = state.customText?.text || '';
  textDraftSourceName = state.customText?.sourceName || '';
  textDraftBook = state.customText?.bookId
    ? {
        bookId: state.customText.bookId,
        bookTitle: state.customText.bookTitle,
        articleId: state.customText.articleId,
        articleTitle: state.customText.articleTitle,
      }
    : null;
  const sourceLabel = $('#textSourceName');
  if (sourceLabel) sourceLabel.textContent = textDraftSourceName || '从书库选择篇目，或直接粘贴';
  const preferredBook = state.customText
    ? (textDraftBook?.bookId || '')
    : GUWEN_BOOK.id;
  if (preferredBook && !getBookById(preferredBook)) textDraftBook = null;
  populateBookSelects(preferredBook, textDraftBook?.articleId || '');
  const bookStatus = $('#textBookStatus');
  if (bookStatus) {
    const book = getBookById(preferredBook);
    bookStatus.textContent = book ? `《${book.title}》· ${book.articles.length} 篇` : '';
  }
  const zenSwitch = $('#textZenSwitch');
  const pageSummarySwitch = $('#textPageSummarySwitch');
  const hintLevel = state.customText?.hintLevel || (state.settings.hints ? 'keyboard' : 'off');
  setTextSegmented('textHintLevelGroup', 'data-text-hint-level', hintLevel);
  setTextSegmented('textPageModeGroup', 'data-text-page-mode', state.customText?.pageMode === 'size' ? 'size' : 'natural');
  setTextSegmented('textPageSizeGroup', 'data-text-page-size', String(state.customText?.pageSize || TEXT_PAGE_SIZE));
  textDraftReadings = Array.isArray(state.customText?.readings) ? state.customText.readings : [];
  updateReadingStatus();
  syncReadingsEditor();
  updateProofActions();
  if (pageSummarySwitch) pageSummarySwitch.setAttribute('aria-checked', String(Boolean(state.customText?.pageSummary)));
  if (zenSwitch) zenSwitch.setAttribute('aria-checked', String(state.customText ? Boolean(state.customText.zen) : true));
  const fileInput = $('#textFile');
  if (fileInput) fileInput.value = '';
  const resumeButton = $('#textResume');
  if (resumeButton) {
    resumeButton.hidden = !state.customText;
    if (state.customText) {
      const page = (state.customText.pageIndex || 0) + 1;
      resumeButton.textContent = `继续上次 · 第 ${page} 页`;
    }
  }
  updateTextValidation();
  if (textDialog && !textDialog.open) textDialog.showModal();
}

function scheduleTextValidation() {
  if (textValidateTimer) window.clearTimeout(textValidateTimer);
  textValidateTimer = window.setTimeout(() => {
    textValidateTimer = null;
    updateTextValidation();
  }, 120);
}

function updateTextValidation() {
  const textInput = $('#textInput');
  const validation = $('#textValidation');
  const applyButton = $('#textApply');
  if (!textInput || !validation) return;
  const text = cleanText(textInput.value);
  const pageSize = getTextDialogPageSize();
  const pageMode = getTextDialogPageMode();
  const editor = readReadingsEditor();
  const readings = editor.readings || [];
  const readingError = editor.error || '';
  const data = buildTextData(text, pageSize, pageMode, readings);
  let stateClass = 'is-ok';
  let message = '';
  let canStart = true;

  if (!text) {
    stateClass = 'is-neutral';
    message = '粘贴文本或上传文件后，这里会显示校验结果。';
    canStart = false;
  } else if (!data.targetCount) {
    stateClass = 'is-error';
    message = '没有找到可练习的汉字。当前字表覆盖前 9901 个汉字。';
    canStart = false;
  } else if (readingError) {
    stateClass = 'is-error';
    message = `读音校正无效：${escapeHTML(readingError)}`;
    canStart = false;
  } else {
    const pageCopy = pageMode === 'natural' ? `自然分段 · 目标每页 ${pageSize} 字` : `每页 ${pageSize} 字`;
    message = `可练习 <b>${data.targetCount}</b> 汉字 · <b>${data.pageCount}</b> 页 · ${pageCopy}${readings.length ? ` · <b>${readings.length}</b> 处古音校正` : ''}`;
    if (data.unsupportedCount) {
      message += `<br><span class="text-validation-sub">另有 ${data.unsupportedCount} 个汉字不在前 9901 字表内，会保留显示但自动跳过。</span>`;
    }
    if (data.targetCount > TEXT_HARD_LIMIT) {
      stateClass = 'is-error';
      message += `<br><span class="text-validation-sub">超过 ${TEXT_HARD_LIMIT} 字上限，请分批粘贴或分文件上传。</span>`;
      canStart = false;
    } else if (data.targetCount > TEXT_SOFT_LIMIT) {
      stateClass = 'is-warn';
      message += `<br><span class="text-validation-sub">文本较长，将分成 ${data.pageCount} 页。建议每次不超过 ${TEXT_SOFT_LIMIT} 字。</span>`;
    }
  }

  validation.className = `text-validation ${stateClass}`;
  validation.innerHTML = message;
  if (applyButton) applyButton.disabled = !canStart;
}

function applyTextDialog() {
  const textInput = $('#textInput');
  const text = cleanText(textInput?.value);
  const pageSize = getTextDialogPageSize();
  const pageMode = getTextDialogPageMode();
  const editor = readReadingsEditor();
  if (editor.error) {
    updateTextValidation();
    return;
  }
  const readings = editor.readings || [];
  const data = buildTextData(text, pageSize, pageMode, readings);
  if (!text || !data.targetCount) {
    updateTextValidation();
    return;
  }
  if (data.targetCount > TEXT_HARD_LIMIT) {
    updateTextValidation();
    return;
  }
  const hintLevel = getTextDialogHintLevel();
  const zen = $('#textZenSwitch')?.getAttribute('aria-checked') === 'true';
  const pageSummary = $('#textPageSummarySwitch')?.getAttribute('aria-checked') === 'true';
  if (textDialog?.open) textDialog.close();
  startTextPractice({
    text,
    sourceName: textDraftSourceName || '粘贴文本',
    pageSize,
    pageMode,
    readings,
    pageSummary,
    hintLevel,
    zen,
    pageIndex: 0,
    bookId: textDraftBook?.bookId || null,
    bookTitle: textDraftBook?.bookTitle || null,
    articleId: textDraftBook?.articleId || null,
    articleTitle: textDraftBook?.articleTitle || null,
  });
}

async function handleTextFile(file) {
  if (!file) return;
  if (file.size > TEXT_FILE_MAX_BYTES) {
    showToast('文件超过 1 MB，请拆分后再上传。', 'accent');
    return;
  }
  if (!/\.(txt|md|markdown)$/i.test(file.name) && !/^text\//.test(file.type)) {
    showToast('请选择 .txt 或 .md 文本文件。', 'accent');
    return;
  }
  try {
    const buffer = await file.arrayBuffer();
    let decoded = '';
    try {
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (error) {
      decoded = new TextDecoder('gb18030').decode(buffer);
    }
    decoded = decoded.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const textInput = $('#textInput');
    if (textInput) textInput.value = decoded;
    textDraftSourceName = file.name;
    clearDraftBookSelection();
    const sourceLabel = $('#textSourceName');
    if (sourceLabel) sourceLabel.textContent = file.name;
    updateTextValidation();
    showToast(`已读取 ${file.name}`);
  } catch (error) {
    showToast('读取文件失败，请尝试另存为 UTF-8 文本后重新上传。', 'accent');
  }
}

async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText();
    if (!text) {
      showToast('剪贴板为空，或浏览器未授权读取。', 'accent');
      return;
    }
    const textInput = $('#textInput');
    if (textInput) textInput.value = text;
    textDraftSourceName = '剪贴板文本';
    clearDraftBookSelection();
    const sourceLabel = $('#textSourceName');
    if (sourceLabel) sourceLabel.textContent = '剪贴板文本';
    updateTextValidation();
  } catch (error) {
    showToast('无法读取剪贴板，请直接粘贴到文本框。', 'accent');
  }
}

function initTextDialog() {
  if (!textDialog) return;
  const textInput = $('#textInput');
  const fileInput = $('#textFile');
  if (textInput) {
    textInput.addEventListener('input', scheduleTextValidation);
    textInput.addEventListener('paste', () => {
      if (!textDraftBook) {
        textDraftSourceName = '粘贴文本';
        const sourceLabel = $('#textSourceName');
        if (sourceLabel) sourceLabel.textContent = '粘贴文本';
      }
    });
  }
  if ($('#textUploadButton') && fileInput) {
    $('#textUploadButton').addEventListener('click', () => fileInput.click());
  }
  if (fileInput) {
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) handleTextFile(file);
    });
  }
  if ($('#textPasteButton')) $('#textPasteButton').addEventListener('click', pasteFromClipboard);
  const bookSelect = $('#textBookSelect');
  const articleSelect = $('#textArticleSelect');
  const bookFile = $('#textBookFile');
  if (bookSelect) {
    bookSelect.addEventListener('change', () => {
      textDraftBook = null;
      populateArticleSelect(bookSelect.value);
      updateProofActions();
      const status = $('#textBookStatus');
      const book = getBookById(bookSelect.value);
      if (status) status.textContent = book ? `《${book.title}》· ${book.articles.length} 篇 · 请选择篇目` : '';
      textDraftSourceName = '自定义文本';
      const sourceLabel = $('#textSourceName');
      if (sourceLabel) sourceLabel.textContent = '自定义文本';
    });
  }
  if (articleSelect) {
    articleSelect.addEventListener('change', () => {
      const book = getBookById(bookSelect?.value);
      const article = book?.articles.find((item) => item.id === articleSelect.value);
      if (book && article) {
        loadBookArticleToDraft(book, article);
      } else {
        textDraftBook = null;
        updateProofActions();
        textDraftSourceName = '自定义文本';
        const sourceLabel = $('#textSourceName');
        if (sourceLabel) sourceLabel.textContent = '自定义文本';
      }
    });
  }
  if ($('#textImportBook') && bookFile) {
    $('#textImportBook').addEventListener('click', () => bookFile.click());
  }
  if (bookFile) {
    bookFile.addEventListener('change', () => {
      const file = bookFile.files?.[0];
      if (file) handleBookFile(file);
      bookFile.value = '';
    });
  }
  if ($('#textApply')) $('#textApply').addEventListener('click', applyTextDialog);
  if ($('#textResume')) {
    $('#textResume').addEventListener('click', () => {
      if (!state.customText) return;
      const alreadyInText = session?.mode === 'text';
      if (textDialog?.open) textDialog.close();
      if (!alreadyInText) startTextPage(state.customText.pageIndex);
    });
  }
  $$('#textHintLevelGroup [data-text-hint-level]').forEach((button) => {
    button.addEventListener('click', () => {
      setTextSegmented('textHintLevelGroup', 'data-text-hint-level', button.dataset.textHintLevel);
    });
  });
  $$('#textPageSizeGroup [data-text-page-size]').forEach((button) => {
    button.addEventListener('click', () => {
      setTextSegmented('textPageSizeGroup', 'data-text-page-size', button.dataset.textPageSize);
      updateTextValidation();
    });
  });
  $$('#textPageModeGroup [data-text-page-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      setTextSegmented('textPageModeGroup', 'data-text-page-mode', button.dataset.textPageMode);
      updateTextValidation();
    });
  });
  const readingFile = $('#textReadingFile');
  if ($('#textImportReading') && readingFile) {
    $('#textImportReading').addEventListener('click', () => readingFile.click());
  }
  if (readingFile) {
    readingFile.addEventListener('change', () => {
      const file = readingFile.files?.[0];
      if (file) handleReadingFile(file);
      readingFile.value = '';
    });
  }
  if ($('#textSaveArticle')) $('#textSaveArticle').addEventListener('click', saveArticleDraft);
  if ($('#textRestoreArticle')) $('#textRestoreArticle').addEventListener('click', restoreArticleDraft);
  let readingsTimer = null;
  if ($('#textReadingsInput')) {
    $('#textReadingsInput').addEventListener('input', () => {
      window.clearTimeout(readingsTimer);
      readingsTimer = window.setTimeout(updateTextValidation, 280);
    });
  }
  ['#textPageSummarySwitch', '#textZenSwitch'].forEach((selector) => {
    const button = $(selector);
    if (!button) return;
    button.addEventListener('click', () => {
      const next = button.getAttribute('aria-checked') !== 'true';
      button.setAttribute('aria-checked', String(next));
    });
  });
}

function toggleHints() {
  state.settings.hints = !state.settings.hints;
  saveState();
  render();
}

function toggleSound() {
  state.settings.sound = !state.settings.sound;
  saveState();
  syncSettingsUI();
  if (state.settings.sound) {
    ensureAudio();
    playSound('click');
  }
  render();
}

function toggleTheme() {
  state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
  saveState();
  applyTheme();
  render();
}

/* =========================================================
   Derived statistics
   ========================================================= */

function completedLevelCount() {
  return LEVELS.filter((level) => Boolean(state.levels[String(level.id)]?.completed)).length;
}

function todayChars() {
  const key = todayKey();
  return state.sessions.reduce((total, record) => {
    if (!record?.ts || dateKey(new Date(record.ts)) !== key) return total;
    return total + (Number(record.chars) || 0);
  }, 0);
}

function bestCpm() {
  return state.sessions.reduce((best, record) => Math.max(best, Number(record.cpm) || 0), 0);
}

function averageAccuracy() {
  let correct = 0;
  let total = 0;
  for (const record of state.sessions) {
    correct += Number(record.correctKeys) || 0;
    total += (Number(record.correctKeys) || 0) + (Number(record.errors) || 0);
  }
  return total ? (correct / total) * 100 : 0;
}

function practiceStreak() {
  const days = new Set(state.sessions.map((record) => dateKey(new Date(record.ts))));
  if (!days.size) return 0;
  let cursor = new Date();
  if (!days.has(dateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(dateKey(cursor))) return 0;
  }
  let streak = 0;
  while (days.has(dateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function allCharStats() {
  const rows = [];
  for (const level of LEVELS) {
    const levelStat = state.levels[String(level.id)];
    if (!levelStat?.charStats) continue;
    for (const [char, stat] of Object.entries(levelStat.charStats)) {
      if (!stat) continue;
      rows.push({
        char,
        seen: Number(stat.seen) || 0,
        errors: Number(stat.errors) || 0,
        levelId: level.id,
        meta: CHAR_BY_CHAR.get(char),
      });
    }
  }
  for (const [char, stat] of Object.entries(state.extraCharStats || {})) {
    if (!stat) continue;
    rows.push({
      char,
      seen: Number(stat.seen) || 0,
      errors: Number(stat.errors) || 0,
      levelId: null,
      meta: CHAR_BY_CHAR.get(char),
    });
  }
  return rows;
}

/* =========================================================
   Shared renderers
   ========================================================= */

function levelStatus(level) {
  const stat = state.levels[String(level.id)];
  if (stat?.completed) return 'complete';
  if (level.id > state.unlockedLevel) return 'locked';
  if (session?.mode === 'level' && level.id === session.levelId && view === 'practice') return 'active';
  return 'open';
}

function renderSidebar() {
  const completed = completedLevelCount();
  const isCustomActive = session?.mode === 'custom';
  const isTextActive = session?.mode === 'text';
  const activeId = isCustomActive || isTextActive ? null : (session?.levelId || levelId);
  const routePercent = (completed / MAX_LEVEL) * 100;
  const activeLevel = activeId ? getLevel(activeId) : null;
  const customInfo = customGroupInfo(session);
  const savedRange = normalizeRange(state.customRange);
  const customLabel = isCustomActive && customInfo
    ? `${pad3(customInfo.range.start)}–${pad3(customInfo.range.end)}`
    : savedRange
      ? `${pad3(savedRange.start)}–${pad3(savedRange.end)}`
      : '按字频选择区间';
  const customMark = isCustomActive
    ? session?.finished
      ? session.rangeCompleted ? '范围完成' : '已保存'
      : '进行中'
    : '设置';
  const textSource = escapeHTML(state.customText?.sourceName || '');
  const textLabel = isTextActive
    ? `${textSource || '当前文本'} · 第 ${session.textPageIndex + 1}/${session.textPageCount} 页`
    : state.customText
      ? `${textSource || '上次文本'} · 继续`
      : '粘贴或上传文本';
  const textMark = isTextActive
    ? session?.finished
      ? '已保存'
      : '进行中'
    : state.customText
      ? '继续'
      : '设置';

  return `
    <aside class="sidebar" aria-label="主导航">
      <button class="brand" type="button" data-action="brand" aria-label="回到练习">
        <span class="brand-mark">鹤</span>
        <span class="brand-copy">
          <strong>鹤字</strong>
          <span>小鹤双拼 · 字频练习</span>
        </span>
      </button>

      <nav class="nav" aria-label="页面">
        <button class="nav-item ${view === 'practice' ? 'is-active' : ''}" type="button" data-nav="practice">
          ${icon('practice')}<span>练习</span><span class="nav-shortcut">01</span>
        </button>
        <button class="nav-item ${view === 'keymap' ? 'is-active' : ''}" type="button" data-nav="keymap">
          ${icon('keymap')}<span>键位图</span><span class="nav-shortcut">02</span>
        </button>
        <button class="nav-item ${view === 'stats' ? 'is-active' : ''}" type="button" data-nav="stats">
          ${icon('stats')}<span>学习数据</span><span class="nav-shortcut">03</span>
        </button>
      </nav>

      <div class="level-nav">
        <div class="section-label">
          <span>字频路线</span>
          <span>${completed} / ${MAX_LEVEL}</span>
        </div>
        <button class="custom-route ${isCustomActive ? 'is-active' : ''}" type="button" data-action="range" title="自定义要练习的字频范围">
          <span class="custom-route-icon">${icon('sliders')}</span>
          <span class="custom-route-copy">
            <strong>自定义范围</strong>
            <small>${customLabel}</small>
          </span>
          <span class="custom-route-mark">${customMark}</span>
        </button>
        <button class="custom-route text-route ${isTextActive ? 'is-active' : ''}" type="button" data-action="text-open" title="自定义文本练习">
          <span class="custom-route-icon">${icon('fileText')}</span>
          <span class="custom-route-copy">
            <strong>自定义文本</strong>
            <small>${textLabel}</small>
          </span>
          <span class="custom-route-mark">${textMark}</span>
        </button>
        <div class="level-list">
          ${LEVELS.map((level) => {
            const status = levelStatus(level);
            const stat = state.levels[String(level.id)];
            const isActive = level.id === activeId;
            const mark =
              status === 'complete'
                ? `<span class="level-mark">${icon('check')}</span>`
                : status === 'locked'
                  ? `<span class="level-mark">${icon('lock')}</span>`
                  : isActive
                    ? '<span class="level-mark"><span class="level-dot"></span></span>'
                    : '<span class="level-mark"></span>';
            return `
              <button
                class="level-item ${isActive ? 'is-active' : ''} ${status === 'complete' ? 'is-complete' : ''} ${status === 'locked' ? 'is-locked' : ''}"
                type="button"
                data-level="${level.id}"
                aria-current="${isActive ? 'step' : 'false'}"
                aria-disabled="${status === 'locked'}"
                title="${status === 'locked' ? '完成上一阶后解锁' : `${level.title} · 字频 ${levelRange(level)}${stat?.bestCpm ? ` · 最佳 ${formatCpm(stat.bestCpm)} 字/分` : ''}`}"
              >
                <span class="level-index">${pad2(level.id)}</span>
                <span class="level-copy">
                  <strong>${level.title}</strong>
                  <small>${levelRange(level)}</small>
                </span>
                ${mark}
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="sidebar-footer">
        <div class="route-progress">
          <span>路线进度</span>
          <b>${completed} / ${MAX_LEVEL} 阶</b>
        </div>
        <div class="route-track" aria-hidden="true"><i style="width:${routePercent}%"></i></div>
        <p class="sidebar-note">${isTextActive && session?.mode === 'text'
          ? session.textComplete
            ? `当前：${textSource || '自定义文本'} · 全文完成`
            : `当前：${textSource || '自定义文本'} · 第 ${session.textPageIndex + 1}/${session.textPageCount} 页`
          : isCustomActive && customInfo
            ? session?.finished && session.rangeCompleted
              ? `当前：自定义 ${pad3(customInfo.range.start)}–${pad3(customInfo.range.end)} · 范围完成`
              : `当前：自定义 ${pad3(customInfo.range.start)}–${pad3(customInfo.range.end)} · 第 ${customInfo.groupNumber}/${customInfo.groupCount} 组`
            : activeLevel
              ? `当前：第 ${pad2(activeLevel.id)} 阶 · ${activeLevel.title}`
              : '从最高频的 50 个字开始'}</p>
        <p class="sidebar-note">词频 ${FULL_TOTAL_CHARS} · 十阶 500 · 本地保存</p>
      </div>
    </aside>
  `;
}

function renderTopbar() {
  const level = session?.mode === 'level' ? getLevel(session.levelId) : getLevel(levelId);
  const customInfo = customGroupInfo(session);
  const isText = session?.mode === 'text';
  const pageName = view === 'practice'
    ? isText
      ? `文本 · 第 ${session.textPageIndex + 1}/${session.textPageCount} 页`
      : customInfo
        ? `自定义 ${pad3(customInfo.range.start)}–${pad3(customInfo.range.end)}`
        : `第 ${pad2(level.id)} 阶`
    : view === 'keymap'
      ? '键位图'
      : '学习数据';
  const today = todayChars();
  const best = bestCpm();
  return `
    <header class="topbar">
      <div class="breadcrumb">
        <span>鹤字</span><span class="slash">/</span><b>${pageName}</b>
      </div>
      <div class="topbar-right">
        <div class="top-stat"><span>今日</span><b>${today}</b><small>字</small></div>
        <div class="top-stat"><span>最佳</span><b>${best ? formatCpm(best) : '—'}</b><small>字/分</small></div>
        <button class="icon-button" type="button" data-action="theme" aria-label="${state.settings.theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}">
          ${icon(state.settings.theme === 'dark' ? 'sun' : 'moon')}
        </button>
        <button class="icon-button" type="button" data-action="settings" aria-label="打开练习设置">
          ${icon('settings')}
        </button>
      </div>
    </header>
  `;
}

function renderPageHead({ eyebrow, title, levelTitle = '', description, routeIcon = 'route', routeStrong, routeSmall }) {
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">${eyebrow}</div>
        <h1>${title}${levelTitle ? `<span class="level-title">${levelTitle}</span>` : ''}</h1>
        <p>${description}</p>
      </div>
      <div class="head-route">
        <span class="head-route-icon">${icon(routeIcon)}</span>
        <div>
          <strong>${routeStrong}</strong>
          <small>${routeSmall}</small>
        </div>
      </div>
    </div>
  `;
}

function renderMobileLevels() {
  const isCustomActive = session?.mode === 'custom';
  const isTextActive = session?.mode === 'text';
  const activeId = isCustomActive || isTextActive ? null : (session?.levelId || levelId);
  const customInfo = customGroupInfo(session);
  const savedRange = normalizeRange(state.customRange);
  const customLabel = customInfo
    ? `${pad3(customInfo.range.start)}–${pad3(customInfo.range.end)}`
    : savedRange
      ? `${pad3(savedRange.start)}–${pad3(savedRange.end)}`
      : '范围';
  return `
    <div class="mobile-levels" aria-label="字频路线">
      <div class="mobile-levels-head">
        <span>字频路线 · 500 字</span>
        <span>${completedLevelCount()} / ${MAX_LEVEL} 阶</span>
      </div>
      <div class="mobile-levels-track">
        ${LEVELS.map((level) => {
          const stat = state.levels[String(level.id)];
          const done = Boolean(stat?.completed);
          const locked = level.id > state.unlockedLevel;
          const isActive = level.id === activeId;
          return `
            <button
              class="mobile-level ${isActive ? 'is-active' : ''} ${done ? 'is-complete' : ''} ${locked ? 'is-locked' : ''}"
              type="button"
              data-level="${level.id}"
              aria-current="${isActive ? 'step' : 'false'}"
              aria-disabled="${locked}"
            >
              <b>${pad2(level.id)}</b>
              <small>${levelRange(level)}</small>
            </button>
          `;
        }).join('')}
        <button
          class="mobile-level mobile-level-custom ${isCustomActive ? 'is-active' : ''}"
          type="button"
          data-action="range"
          aria-current="${isCustomActive ? 'step' : 'false'}"
        >
          <b>自定</b>
          <small>${customLabel}</small>
        </button>
        <button
          class="mobile-level mobile-level-custom ${isTextActive ? 'is-active' : ''}"
          type="button"
          data-action="text-open"
          aria-current="${isTextActive ? 'step' : 'false'}"
        >
          <b>文本</b>
          <small>${state.customText ? '继续' : '上传'}</small>
        </button>
      </div>
    </div>
  `;
}

function keyboardHTML(mode = 'practice') {
  return KEY_ROWS.map((row) => `
    <div class="keyboard-row">
      ${row.map((letter) => {
        const info = KEY_MAP[letter];
        const showInitial = info.initial && info.initial !== letter.toLowerCase();
        const finalValues = info.finals.map(formatFinal);
        const finals = finalValues.join(' / ');
        return `
          <button
            class="keycap ${mode === 'keymap' ? 'keymap-key' : 'practice-key'} ${mode === 'keymap' && keymapSelected === letter ? 'is-selected' : ''}"
            type="button"
            data-key="${letter}"
            data-keyboard="${mode}"
            tabindex="-1"
            title="${letter} 键 · 韵母 ${finals}"
            aria-label="${letter} 键${showInitial ? `，声母 ${info.initial}` : ''}，韵母 ${finals}"
            aria-pressed="${mode === 'keymap' ? String(keymapSelected === letter) : 'false'}"
          >
            <span class="keycap-top">
              <span class="key-letter">${letter}</span>
              ${showInitial ? `<span class="key-initial">${info.initial}</span>` : ''}
            </span>
            <span class="key-final${info.finals.length > 1 ? ' is-multi' : ''}">
              ${finalValues.map((value) => `<span>${value}</span>`).join('')}
            </span>
          </button>
        `;
      }).join('')}
    </div>
  `).join('');
}

/* =========================================================
   Practice view
   ========================================================= */

function renderPracticeView() {
  const isCustom = session.mode === 'custom';
  const customInfo = customGroupInfo(session);
  const level = isCustom ? null : getLevel(session.levelId || levelId);
  const completed = completedLevelCount();
  const nextLevel = !isCustom && level.id < MAX_LEVEL ? getLevel(level.id + 1) : null;
  const nextUnlocked = nextLevel && nextLevel.id <= state.unlockedLevel;
  const headTitle = isCustom ? '自定义范围' : `第 ${pad2(level.id)} 阶`;
  const headLevelTitle = isCustom ? `${pad3(customInfo.range.start)}–${pad3(customInfo.range.end)}` : level.title;
  const headDescription = isCustom
    ? `按字频顺序练习所选区间，每组最多 ${SESSION_SIZE} 字。当前第 ${customInfo.groupNumber} / ${customInfo.groupCount} 组；错键不会前进，直到敲对为止。`
    : '按字频从高到低，每阶 50 字。完成一组即解锁下一阶；错键不会前进，直到敲对为止。';
  const routeStrong = isCustom ? `${customInfo.groupNumber} / ${customInfo.groupCount} 组` : `${completed} / ${MAX_LEVEL} 阶`;
  const routeSmall = isCustom ? `${pad3(customInfo.range.start)}–${pad3(customInfo.range.end)} · 共 ${customInfo.span} 字` : '路线共 500 字';
  const routeMarkup = isCustom ? `
    <div class="rail-head"><span>范围</span><span>CUSTOM</span></div>
    <div class="level-brief">
      <div><strong>本组</strong><small>${pad3(customInfo.groupStart)}–${pad3(customInfo.groupEnd)} · 第 ${customInfo.groupNumber} 组</small></div>
      <span>${customInfo.groupNumber}/${customInfo.groupCount}</span>
    </div>
    <div class="level-brief">
      <div><strong>${customInfo.hasNext ? '下一组' : '范围终点'}</strong><small>${customInfo.hasNext ? `${pad3(customInfo.nextGroupStart)}–${pad3(customInfo.nextGroupEnd)}` : `${pad3(customInfo.range.start)}–${pad3(customInfo.range.end)} 已到最后`}</small></div>
      <span class="${customInfo.hasNext ? '' : 'is-done'}">${customInfo.hasNext ? `还剩 ${customInfo.span - customInfo.nextOffset} 字` : '最后一组'}</span>
    </div>
  ` : `
    <div class="rail-head"><span>路线</span><span>ROUTE</span></div>
    <div class="level-brief">
      <div><strong>本阶</strong><small>${levelRange(level)} · ${level.title}</small></div>
      <span>${completed}/${MAX_LEVEL}</span>
    </div>
    <div class="level-brief">
      <div><strong>${nextLevel ? '下一阶' : '终点'}</strong><small>${nextLevel ? `${levelRange(nextLevel)} · ${nextLevel.title}` : '高频 500 字'}</small></div>
      <span class="${nextUnlocked ? 'is-done' : ''}">${nextLevel ? (nextUnlocked ? '已解锁' : '待解锁') : '登顶'}</span>
    </div>
  `;

  return `
    ${renderPageHead({
      eyebrow: isCustom ? '自 定 义 练 习 · CUSTOM RANGE' : '字频练习 · FREQUENCY DRILL',
      title: headTitle,
      levelTitle: headLevelTitle,
      description: headDescription,
      routeIcon: isCustom ? 'sliders' : 'route',
      routeStrong,
      routeSmall,
    })}

    ${renderMobileLevels()}

    <div class="practice-layout">
      <section class="practice-card" id="practiceCard" aria-label="双拼练习区">
        <div class="card-top">
          <span class="status-pill is-idle" id="statusPill"><i></i><span id="statusText">等待开始</span></span>
          <div class="card-meta">
            <span>第 <b id="cardPosition">1</b> / ${session.chars.length} 字</span>
            <span class="dot">·</span>
            <span>全库 <b id="cardRank">#001</b></span>
          </div>
          <div class="card-timer">${icon('clock')}<span id="timer">0:00</span></div>
        </div>
        <div class="progress-track" aria-hidden="true"><i id="progressFill"></i></div>

        <div class="char-stage">
          <div class="halo" aria-hidden="true"></div>
          <div class="char-caption" id="charCaption">第 1 个 · 字频 #001</div>
          <div class="focus-char" id="focusChar" aria-live="polite">的</div>
          <div class="pinyin-row">
            <span class="pinyin" id="pinyinText">de</span>
            <span class="pinyin-divider" aria-hidden="true"></span>
            <span class="spell-code" id="spellCode">DE</span>
            <span class="multi-badge" id="multiBadge" hidden>多音</span>
          </div>

          <div class="key-slots" aria-label="双拼编码">
            <div class="code-slot is-current" id="slot0">
              <span id="slot0Label">声母</span>
              <b id="slot0Key">D</b>
              <small>INITIAL</small>
            </div>
            <span class="key-slot-join">+</span>
            <div class="code-slot" id="slot1">
              <span id="slot1Label">韵母</span>
              <b id="slot1Key">E</b>
              <small>FINAL</small>
            </div>
            <span class="slot-equals">=</span>
            <div class="slot-preview"><span id="slotPreviewText">de</span><small>拼音</small></div>
          </div>
          <div class="typing-hint" id="typingHint">按 <kbd class="hint-key">D</kbd> 开始</div>
        </div>

        <div class="queue-strip">
          <span class="queue-label">接下来</span>
          <div class="queue-chars" id="queueChars"></div>
        </div>

        <div class="keyboard-panel">
          <div class="keyboard-head">
            <span>小鹤双拼键盘 · 可点击</span>
            <span class="keyboard-legend">
              <span><i class="legend-dot"></i>下一键</span>
              <span><i class="legend-dot is-soft"></i>本字另一键</span>
            </span>
          </div>
          <div class="keyboard" id="practiceKeyboard">${keyboardHTML('practice')}</div>
        </div>

        <div class="card-actions">
          <button class="action-button" type="button" data-action="restart">${icon('refresh')}重新开始</button>
          <button class="action-button" type="button" data-action="skip">${icon('skip')}跳过此字</button>
          <button class="action-button" type="button" data-action="range">${icon('sliders')}词频范围</button>
          <button class="action-button" type="button" data-action="text-settings">${icon('fileText')}自定义文本</button>
          <span class="action-spacer"></span>
          <button class="action-button ${state.settings.sound ? 'is-on' : ''}" type="button" data-action="sound">
            ${icon(state.settings.sound ? 'volume' : 'volumeOff')}声音
          </button>
          <button class="action-button ${state.settings.hints ? 'is-on' : ''}" type="button" data-action="hints">
            ${icon(state.settings.hints ? 'eye' : 'eyeOff')}提示
          </button>
        </div>
      </section>

      <aside class="practice-rail" aria-label="练习信息">
        <div class="rail-card">
          <div class="rail-head"><span>实时</span><span>LIVE</span></div>
          <div class="live-speed"><strong id="liveCpm">0</strong><span>字 / 分</span></div>
          <div class="live-split">
            <div><span>准确率</span><b id="liveAccuracy">100%</b></div>
            <div><span>错键</span><b id="liveErrors">0</b></div>
          </div>
        </div>

        <div class="rail-card">
          <div class="rail-head"><span>字频坐标</span><span>RANK</span></div>
          <div class="rank-number"><span id="rankNumber">001</span><small id="rankDenom">/ ${FULL_TOTAL_CHARS}</small></div>
          <div class="rank-track" aria-hidden="true"><i id="rankTrackFill"></i></div>
          <p id="rankCopy">前 1 个高频字，累计覆盖约 4.09% 的现代汉语文本。</p>
        </div>

        <div class="rail-card">
          <div class="rail-head"><span>本字拆解</span><span>KEY</span></div>
          <div class="tip-lines" id="tipLines"></div>
          <p class="tip-note" id="multiText" hidden></p>
        </div>

        <div class="rail-card">
          ${routeMarkup}
        </div>
      </aside>
    </div>
  `;
}

function renderTextTokens(tokens, currentIndex) {
  return tokens.map((token) => {
    if (token.type === 'target') {
      const classes = ['text-token', 'is-target'];
      if (token.pageIndex < currentIndex) classes.push('is-done');
      if (token.pageIndex === currentIndex) classes.push('is-current');
      return `<span class="${classes.join(' ')}" data-target-index="${token.pageIndex}" title="${formatPinyinDisplay(token.meta.pinyin)} · ${token.meta.code}">${token.char}</span>`;
    }
    if (token.type === 'unsupported') {
      return `<span class="text-token is-unsupported" title="不在前 ${FULL_TOTAL_CHARS} 字表内，自动跳过">${escapeHTML(token.char)}</span>`;
    }
    return `<span class="text-token is-punct">${escapeHTML(token.text)}</span>`;
  }).join('');
}

function syncTextStream() {
  if (session?.mode !== 'text') return;
  const stream = $('#textStream');
  if (!stream) return;
  stream.innerHTML = renderTextTokens(session.textTokens || [], session.index);
  const current = stream.querySelector('.is-current');
  if (current) {
    const targetTop = current.offsetTop - stream.clientHeight / 2 + current.clientHeight / 2;
    stream.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  }
  if ($('#textPageLabel')) {
    $('#textPageLabel').textContent = `第 ${session.textPageIndex + 1} / ${session.textPageCount} 页`;
  }
}

function syncPractice() {
  if (!session || view !== 'practice' || session.finished) return;
  const char = currentChar();
  if (!char) return;
  if (session.mode === 'text') syncTextStream();
  const code = currentCode();
  const displayPinyin = displayPinyinFor(char, code);
  const position = session.keyIndex;
  const { initial, final } = splitPinyin(displayPinyin);
  const finalDisplay = formatFinal(final);
  const statusPill = $('#statusPill');
  const statusText = $('#statusText');
  const focusChar = $('#focusChar');
  const progressFill = $('#progressFill');
  const timer = $('#timer');

  if (statusPill) statusPill.classList.toggle('is-idle', !session.started);
  if (statusText) statusText.textContent = session.started ? '练习中' : '等待开始';
  if ($('#cardPosition')) $('#cardPosition').textContent = String(session.index + 1);
  const hasRank = Number.isFinite(char.rank);
  if ($('#cardRank')) $('#cardRank').textContent = hasRank ? `#${pad3(char.rank)}` : '补充';
  if ($('#charCaption')) $('#charCaption').textContent = hasRank ? `第 ${session.index + 1} 个 · 字频 #${pad3(char.rank)}` : `第 ${session.index + 1} 个 · 古文补充`;
  if (focusChar) focusChar.textContent = char.char;
  if ($('#pinyinText')) $('#pinyinText').textContent = formatPinyinDisplay(displayPinyin);
  if ($('#spellCode')) {
    const zenMode = document.body.classList.contains('zen-mode');
    if (zenMode) {
      const typed = session.typedKeys || '';
      $('#spellCode').innerHTML = [0, 1].map((slot) => {
        const value = typed[slot] || (hintsOn() ? code[slot] : '·');
        return `<span class="zen-key-slot ${typed[slot] ? 'is-typed' : ''}">${value}</span>`;
      }).join('');
    } else {
      $('#spellCode').textContent = hintsOn() ? code : '· ·';
    }
  }
  if (progressFill) progressFill.style.width = `${(session.index / session.chars.length) * 100}%`;
  if (timer) timer.textContent = formatDuration(getElapsed());

  const multiBadge = $('#multiBadge');
  if (multiBadge) {
    const hasAlternatives = char.alts?.length && hintsOn();
    multiBadge.hidden = !hasAlternatives;
    if (hasAlternatives) {
      multiBadge.title = `多音字。也接受：${char.altPinyin.join(' / ')}（${char.alts.join(' / ')}）`;
      multiBadge.textContent = '多音';
    }
  }

  if (focusChar && session.index !== lastRenderIndex) {
    lastRenderIndex = session.index;
    focusChar.classList.remove('char-pop');
    void focusChar.offsetWidth;
    focusChar.classList.add('char-pop');
  }

  if ($('#slot0Label')) $('#slot0Label').textContent = initial ? '声母' : '首键';
  if ($('#slot1Label')) $('#slot1Label').textContent = '韵母';

  [
    { index: 0, el: $('#slot0'), keyEl: $('#slot0Key') },
    { index: 1, el: $('#slot1'), keyEl: $('#slot1Key') },
  ].forEach((slot) => {
    if (!slot.el || !slot.keyEl) return;
    const isFilled = position > slot.index;
    const isCurrent = position === slot.index;
    slot.el.classList.toggle('is-filled', isFilled);
    slot.el.classList.toggle('is-current', isCurrent);
    slot.keyEl.textContent = hintsOn() ? code[slot.index] : '?';
  });

  if ($('#slotPreviewText')) $('#slotPreviewText').textContent = formatPinyinDisplay(displayPinyin);
  if ($('#zenInitialLabel')) $('#zenInitialLabel').textContent = initial ? '声母' : '首键';
  if ($('#zenInitialValue')) $('#zenInitialValue').textContent = initial || '∅';
  if ($('#zenFinalValue')) $('#zenFinalValue').textContent = finalDisplay || '∅';
  if ($('#zenInitialKey')) $('#zenInitialKey').textContent = code[0];
  if ($('#zenFinalKey')) $('#zenFinalKey').textContent = code[1];

  const hint = $('#typingHint');
  if (hint) {
    if (!hintsOn()) {
      hint.innerHTML = '键位提示已关闭 · 凭记忆输入两键';
    } else if (position === 0) {
      hint.innerHTML = `按 <kbd class="hint-key">${code[0]}</kbd> ${initial ? '输入声母' : '输入首键'}`;
    } else {
      hint.innerHTML = `再按 <kbd class="hint-key">${code[1]}</kbd> 输入韵母`;
    }
  }

  const keys = $$('#practiceKeyboard .keycap');
  keys.forEach((keyEl) => {
    keyEl.classList.remove('is-target', 'is-secondary', 'is-done');
    if (!keyboardHintsOn()) return;
    const letter = keyEl.dataset.key;
    if (letter === code[position]) {
      keyEl.classList.add('is-target');
    } else if (position === 0 && letter === code[1] && code[1] !== code[0]) {
      keyEl.classList.add('is-secondary');
    } else if (position === 1 && letter === code[0] && code[0] !== code[1]) {
      keyEl.classList.add('is-done');
    }
  });

  const { cpm, accuracy } = liveStats();
  if ($('#liveCpm')) $('#liveCpm').textContent = String(formatLiveCpm(cpm));
  if ($('#liveAccuracy')) $('#liveAccuracy').textContent = `${formatPct(accuracy)}%`;
  if ($('#liveErrors')) $('#liveErrors').textContent = String(session.errors);

  if ($('#rankNumber')) $('#rankNumber').textContent = hasRank ? String(char.rank).padStart(3, '0') : '补';
  if ($('#rankDenom')) $('#rankDenom').textContent = hasRank ? `/ ${FULL_TOTAL_CHARS}` : '/ 古文补充';
  if ($('#rankTrackFill')) $('#rankTrackFill').style.width = hasRank ? `${(char.rank / FULL_TOTAL_CHARS) * 100}%` : '0%';
  if ($('#rankCopy')) {
    $('#rankCopy').innerHTML = hasRank
      ? `前 ${char.rank} 个高频字，累计覆盖约 <b>${char.cum.toFixed(2)}%</b> 的现代汉语文本。`
      : '古文补充字，不在前 9901 字频表内，仅用于自定义文本练习。';
  }

  const queue = session.chars.slice(session.index + 1, session.index + 10);
  const queueEl = $('#queueChars');
  if (queueEl) {
    queueEl.innerHTML = queue.length
      ? queue.map((item) => `<span class="queue-char" title="字频 #${pad3(item.rank)} · ${formatPinyinDisplay(item.pinyin)} · ${item.code}">${item.char}</span>`).join('')
      : `<span class="queue-end">${session.mode === 'custom' ? '本组最后一字' : '本阶最后一字'}</span>`;
  }

  const tipLines = $('#tipLines');
  if (tipLines) {
    if (!hintsOn()) {
      tipLines.innerHTML = '<div class="tip-line"><b>提示已关闭</b><span>凭记忆输入</span></div>';
    } else if (!initial) {
      tipLines.innerHTML = `
        <div class="tip-line"><b>零声母</b><span>${formatPinyinDisplay(displayPinyin)}</span><span class="arrow">·</span><span>首键</span><kbd>${code[0]}</kbd></div>
        <div class="tip-line"><b>韵母键</b><span>${finalDisplay}</span><span class="arrow">→</span><kbd>${code[1]}</kbd></div>
      `;
    } else {
      tipLines.innerHTML = `
        <div class="tip-line"><b>声母</b><span>${initial}</span><span class="arrow">→</span><kbd>${code[0]}</kbd></div>
        <div class="tip-line"><b>韵母</b><span>${finalDisplay}</span><span class="arrow">→</span><kbd>${code[1]}</kbd></div>
      `;
    }
  }

  const multiText = $('#multiText');
  if (multiText) {
    if (char.alts?.length) {
      multiText.hidden = false;
      multiText.innerHTML = `多音字，也接受 <span class="alt-pinyin">${char.altPinyin.map(formatFinal).join(' / ')}</span>。`;
    } else {
      multiText.hidden = true;
      multiText.textContent = '';
    }
  }
}

/* =========================================================
   Custom text practice
   ========================================================= */

function renderTextPracticeView() {
  const pageNumber = session.textPageIndex + 1;
  const pageCount = session.textPageCount;
  const sourceName = escapeHTML(session.textSourceName || '粘贴文本');
  const prevDisabled = session.textPageIndex <= 0;
  const nextDisabled = session.textPageIndex >= pageCount - 1;
  const textHintLevel = textHintLevelNow();
  const textHints = textHintLevel !== 'off';
  const textPageMode = state.customText?.pageMode === 'size' ? 'size' : 'natural';
  const textPageSize = state.customText?.pageSize || TEXT_PAGE_SIZE;
  const textReadingCount = state.customText?.readings?.length || 0;
  const pageModeCopy = textPageMode === 'natural'
    ? '按原文自然段组合分页，不切断完整段落'
    : `每 ${textPageSize} 字分为一页`;

  return `
    ${renderPageHead({
      eyebrow: '自 定 义 文 本 · CUSTOM TEXT',
      title: '文本练习',
      levelTitle: `第 ${pageNumber} / ${pageCount} 页`,
      description: `按原文本顺序练习其中的汉字；标点保留显示但不参与输入，字表外汉字自动跳过。${pageModeCopy}${textReadingCount ? `，已启用 ${textReadingCount} 处古音校正` : ''}。`,
      routeIcon: 'fileText',
      routeStrong: `${pageNumber} / ${pageCount} 页`,
      routeSmall: `${sourceName} · 全文 ${session.textTotalTargets} 字`,
    })}

    ${renderMobileLevels()}

    <div class="practice-layout">
      <section class="practice-card text-practice-card" id="practiceCard" aria-label="自定义文本练习区">
        <div class="card-top">
          <span class="status-pill is-idle" id="statusPill"><i></i><span id="statusText">等待开始</span></span>
          <div class="card-meta">
            <span>第 <b id="cardPosition">1</b> / ${session.chars.length} 字</span>
            <span class="dot">·</span>
            <span>本页 <b>${pageNumber}</b> / ${pageCount}</span>
          </div>
          <div class="card-timer">${icon('clock')}<span id="timer">0:00</span></div>
        </div>
        <div class="progress-track" aria-hidden="true"><i id="progressFill"></i></div>

        <div class="text-stream-panel">
          <div class="text-stream-head">
            <span>本页文本</span>
            <div class="text-stream-tools">
              <span>${sourceName} · 第 ${pageNumber} 页</span>
              <button class="text-change-button" type="button" data-action="text-settings">${icon('fileText')}更换文本</button>
            </div>
          </div>
          <div class="text-stream" id="textStream" aria-live="off"></div>
        </div>

        <div class="text-focus-row">
          <div class="focus-char text-focus-char" id="focusChar" aria-live="polite">的</div>
          <div class="text-focus-side">
            <div class="pinyin-row">
              <span class="pinyin" id="pinyinText">de</span>
              <span class="pinyin-divider" aria-hidden="true"></span>
              <span class="spell-code" id="spellCode">DE</span>
              <span class="multi-badge" id="multiBadge" hidden>多音</span>
            </div>
            <div class="key-slots" aria-label="双拼编码">
              <div class="code-slot is-current" id="slot0">
                <span id="slot0Label">声母</span>
                <b id="slot0Key">D</b>
                <small>INITIAL</small>
              </div>
              <span class="key-slot-join">+</span>
              <div class="code-slot" id="slot1">
                <span id="slot1Label">韵母</span>
                <b id="slot1Key">E</b>
                <small>FINAL</small>
              </div>
              <span class="slot-equals">=</span>
              <div class="slot-preview"><span id="slotPreviewText">de</span><small>拼音</small></div>
            </div>
            <div class="typing-hint" id="typingHint">按 <kbd class="hint-key">D</kbd> 开始</div>
          </div>
        </div>

        <div class="text-pager">
          <button class="text-page-button" type="button" data-action="text-page-prev" ${prevDisabled ? 'disabled' : ''}>上一页</button>
          <span id="textPageLabel">第 ${pageNumber} / ${pageCount} 页</span>
          <button class="text-page-button" type="button" data-action="text-page-next" ${nextDisabled ? 'disabled' : ''}>下一页</button>
          <button class="text-page-mode ${state.customText?.pageSummary ? 'is-on' : ''}" type="button" data-action="toggle-text-pagesummary" title="页末是否显示结算">页末结算：${state.customText?.pageSummary ? '开' : '关'}</button>
        </div>

        <div class="keyboard-panel">
          <div class="keyboard-head">
            <span>小鹤双拼键盘 · 可点击</span>
            <span class="keyboard-legend">
              <span><i class="legend-dot"></i>下一键</span>
              <span><i class="legend-dot is-soft"></i>本字另一键</span>
            </span>
          </div>
          <div class="keyboard" id="practiceKeyboard">${keyboardHTML('practice')}</div>
        </div>

        <div class="card-actions">
          <button class="action-button" type="button" data-action="restart">${icon('refresh')}重新开始</button>
          <button class="action-button" type="button" data-action="skip">${icon('skip')}跳过此字</button>
          <button class="action-button" type="button" data-action="text-settings">${icon('fileText')}更换文本</button>
          ${getNextArticleForCurrentText() ? `<button class="action-button" type="button" data-action="next-article">${icon('chevron')}下一篇</button>` : ''}
          <button class="action-button" type="button" data-action="toggle-text-zen">${icon('spark')}Zen</button>
          <span class="action-spacer"></span>
          <button class="action-button ${state.settings.sound ? 'is-on' : ''}" type="button" data-action="sound">
            ${icon(state.settings.sound ? 'volume' : 'volumeOff')}声音
          </button>
          <button class="action-button ${textHints ? 'is-on' : ''}" type="button" data-action="hints" title="点击切换提示等级">
            ${icon(textHints ? 'eye' : 'eyeOff')}提示 · ${textHintLabel(textHintLevel)}
          </button>
        </div>
      </section>

      <aside class="practice-rail" aria-label="文本练习信息">
        <div class="rail-card">
          <div class="rail-head"><span>实时</span><span>LIVE</span></div>
          <div class="live-speed"><strong id="liveCpm">0</strong><span>字 / 分</span></div>
          <div class="live-split">
            <div><span>准确率</span><b id="liveAccuracy">100%</b></div>
            <div><span>错键</span><b id="liveErrors">0</b></div>
          </div>
        </div>

        <div class="rail-card">
          <div class="rail-head"><span>字频坐标</span><span>RANK</span></div>
          <div class="rank-number"><span id="rankNumber">001</span><small id="rankDenom">/ ${FULL_TOTAL_CHARS}</small></div>
          <div class="rank-track" aria-hidden="true"><i id="rankTrackFill"></i></div>
          <p id="rankCopy">前 1 个高频字，累计覆盖约 4.09% 的现代汉语文本。</p>
        </div>

        <div class="rail-card">
          <div class="rail-head"><span>本字拆解</span><span>KEY</span></div>
          <div class="tip-lines" id="tipLines"></div>
          <p class="tip-note" id="multiText" hidden></p>
        </div>

        <div class="rail-card">
          <div class="rail-head"><span>文本</span><span>TEXT</span></div>
          <div class="level-brief">
            <div><strong>本页</strong><small>第 ${pageNumber} / ${pageCount} 页 · ${session.chars.length} 字</small></div>
            <span>${session.index}/${session.chars.length}</span>
          </div>
          <div class="level-brief">
            <div><strong>全文</strong><small>${sourceName}</small></div>
            <span>${session.textTotalTargets} 字</span>
          </div>
          <div class="level-brief">
            <div><strong>分页</strong><small>${textPageMode === 'natural' ? '自然分段' : `按字数 · 每页 ${textPageSize}`}</small></div>
            <span>${textReadingCount ? `古音 ${textReadingCount}` : ''}</span>
          </div>
          <button class="text-button rail-text-action" type="button" data-action="text-settings">${icon('fileText')}更换文本</button>
        </div>
      </aside>
    </div>
  `;
}

function renderZenTextPractice() {
  const pageNumber = session.textPageIndex + 1;
  const pageCount = session.textPageCount;
  const sourceName = escapeHTML(session.textSourceName || '粘贴文本');
  const textHintLevel = textHintLevelNow();
  const textHints = textHintLevel !== 'off';
  return `
    <div class="zen-shell">
      <header class="zen-top">
        <div class="zen-brand">
          <span class="brand-mark">鹤</span>
          <span><b>ZEN</b> 文本练习</span>
        </div>
        <div class="zen-top-actions">
          <span class="zen-source">${sourceName} · 第 ${pageNumber} / ${pageCount} 页</span>
          ${getNextArticleForCurrentText() ? `<button class="zen-button" type="button" data-action="next-article">下一篇 ${icon('arrow')}</button>` : ''}
          <button class="zen-button" type="button" data-action="sound">${icon(state.settings.sound ? 'volume' : 'volumeOff')}${state.settings.sound ? '声音开' : '声音关'}</button>
          <button class="zen-button" type="button" data-action="hints">${icon(textHints ? 'eye' : 'eyeOff')}提示 · ${textHintLabel(textHintLevel)}</button>
          <button class="zen-button" type="button" data-action="toggle-text-zen">退出 Zen</button>
        </div>
      </header>
      <main class="zen-main">
        <div class="zen-status"><span id="statusText">等待开始</span><span>第 ${pageNumber} / ${pageCount} 页</span></div>
        <div class="text-stream zen-text-stream" id="textStream"></div>
        <div class="zen-focus">
          <div class="focus-char zen-focus-char" id="focusChar">的</div>
          <div class="zen-code">
            <div><span id="pinyinText">de</span><span id="spellCode">DE</span></div>
            <div class="zen-hint" id="typingHint">按 <kbd class="hint-key">D</kbd> 开始</div>
            ${textHintLevel === 'keys' ? `<div class="zen-key-breakdown" id="zenKeyBreakdown">
              <div class="zen-key-piece"><span id="zenInitialLabel">声母</span><b id="zenInitialValue">d</b><i>→</i><kbd id="zenInitialKey">D</kbd></div>
              <div class="zen-key-piece"><span>韵母</span><b id="zenFinalValue">e</b><i>→</i><kbd id="zenFinalKey">E</kbd></div>
            </div>` : ''}
          </div>
        </div>
        ${textHintLevel === 'keyboard' ? `<div class="zen-keyboard-panel">
          <div class="zen-keyboard-head"><span>小鹤双拼键盘 · 下一键高亮</span><span>可点击</span></div>
          <div class="keyboard zen-keyboard" id="practiceKeyboard">${keyboardHTML('zen')}</div>
        </div>` : ''}
        <div class="zen-progress-track"><i id="progressFill"></i></div>
        <div class="zen-stats">
          <span id="timer">0:00</span>
          <span><b id="liveCpm">0</b> 字/分</span>
          <span>准确率 <b id="liveAccuracy">100%</b></span>
          <span>错键 <b id="liveErrors">0</b></span>
        </div>
      </main>
      <footer class="zen-footer">Esc 退出 Zen · 建议使用物理键盘 · ${textHintLabel(textHintLevel)}</footer>
    </div>
  `;
}

/* =========================================================
   Finish view
   ========================================================= */

function renderFinishView() {
  const isText = session.mode === 'text';
  const isCustom = session.mode === 'custom';
  const customInfo = isCustom ? customGroupInfo(session) : null;
  const level = isText || isCustom ? null : getLevel(session.levelId);
  const nextLevel = !isText && !isCustom && level.id < MAX_LEVEL ? getLevel(level.id + 1) : null;
  const nextAvailable = nextLevel && nextLevel.id <= state.unlockedLevel;
  const nextLevelChars = nextAvailable ? getLevelChars(nextLevel.id).slice(0, 9) : [];
  const levelStat = !isText && !isCustom ? getLevelStat(session.levelId) : null;
  const isFinal = !isText && !isCustom && session.levelId === MAX_LEVEL;

  let title;
  let subtitle;
  let headTitle;
  let headLevelTitle;
  let headDescription;
  let routeStrong;
  let routeSmall;
  let finishTopline;
  let previewLabel = '';
  let previewChars = [];
  let actions = '';

  if (isText) {
    const pageNumber = session.textPageIndex + 1;
    const pageCount = session.textPageCount;
    const sourceName = escapeHTML(session.textSourceName || '粘贴文本');
    const complete = Boolean(session.textComplete);
    const nextPageIndex = session.nextTextPage ?? pageNumber;
    const textData = state.customText?.text ? buildTextData(state.customText.text, state.customText.pageSize, state.customText.pageMode, state.customText.readings) : null;
    const nextPage = !complete && textData?.pages[nextPageIndex] ? textData.pages[nextPageIndex] : null;

    headTitle = '文本练习';
    headLevelTitle = `第 ${pageNumber} / ${pageCount} 页`;
    const finishPageMode = state.customText?.pageMode === 'size' ? 'size' : 'natural';
    const finishPageSize = state.customText?.pageSize || TEXT_PAGE_SIZE;
    const finishReadings = state.customText?.readings?.length || 0;
    headDescription = `本页 ${session.chars.length} 个汉字已完成。${finishPageMode === 'natural' ? '按自然段组合分页' : `按每 ${finishPageSize} 字一页拆分`}，标点不参与输入${finishReadings ? `；含 ${finishReadings} 处古音校正` : ''}。`;
    routeStrong = `${pageNumber} / ${pageCount} 页`;
    routeSmall = `${sourceName} · ${session.textTotalTargets} 字`;
    finishTopline = `TEXT · PAGE ${pageNumber}/${pageCount} · CLEARED`;
    title = complete
      ? '<em>全文</em>完成。'
      : `第 ${pad2(pageNumber)} 页，<em>完成</em>。`;
    subtitle = complete
      ? `「${sourceName}」共 ${session.textTotalTargets} 个可练习汉字，已全部练完。可以重新开始，或换一段文本。`
      : `下一页是第 ${pageNumber + 1} / ${pageCount} 页，已准备好。也可以先重练本页，或换一段文本。`;

    if (!complete && nextPage) {
      previewLabel = '下一页预览';
      previewChars = nextPage.targets.slice(0, 9).map((item) => item);
    }
    const nextArticleButton = getNextArticleForCurrentText()
      ? `<button class="button ghost" type="button" data-action="next-article">下一篇 ${icon('arrow')}</button>`
      : '';
    actions = complete
      ? `<button class="button primary" type="button" data-action="text-restart">重新练习 ${icon('refresh')}</button>
         ${nextArticleButton}
         <button class="button ghost" type="button" data-action="text-settings">换一段文本</button>
         <button class="text-button" type="button" data-action="view-stats">${icon('stats')}查看学习数据</button>`
      : `<button class="button primary" type="button" data-action="text-next">下一页 ${icon('arrow')}</button>
         <button class="button ghost" type="button" data-action="text-replay">再练本页</button>
         <button class="text-button" type="button" data-action="text-settings">${icon('fileText')}换一段文本</button>
         <button class="text-button" type="button" data-action="view-stats">${icon('stats')}查看学习数据</button>`;
  } else if (isCustom) {
    const { range, span, groupNumber, groupCount } = customInfo;
    const startChar = ALL_CHARACTERS[range.start - 1];
    const endChar = ALL_CHARACTERS[range.end - 1];
    const completedRange = Boolean(session.rangeCompleted);
    const nextOffset = session.nextCustomOffset ?? state.customOffset;
    const nextStart = range.start + nextOffset;
    const nextEnd = Math.min(range.end, nextStart + SESSION_SIZE - 1);
    const remaining = Math.max(0, span - nextOffset);

    headTitle = '自定义范围';
    headLevelTitle = `${pad3(range.start)}–${pad3(range.end)}`;
    headDescription = `本组 ${session.chars.length} 字已完成。所选区间按字频顺序分组，一组结束后继续下一组。`;
    routeStrong = `${groupNumber} / ${groupCount} 组`;
    routeSmall = `${pad3(range.start)}–${pad3(range.end)} · 共 ${span} 字`;
    finishTopline = `CUSTOM ${pad3(range.start)}–${pad3(range.end)} · CLEARED`;
    title = completedRange
      ? `<em>${span}</em> 字，范围完成。`
      : `第 ${pad2(groupNumber)} 组，<em>完成</em>。`;
    subtitle = completedRange
      ? `从「${startChar.char}」到「${endChar.char}」，${span} 个字的自定义范围已经练完。可以再来一轮，或重新选择区间。`
      : `下一组 ${pad3(nextStart)}–${pad3(nextEnd)} 已准备好，还剩 ${remaining} 字。也可以先重练本组，把节奏压实。`;

    if (!completedRange) {
      previewLabel = '下一组预览';
      previewChars = ALL_CHARACTERS.slice(nextStart - 1, nextStart - 1 + 9);
      actions = `
        <button class="button primary" type="button" data-action="next-custom">继续下一组 ${icon('arrow')}</button>
        <button class="button ghost" type="button" data-action="replay">再练本组</button>
        <button class="text-button" type="button" data-action="range">${icon('sliders')}调整范围</button>
        <button class="text-button" type="button" data-action="text-settings">${icon('fileText')}文本练习</button>
        <button class="text-button" type="button" data-action="view-stats">${icon('stats')}查看学习数据</button>
      `;
    } else {
      actions = `
        <button class="button primary" type="button" data-action="restart-custom">再练一轮 ${icon('refresh')}</button>
        <button class="button ghost" type="button" data-action="range">调整范围</button>
        <button class="text-button" type="button" data-action="text-settings">${icon('fileText')}文本练习</button>
        <button class="text-button" type="button" data-action="view-stats">${icon('stats')}查看学习数据</button>
      `;
    }
  } else {
    headTitle = `第 ${pad2(level.id)} 阶`;
    headLevelTitle = level.title;
    headDescription = '完成 50 个字，就完成一阶。速度和准确率会保存到学习数据。';
    routeStrong = `${completedLevelCount()} / ${MAX_LEVEL} 阶`;
    routeSmall = '路线共 500 字';
    finishTopline = `STAGE ${pad2(session.levelId)} · CLEARED`;
    title = isFinal
      ? '<em>五百</em>字，通关。'
      : `第 ${pad2(session.levelId)} 阶，<em>完成</em>。`;
    subtitle = isFinal
      ? `从「的」到「列」，你已经走完最高频的 500 个汉字。此后每一次重练，都是把速度磨进肌肉记忆。`
      : session.nextLevelId
        ? `第 ${pad2(nextLevel.id)} 阶「${nextLevel.title}」已解锁，接下来是字频 ${levelRange(nextLevel)}。`
        : `这一阶已练习 ${levelStat.attempts} 次，最好成绩 ${formatCpm(levelStat.bestCpm)} 字/分。继续打磨准确率。`;
    if (nextAvailable) {
      previewLabel = '下一阶预览';
      previewChars = nextLevelChars;
    }
    actions = nextAvailable
      ? `<button class="button primary" type="button" data-action="next-level" data-level="${nextLevel.id}">进入第 ${pad2(nextLevel.id)} 阶 ${icon('arrow')}</button>
         <button class="button ghost" type="button" data-action="replay">再练一组</button>
         <button class="text-button" type="button" data-action="text-settings">${icon('fileText')}文本练习</button>
         <button class="text-button" type="button" data-action="view-stats">${icon('stats')}查看学习数据</button>`
      : `<button class="button primary" type="button" data-action="replay">再练一遍 ${icon('refresh')}</button>
         ${isFinal ? '<button class="button ghost" type="button" data-level="1">回到第 1 阶</button>' : ''}
         <button class="text-button" type="button" data-action="text-settings">${icon('fileText')}文本练习</button>
         <button class="text-button" type="button" data-action="view-stats">${icon('stats')}查看学习数据</button>`;
  }

  return `
    ${renderPageHead({
      eyebrow: '阶 段 结 算 · SESSION COMPLETE',
      title: headTitle,
      levelTitle: headLevelTitle,
      description: headDescription,
      routeIcon: 'check',
      routeStrong,
      routeSmall,
    })}

    ${renderMobileLevels()}

    <section class="finish-panel" aria-labelledby="finishTitle">
      <div class="finish-topline">
        <span>${finishTopline}</span>
        <span>${session.isBestCpm ? 'NEW BEST' : 'SAVED'}</span>
      </div>
      <h2 class="finish-title" id="finishTitle">${title}</h2>
      <p class="finish-sub">${subtitle}</p>

      <div class="finish-stats">
        <div class="finish-stat ${session.isBestCpm ? 'is-best' : ''}">
          <span>速度</span><strong>${formatCpm(session.cpm)}<small>字/分</small></strong>
        </div>
        <div class="finish-stat ${session.isBestAccuracy ? 'is-best' : ''}">
          <span>准确率</span><strong>${formatPct(session.accuracy)}<small>%</small></strong>
        </div>
        <div class="finish-stat">
          <span>用时</span><strong>${formatDuration(session.durationMs)}</strong>
        </div>
        <div class="finish-stat">
          <span>错键</span><strong>${session.errors}</strong>
        </div>
      </div>

      ${previewChars.length ? `
        <div class="finish-next">
          <span class="next-preview-label">${previewLabel}</span>
          <div class="next-preview">
            ${previewChars.map((item) => `<span class="next-preview-char">${item.char}</span>`).join('')}
          </div>
        </div>
      ` : ''}

      <div class="finish-actions">
        ${actions}
      </div>
      <span class="finish-seal" aria-hidden="true">鹤</span>
    </section>
  `;
}

/* =========================================================
   Keymap view
   ========================================================= */

function exampleFor(letter, position) {
  return CHARACTERS.find((item) => item.code[position] === letter) || null;
}

function exampleForFinal(letter) {
  const finals = (KEY_MAP[letter]?.finals || []).map((final) => final.replace(/ü/g, 'v'));
  return CHARACTERS.find((item) => {
    if (item.code[1] !== letter) return false;
    return finals.includes(splitPinyin(item.pinyin).final);
  }) || null;
}

function exampleMarkup(example, label) {
  if (!example) {
    return `<div class="empty-example">暂无可展示的高频例字</div>`;
  }
  return `
    <div class="example-line">
      <span class="example-char">${example.char}</span>
      <span class="example-copy">
        <b>${formatPinyinDisplay(example.pinyin)} · ${label}</b>
        <small>字频 #${pad3(example.rank)}</small>
      </span>
      <span class="example-code">${example.code}</span>
    </div>
  `;
}

function renderKeyDetail(letter) {
  const info = KEY_MAP[letter] || KEY_MAP.Q;
  const special = ['zh', 'ch', 'sh'].includes(info.initial);
  const initialExample = info.initial ? exampleFor(letter, 0) : null;
  const finalExample = exampleForFinal(letter);
  const finals = info.finals.map(formatFinal);
  return `
    <div class="key-detail-top">
      <div class="key-token">${letter}</div>
      <div class="key-detail-copy">
        <span>${info.finals.length > 1 ? 'DUAL FINALS' : 'FINAL KEY'}</span>
        <h2>${finals.join(' / ')} <small>韵母键</small></h2>
      </div>
    </div>

    <div class="key-detail-section">
      <div class="key-detail-label"><span>声母</span><span>INITIAL</span></div>
      ${info.initial
        ? `<p class="key-detail-initial-rule">${info.initial}${special ? ' · 特殊声母' : ' · 同名字母键'}</p>${exampleMarkup(initialExample, '声母 ' + info.initial)}`
        : '<p class="empty-example">此键不承担声母，只作为韵母键。</p>'}
    </div>

    <div class="key-detail-section">
      <div class="key-detail-label"><span>韵母</span><span>FINAL</span></div>
      ${exampleMarkup(finalExample, '韵母 ' + (finalExample ? formatFinal(splitPinyin(finalExample.pinyin).final) : finals[0]))}
      <div class="final-cloud">
        ${finals.map((final) => `<span class="final-chip">${final}<b>${letter}</b></span>`).join('')}
      </div>
    </div>

    <div class="key-detail-section">
      <div class="key-detail-label"><span>说明</span><span>RULE</span></div>
      <p class="key-detail-rule">
        ${special
          ? `小鹤方案把 zh、ch、sh 分别放在 V、I、U 上，所以这个键既是声母 ${info.initial}，也是韵母 ${finals.join(' / ')}。`
          : info.initial
            ? `声母 ${info.initial} 与韵母 ${finals.join(' / ')} 共用 ${letter} 键，双拼时按声母与韵母各一次。`
            : `此键只承担韵母 ${finals.join(' / ')}。当前面没有声母时，按零声母规则用首字母补齐第一键，第二键仍落在这里。`}
      </p>
    </div>
  `;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function normalizePinyinQuery(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[ǖǘǚǜ]/g, 'v')
    .replace(/ü/g, 'v')
    .replace(/ü/g, 'v')
    .replace(/[0-5]/g, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/u:/g, 'v')
    .replace(/[^a-zv]/g, '');
}

function analyzePinyin(value) {
  const pinyin = normalizePinyinQuery(value);
  if (!pinyin) return null;
  if (ZERO_CODE_BY_PINYIN[pinyin]) {
    return {
      pinyin,
      initial: null,
      final: pinyin,
      code: ZERO_CODE_BY_PINYIN[pinyin],
      zero: true,
    };
  }
  let initial = '';
  if (pinyin.startsWith('zh') || pinyin.startsWith('ch') || pinyin.startsWith('sh')) {
    initial = pinyin.slice(0, 2);
  } else if (/^[bpmfdtnlgkhjqxrzcsyw]/.test(pinyin)) {
    initial = pinyin.slice(0, 1);
  }
  if (!initial) return null;
  const final = pinyin.slice(initial.length);
  const initialKey = INITIAL_KEY_BY_PINYIN[initial];
  const finalKey = FINAL_KEY_BY_PINYIN[final];
  if (!initialKey || !finalKey) return null;
  return {
    pinyin,
    initial,
    final,
    code: `${initialKey}${finalKey}`,
    zero: false,
  };
}

function lookupEmptyHTML() {
  return `
    <div class="lookup-empty">
      <span class="lookup-empty-icon">${icon('search')}</span>
      <div>
        <b>输入一个汉字或拼音音节</b>
        <small>可以查前 500 字，也可以查 9901 字的完整字表；输入 shuang、xue、nü 也能直接拆。</small>
      </div>
    </div>
  `;
}

function lookupBreakdown(analysis, code) {
  const firstKey = code[0];
  const secondKey = code[1];
  const firstLabel = analysis.zero ? '零声母' : '声母';
  const firstValue = analysis.zero ? '∅' : analysis.initial;
  return `
    <div class="lookup-formula">
      <div class="lookup-piece">
        <span>${firstLabel}</span>
        <b>${firstValue || '∅'}</b>
        <kbd class="lookup-key">${firstKey}</kbd>
      </div>
      <span class="lookup-op">+</span>
      <div class="lookup-piece">
        <span>韵母</span>
        <b>${formatFinal(analysis.final)}</b>
        <kbd class="lookup-key">${secondKey}</kbd>
      </div>
      <span class="lookup-op">=</span>
      <div class="lookup-code">${code}</div>
    </div>
  `;
}

function lookupExamples(code, excludeChar = '') {
  const examples = ALL_CHARACTERS
    .filter((item) => item.code === code && item.char !== excludeChar)
    .slice(0, 8);
  if (!examples.length) return '';
  return `
    <div class="lookup-examples">
      <span>同码字</span>
      <div class="lookup-example-list">
        ${examples.map((item) => `
          <button class="lookup-example" type="button" data-lookup-char="${item.char}" title="${formatPinyinDisplay(item.pinyin)} · ${item.code}">
            ${item.char}
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

function renderCharLookup(meta) {
  const analysis = analyzePinyin(meta.pinyin);
  const altCodes = (meta.alts || []).map((code) => `<span class="lookup-alt-code">${code}</span>`).join(' / ');
  return `
    <div class="lookup-result-grid">
      <div class="lookup-glyph">${meta.char}</div>
      <div class="lookup-detail">
        <div class="lookup-kicker">${Number.isFinite(meta.rank) ? `字频 #${pad3(meta.rank)} · ${meta.rank <= CHARACTERS.length ? '核心 500 字' : '扩展字表'} · 累计覆盖 ${Number(meta.cum).toFixed(2)}%` : '古文补充字 · 不在前 9901 字频表内'}</div>
        <div class="lookup-pinyin">${formatPinyinDisplay(meta.pinyin)}</div>
        ${lookupBreakdown(analysis, meta.code)}
        ${meta.alts?.length ? `<div class="lookup-alts">多音字也接受 ${altCodes} <span>（${meta.altPinyin.join(' / ')}）</span></div>` : ''}
      </div>
    </div>
    ${lookupExamples(meta.code, meta.char)}
  `;
}

function renderPinyinLookup(analysis) {
  const examples = lookupExamples(analysis.code);
  return `
    <div class="lookup-result-grid">
      <div class="lookup-glyph is-pinyin">拼</div>
      <div class="lookup-detail">
        <div class="lookup-kicker">拼音拆解 · 两键一字</div>
        <div class="lookup-pinyin">${formatPinyinDisplay(analysis.pinyin)}</div>
        ${lookupBreakdown(analysis, analysis.code)}
        <div class="lookup-note">输入这个拼音的任意汉字，首键与第二键都落在同样的两个字母上。</div>
      </div>
    </div>
    ${examples}
  `;
}

function updateLookup(value) {
  const input = $('#mapSearch');
  if (input && input.value !== value) input.value = value;
  const result = $('#mapLookupResult');
  if (!result) return;
  $$('.keymap-key').forEach((key) => key.classList.remove('is-lookup'));

  const raw = String(value ?? '').trim();
  if (!raw) {
    result.innerHTML = lookupEmptyHTML();
    return;
  }

  const cjk = raw.match(/[\u3400-\u9fff\uf900-\ufaff]/);
  if (cjk) {
    const char = cjk[0];
    const meta = CHAR_BY_CHAR.get(char);
    if (!meta) {
      result.innerHTML = `
        <div class="lookup-notfound">
          字频表前 ${FULL_TOTAL_CHARS} 字中没有「${escapeHTML(char)}」。
          <small>仍可以输入它的拼音来拆解，例如 shuang。</small>
        </div>
      `;
      return;
    }
    const analysis = analyzePinyin(meta.pinyin);
    if (!analysis) {
      result.innerHTML = `<div class="lookup-notfound">这个字的拼音暂时无法拆解。</div>`;
      return;
    }
    result.innerHTML = renderCharLookup(meta);
    highlightLookupKeys(meta.code);
    return;
  }

  const analysis = analyzePinyin(raw);
  if (!analysis) {
    result.innerHTML = `
      <div class="lookup-notfound">
        无法拆解「${escapeHTML(raw)}」。
        <small>请输入一个汉字，或一个完整拼音音节，如 shuang、xue、nü。</small>
      </div>
    `;
    return;
  }
  result.innerHTML = renderPinyinLookup(analysis);
  highlightLookupKeys(analysis.code);
}

function highlightLookupKeys(code) {
  [...new Set(String(code).split(''))].forEach((letter) => {
    const key = $(`.keymap-key[data-key="${letter}"]`);
    if (key) key.classList.add('is-lookup');
  });
}

function renderKeymapView() {
  const finalEntries = KEY_ROWS.flat().flatMap((letter) =>
    KEY_MAP[letter].finals.map((final) => ({ final, letter }))
  );

  return `
    ${renderPageHead({
      eyebrow: '键 位 参 考 · LAYOUT',
      title: '小鹤双拼',
      levelTitle: '键位图',
      description: '声母落在同名字母上，zh / ch / sh 分别移入 V / I / U；所有复韵母被压缩到 26 个字母键中。两键一字。',
      routeIcon: 'keymap',
      routeStrong: '26 键',
      routeSmall: `${finalEntries.length} 个韵母映射 · 可查 ${FULL_TOTAL_CHARS} 字`,
    })}

    <section class="lookup-card" aria-labelledby="lookupTitle">
      <div class="lookup-card-head">
        <div>
          <span class="eyebrow">查 字 拆 解 · LOOKUP</span>
          <h2 id="lookupTitle">搜索汉字或拼音</h2>
        </div>
        <span class="lookup-count">完整字表 · ${FULL_TOTAL_CHARS} 字</span>
      </div>
      <div class="lookup-search-row">
        <span class="lookup-search-icon">${icon('search')}</span>
        <input
          id="mapSearch"
          type="search"
          placeholder="输入汉字或拼音，如 双 / shuang / nü"
          autocomplete="off"
          spellcheck="false"
          aria-label="搜索汉字或拼音并拆解双拼编码"
        />
        <button class="button primary lookup-submit" type="button" data-action="lookup">拆解</button>
      </div>
      <div class="lookup-samples">
        <span>试试</span>
        <button type="button" data-lookup-char="双">双</button>
        <button type="button" data-lookup-char="学">学</button>
        <button type="button" data-lookup-char="女">女</button>
        <button type="button" data-lookup-pinyin="shuang">shuang</button>
        <button type="button" data-lookup-pinyin="xue">xue</button>
      </div>
      <div id="mapLookupResult" class="lookup-result" aria-live="polite">
        ${lookupEmptyHTML()}
      </div>
    </section>

    <div class="keymap-layout">
      <section class="keymap-card" aria-label="小鹤双拼键盘">
        <div class="keyboard">${keyboardHTML('keymap')}</div>
        <div class="keymap-note">
          <span><i class="legend-dot"></i>点击任意键查看例字与拆解</span>
          <span>上排小字：特殊声母 · 下排：韵母</span>
        </div>
      </section>
      <aside class="key-detail" id="keyDetail" aria-live="polite">${renderKeyDetail(keymapSelected)}</aside>
    </div>

    <div class="guide-grid">
      <section class="guide-card">
        <span class="guide-index">01</span>
        <h3>声母各就各位</h3>
        <p>b p m f 等普通声母直接使用同名字母键。只有 zh、ch、sh 被收进三个特殊键，避免三键输入。</p>
        <div class="special-initials">
          <span class="special-initial"><b>V</b>zh</span>
          <span class="special-initial"><b>I</b>ch</span>
          <span class="special-initial"><b>U</b>sh</span>
        </div>
      </section>
      <section class="guide-card">
        <span class="guide-index">02</span>
        <h3>韵母一键收束</h3>
        <p>复韵母整体映射到单键，例如 iang / uang 同在 L，ong / iong 同在 S。记住键位，而不是记住拼写。</p>
        <div class="special-initials">
          <span class="special-initial"><b>L</b>iang · uang</span>
          <span class="special-initial"><b>S</b>ong · iong</span>
        </div>
      </section>
      <section class="guide-card">
        <span class="guide-index">03</span>
        <h3>零声母补两键</h3>
        <p>没有声母的音节，用首字母作第一键，再按韵母键。单韵母重复一次，两字母音节保持原拼写。</p>
        <div class="zero-list">
          ${ZERO_INITIALS.map((item) => `<span class="zero-item"><b>${item.pinyin}</b> ${item.code}</span>`).join('')}
        </div>
      </section>
    </div>

    <section class="stats-card stats-card-full" aria-labelledby="finalsTitle">
      <div class="stats-card-head">
        <div>
          <h2 id="finalsTitle">韵母总表</h2>
          <p>字母键 → 韵母。ü 在键盘上写作 v，实际输入仍按对应字母键。</p>
        </div>
        <span class="mono-label">${finalEntries.length} FINALS</span>
      </div>
      <div class="finals-table is-wide">
        ${finalEntries.map((entry) => `<div class="final-cell"><b>${formatFinal(entry.final)}</b><span>${entry.letter}</span></div>`).join('')}
      </div>
    </section>
  `;
}

/* =========================================================
   Stats view
   ========================================================= */

function renderChart() {
  const records = state.sessions.slice(0, 14).reverse();
  if (records.length < 2) {
    return `<div class="chart-empty">完成两组练习后，这里会出现速度曲线。<br />每一次完整练完 50 字，都会记下一组数据。</div>`;
  }

  const width = 640;
  const height = 190;
  const pad = { top: 14, right: 12, bottom: 26, left: 31 };
  const maxCpm = Math.max(20, ...records.map((record) => Number(record.cpm) || 0));
  const yMax = Math.ceil(maxCpm / 10) * 10;
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const points = records.map((record, index) => {
    const x = pad.left + (records.length === 1 ? innerW / 2 : (index / (records.length - 1)) * innerW);
    const y = pad.top + innerH - ((Number(record.cpm) || 0) / yMax) * innerH;
    return { x, y, record };
  });
  const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const area = `${line} L${points[points.length - 1].x.toFixed(1)},${pad.top + innerH} L${points[0].x.toFixed(1)},${pad.top + innerH} Z`;
  const yTicks = [0, 0.5, 1].map((ratio) => ({
    y: pad.top + innerH - ratio * innerH,
    value: Math.round(yMax * ratio),
  }));

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="最近练习速度曲线">
        <defs>
          <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.18" />
            <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
          </linearGradient>
        </defs>
        ${yTicks.map((tick) => `
          <line class="chart-grid" x1="${pad.left}" y1="${tick.y}" x2="${width - pad.right}" y2="${tick.y}" />
          <text class="chart-label" x="${pad.left - 7}" y="${tick.y + 3}" text-anchor="end">${tick.value}</text>
        `).join('')}
        <path class="chart-area" d="${area}" />
        <path class="chart-line" d="${line}" />
        ${points.map((point) => `
          <circle class="chart-dot" cx="${point.x}" cy="${point.y}" r="3">
            <title>${formatDate(point.record.ts)} · ${formatCpm(point.record.cpm)} 字/分 · ${formatPct(point.record.accuracy)}%</title>
          </circle>
        `).join('')}
        <text class="chart-label" x="${pad.left}" y="${height - 6}" text-anchor="start">${formatShortDate(records[0].ts)}</text>
        <text class="chart-label" x="${width - pad.right}" y="${height - 6}" text-anchor="end">${formatShortDate(records[records.length - 1].ts)}</text>
      </svg>
    </div>
  `;
}

function renderWeakChars() {
  const rows = allCharStats()
    .filter((row) => row.errors > 0)
    .sort((a, b) => {
      if (b.errors !== a.errors) return b.errors - a.errors;
      const rateA = a.errors / Math.max(a.seen * 2, 1);
      const rateB = b.errors / Math.max(b.seen * 2, 1);
      if (rateB !== rateA) return rateB - rateA;
      return (a.meta?.rank || 9999) - (b.meta?.rank || 9999);
    })
    .slice(0, 8);

  if (!rows.length) {
    return `<div class="empty-mini">还没有明显薄弱的字。<br />完成练习后，错得最多的字会出现在这里。</div>`;
  }

  return `<div class="weak-list">${rows.map((row) => `
    <div class="weak-row">
      <span class="weak-char">${row.char}</span>
      <span class="weak-copy">
        <b>${row.char} · ${formatPinyinDisplay(row.meta?.pinyin || '')}</b>
        <small>${row.errors} 次错键 / 出现 ${row.seen} 次</small>
      </span>
      <span class="weak-count">${row.errors}</span>
    </div>
  `).join('')}</div>`;
}

function renderKeyErrors() {
  const entries = Object.entries(state.keyErrors)
    .map(([key, count]) => [key, Number(count) || 0])
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  if (!entries.length) {
    return `<div class="empty-mini">还没有错键记录。<br />练习中按错的键会在这里汇总。</div>`;
  }
  const max = Math.max(...entries.map(([, count]) => count), 1);
  return `<div class="key-error-list">${entries.map(([key, count]) => `
    <div class="key-error-row">
      <kbd>${key}</kbd>
      <div class="key-error-track"><i style="width:${(count / max) * 100}%"></i></div>
      <b>${count}</b>
    </div>
  `).join('')}</div>`;
}

function renderLevelProgress() {
  return `<div class="level-progress">${LEVELS.map((level) => {
    const stat = state.levels[String(level.id)];
    const done = Boolean(stat?.completed);
    const locked = level.id > state.unlockedLevel;
    let percent = done ? 100 : 0;
    let label = locked ? '未解锁' : done ? '完成' : '0%';
    if (!done && !locked && session?.levelId === level.id && !session.finished) {
      percent = (session.index / SESSION_SIZE) * 100;
      label = `${Math.round(percent)}%`;
    } else if (!done && !locked) {
      label = '待练';
    }
    return `
      <div class="level-progress-row ${done ? 'is-done' : ''}">
        <span class="level-progress-name"><b>${pad2(level.id)}</b>${level.title}</span>
        <span class="level-progress-track"><i style="width:${percent}%"></i></span>
        <span class="level-progress-value">${label}</span>
      </div>
    `;
  }).join('')}</div>`;
}

function renderSessionTable() {
  const records = state.sessions.slice(0, 8);
  if (!records.length) {
    return `<div class="empty-mini">还没有练习记录。<br />完成第一阶后，成绩会出现在这里。</div>`;
  }
  return `
    <table class="sessions-table">
      <thead>
        <tr><th>时间</th><th>内容</th><th>速度</th><th>准确率</th><th>错键</th></tr>
      </thead>
      <tbody>
        ${records.map((record) => {
          const isCustomRecord = record.mode === 'custom';
          const isTextRecord = record.mode === 'text';
          const level = isCustomRecord || isTextRecord ? null : getLevel(record.levelId);
          const textBookLabel = record.bookTitle && record.articleTitle
            ? `《${escapeHTML(record.bookTitle)}》· ${escapeHTML(record.articleTitle)}`
            : escapeHTML(record.textSourceName || '自定义文本');
          const scopeLabel = isTextRecord
            ? textBookLabel
            : isCustomRecord
              ? `自定 ${pad3(record.rangeStart)}–${pad3(record.rangeEnd)}`
              : `${pad2(record.levelId)} ${level.title}`;
          const scopeTitle = isTextRecord
            ? `${record.bookTitle && record.articleTitle ? `《${record.bookTitle}》· ${record.articleTitle}` : (record.textSourceName || '自定义文本')} · 第 ${(record.textPageIndex ?? 0) + 1}/${record.textPageCount || 1} 页`
            : scopeLabel;
          return `
            <tr>
              <td><span class="session-level"><i></i>${formatDate(record.ts)}</span></td>
              <td><span class="session-scope" title="${escapeHTML(scopeTitle)}">${scopeLabel}</span></td>
              <td>${formatCpm(record.cpm)}</td>
              <td>${formatPct(record.accuracy)}%</td>
              <td>${record.errors}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

function renderHeatmap() {
  const weeks = 52;
  const totals = new Map();
  for (const record of state.sessions) {
    if (!record?.ts) continue;
    const key = dateKey(new Date(record.ts));
    totals.set(key, (totals.get(key) || 0) + (Number(record.chars) || 0));
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const mondayOffset = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(today.getDate() - mondayOffset - (weeks - 1) * 7);

  const days = [];
  let activeDays = 0;
  let totalChars = 0;
  let maxDay = 0;
  for (let index = 0; index < weeks * 7; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = dateKey(date);
    const chars = totals.get(key) || 0;
    if (chars > 0) activeDays += 1;
    totalChars += chars;
    maxDay = Math.max(maxDay, chars);
    days.push({ date, chars, isFuture: date > today });
  }
  const cells = days.map(({ date, chars, isFuture }) => {
    const level = isFuture || !chars ? 0 : Math.min(4, 1 + Math.floor((chars / Math.max(maxDay, 1)) * 3.99));
    const label = `${date.getMonth() + 1}月${date.getDate()}日 · ${chars} 字`;
    return `<span class="heat-cell level-${level} ${isFuture ? 'is-future' : ''}" title="${label}" aria-label="${label}"></span>`;
  });

  const end = new Date(start);
  end.setDate(start.getDate() + weeks * 7 - 1);
  const range = `${start.getFullYear()}.${String(start.getMonth() + 1).padStart(2, '0')} — ${end.getFullYear()}.${String(end.getMonth() + 1).padStart(2, '0')}`;

  return `
    <section class="stats-card stats-card-full heatmap-card" aria-labelledby="heatmapTitle">
      <div class="stats-card-head">
        <div>
          <h2 id="heatmapTitle">练习热力图</h2>
          <p>最近 ${weeks} 周 · 每格代表一天的可练习汉字数</p>
        </div>
        <span class="mono-label">${range}</span>
      </div>
      <div class="heatmap-body">
        <div class="heatmap-day-labels" aria-hidden="true">
          <span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span>
        </div>
        <div class="heatmap-grid" role="img" aria-label="最近 ${weeks} 周的每日练习字数热力图">
          ${cells.join('')}
        </div>
      </div>
      <div class="heatmap-footer">
        <span class="heatmap-summary">${activeDays ? `活跃 <b>${activeDays}</b> 天 · 共 <b>${totalChars}</b> 字` : '还没有练习记录，完成一组后这里会亮起来。'}</span>
        <span class="heatmap-scale">少 <i class="heat-cell level-0"></i><i class="heat-cell level-1"></i><i class="heat-cell level-2"></i><i class="heat-cell level-3"></i><i class="heat-cell level-4"></i> 多</span>
      </div>
    </section>
  `;
}

function renderStatsView() {
  const totalChars = state.sessions.reduce((total, record) => total + (Number(record.chars) || 0), 0);
  const best = bestCpm();
  const average = averageAccuracy();
  const streak = practiceStreak();
  const sessions = state.sessions.length;

  return `
    ${renderPageHead({
      eyebrow: '练 习 档 案 · PROGRESS',
      title: '学习数据',
      levelTitle: '',
      description: '速度、准确率和薄弱字都只保存在当前浏览器。建议先把准确率稳定在 95% 以上，再追求更快的字/分。',
      routeIcon: 'stats',
      routeStrong: `${completedLevelCount()} / ${MAX_LEVEL} 阶`,
      routeSmall: `${sessions} 组练习 · 本地数据`,
    })}

    <div class="stats-top">
      <section class="stat-card">
        <span>累计练习</span>
        <strong>${totalChars}<small>字</small></strong>
        <p>共 ${sessions} 组完整练习</p>
      </section>
      <section class="stat-card">
        <span>最佳速度</span>
        <strong>${best ? formatCpm(best) : '—'}<small>字/分</small></strong>
        <p>${best ? '来自历史最佳一组' : '完成一组后出现'}</p>
      </section>
      <section class="stat-card">
        <span>平均准确率</span>
        <strong>${sessions ? formatPct(average) : '—'}<small>%</small></strong>
        <p>按所有击键加权</p>
      </section>
      <section class="stat-card">
        <span>连续练习</span>
        <strong>${streak}<small>天</small></strong>
        <p>${todayChars()} 字 · 今日</p>
      </section>
    </div>

    ${renderHeatmap()}

    <div class="stats-grid">
      <section class="stats-card">
        <div class="stats-card-head">
          <div><h2>速度趋势</h2><p>最近 ${Math.min(14, sessions)} 组练习 · 字 / 分</p></div>
          <span class="mono-label">CPM</span>
        </div>
        ${renderChart()}
      </section>
      <section class="stats-card">
        <div class="stats-card-head">
          <div><h2>需要巩固</h2><p>错键次数最多的字</p></div>
          <span class="mono-label">WEAK CHARS</span>
        </div>
        ${renderWeakChars()}
      </section>
    </div>

    <div class="stats-grid">
      <section class="stats-card">
        <div class="stats-card-head">
          <div><h2>十阶路线</h2><p>每阶 50 字，按字频递进</p></div>
          <span class="mono-label">${completedLevelCount()} / ${MAX_LEVEL}</span>
        </div>
        ${renderLevelProgress()}
      </section>
      <section class="stats-card">
        <div class="stats-card-head">
          <div><h2>错键分布</h2><p>最需要回看的键</p></div>
          <span class="mono-label">KEY ERRORS</span>
        </div>
        ${renderKeyErrors()}
      </section>
    </div>

    <section class="stats-card stats-card-full">
      <div class="stats-card-head">
        <div><h2>最近练习</h2><p>最近 ${Math.min(8, sessions)} 组</p></div>
        <span class="mono-label">HISTORY</span>
      </div>
      ${renderSessionTable()}
    </section>

    <div class="stats-footer">
      <p>字频数据：<a class="source-link" href="${SOURCE.url}" target="_blank" rel="noreferrer">${SOURCE.name}</a> · 双拼键位依据小鹤双拼方案。练习记录只保存在此浏览器。</p>
      <button class="text-button" type="button" data-action="reset">清除全部进度</button>
    </div>
  `;
}

/* =========================================================
   Master render
   ========================================================= */

function render() {
  const zen = view === 'practice' && session?.mode === 'text' && state.customText?.zen && !session.finished;
  document.body.classList.toggle('zen-mode', zen);

  if (zen) {
    app.innerHTML = renderZenTextPractice();
    applyTheme();
    resumeSession();
    syncPractice();
    return;
  }

  const mainContent = view === 'practice'
    ? session.finished
      ? renderFinishView()
      : session.mode === 'text'
        ? renderTextPracticeView()
        : renderPracticeView()
    : view === 'keymap'
      ? renderKeymapView()
      : renderStatsView();

  app.innerHTML = `
    <div class="app-shell">
      ${renderSidebar()}
      <div class="main-shell">
        ${renderTopbar()}
        <main class="main-content">${mainContent}</main>
        <footer class="site-footer">
          <span>鹤字 · 小鹤双拼字频练习</span>
          <span>字频：Jun Da 现代汉语语料库 · 键位：小鹤双拼</span>
          <span>数据仅保存在本机</span>
        </footer>
      </div>
    </div>
  `;

  applyTheme();
  if (view === 'practice' && !session.finished) {
    resumeSession();
    syncPractice();
  }
}

/* =========================================================
   Navigation & actions
   ========================================================= */

function setView(nextView) {
  if (!['practice', 'keymap', 'stats'].includes(nextView)) return;
  if (view === nextView) return;
  if (view === 'practice') pauseSession();
  view = nextView;
  syncViewHash();
  saveState();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function selectKeymapKey(letter) {
  if (!/^[A-Z]$/.test(letter) || !KEY_MAP[letter]) return;
  keymapSelected = letter;
  $$('.keymap-key').forEach((button) => {
    const isSelected = button.dataset.key === letter;
    button.classList.toggle('is-selected', isSelected);
    button.setAttribute('aria-pressed', String(isSelected));
  });
  const detail = $('#keyDetail');
  if (detail) detail.innerHTML = renderKeyDetail(letter);
}

function handleAppClick(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;

  const lookupButton = target.closest('[data-lookup-char], [data-lookup-pinyin]');
  if (lookupButton) {
    const value = lookupButton.dataset.lookupChar || lookupButton.dataset.lookupPinyin || '';
    updateLookup(value);
    return;
  }

  const navButton = target.closest('[data-nav]');
  if (navButton) {
    setView(navButton.dataset.nav);
    return;
  }

  const levelButton = target.closest('[data-level]');
  if (levelButton) {
    const id = Number(levelButton.dataset.level);
    if (id > state.unlockedLevel) {
      showToast(`先完成第 ${pad2(state.unlockedLevel)} 阶，才能解锁第 ${pad2(id)} 阶。`, 'accent');
      return;
    }
    if (id === session?.levelId && !session.finished) {
      if (view !== 'practice') setView('practice');
      else showToast('这一阶正在进行中。');
      return;
    }
    startLevel(id);
    return;
  }

  const actionButton = target.closest('[data-action]');
  if (actionButton) {
    const action = actionButton.dataset.action;
    if (action === 'brand') {
      setView('practice');
    } else if (action === 'lookup') {
      updateLookup($('#mapSearch')?.value || '');
    } else if (action === 'theme') {
      toggleTheme();
    } else if (action === 'settings') {
      openSettings();
    } else if (action === 'restart') {
      if (session?.mode === 'text') startTextPage(session.textPageIndex);
      else restartSession();
    } else if (action === 'skip') {
      skipChar();
    } else if (action === 'sound') {
      toggleSound();
    } else if (action === 'hints') {
      if (session?.mode === 'text') cycleTextHintLevel();
      else toggleHints();
    } else if (action === 'range') {
      openRangeDialog();
    } else if (action === 'text-settings') {
      openTextDialog();
    } else if (action === 'text-open') {
      if (session?.mode === 'text') {
        if (view !== 'practice') setView('practice');
        else openTextDialog();
      } else if (state.customText) {
        startTextPage(state.customText.pageIndex);
      } else {
        openTextDialog();
      }
    } else if (action === 'toggle-text-zen') {
      toggleTextZen();
    } else if (action === 'next-article') {
      startNextArticle();
    } else if (action === 'toggle-text-pagesummary') {
      if (session?.mode === 'text' && state.customText) {
        state.customText.pageSummary = !state.customText.pageSummary;
        saveState();
        render();
        showToast(state.customText.pageSummary ? '页末结算已开启：每页结束会显示结算。' : '页末自动续页已开启：不再中断结算。');
      }
    } else if (action === 'text-page-prev') {
      if (session?.mode === 'text') startTextPage(session.textPageIndex - 1);
    } else if (action === 'text-page-next') {
      if (session?.mode === 'text') startTextPage(session.textPageIndex + 1);
    } else if (action === 'text-next') {
      if (session?.mode === 'text') startTextPage(session.nextTextPage ?? session.textPageIndex + 1);
    } else if (action === 'text-replay') {
      if (session?.mode === 'text') startTextPage(session.textPageIndex);
    } else if (action === 'text-restart') {
      if (session?.mode === 'text') startTextPage(0);
    } else if (action === 'next-level') {
      startLevel(Number(actionButton.dataset.level));
    } else if (action === 'next-custom') {
      if (session?.mode === 'custom') {
        startCustomSession(session.customRange, session.nextCustomOffset ?? state.customOffset);
      }
    } else if (action === 'restart-custom') {
      if (session?.mode === 'custom') startCustomSession(session.customRange, 0);
    } else if (action === 'replay') {
      if (session?.mode === 'text') startTextPage(session.textPageIndex);
      else if (session?.mode === 'custom') startCustomSession(session.customRange, session.customOffset);
      else startLevel(session?.levelId || levelId);
    } else if (action === 'view-stats') {
      setView('stats');
    } else if (action === 'reset') {
      openResetDialog();
    }
    return;
  }

  const keyButton = target.closest('[data-key]');
  if (keyButton) {
    const letter = keyButton.dataset.key;
    if (keyButton.dataset.keyboard === 'practice') inputKey(letter);
    else if (keyButton.dataset.keyboard === 'keymap') selectKeymapKey(letter);
  }
}

function handleKeydown(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  if (view !== 'practice' || !session) return;

  if (event.key === 'Escape' && session.mode === 'text' && state.customText?.zen) {
    event.preventDefault();
    toggleTextZen();
    return;
  }

  if (session.finished) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (session.mode === 'text') {
        startTextPage(session.textComplete ? 0 : (session.nextTextPage ?? 0));
        return;
      }
      if (session.mode === 'custom') {
        const nextOffset = session.rangeCompleted ? 0 : (session.nextCustomOffset ?? state.customOffset);
        startCustomSession(session.customRange, nextOffset);
        return;
      }
      const next = session.levelId < MAX_LEVEL ? getLevel(session.levelId + 1) : null;
      if (next && next.id <= state.unlockedLevel) startLevel(next.id);
      else startLevel(session.levelId);
    }
    return;
  }

  const target = event.target;
  if (target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable)) return;

  const letter = keyFromEvent(event);
  if (!letter) return;
  event.preventDefault();
  if (event.repeat) return;
  inputKey(letter);
}

function initDialogs() {
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const closeButton = target.closest('[data-close-dialog]');
    if (closeButton) {
      const dialog = document.getElementById(closeButton.dataset.closeDialog);
      if (dialog?.open) dialog.close();
    }
  });

  [settingsDialog, resetDialog, rangeDialog, textDialog].forEach((dialog) => {
    if (!dialog) return;
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (view === 'practice' && session && !session.finished && !document.querySelector('dialog[open]')) {
        resumeSession();
        syncPractice();
        scheduleSave();
      }
    });
  });

  const hintSwitch = $('#hintSwitch');
  const soundSwitch = $('#soundSwitch');
  const themeSwitch = $('#themeSwitch');
  if (hintSwitch) {
    hintSwitch.addEventListener('click', () => {
      state.settings.hints = !state.settings.hints;
      saveState();
      syncSettingsUI();
      render();
    });
  }
  if (soundSwitch) {
    soundSwitch.addEventListener('click', () => {
      state.settings.sound = !state.settings.sound;
      saveState();
      syncSettingsUI();
      if (state.settings.sound) {
        ensureAudio();
        playSound('click');
      }
      render();
    });
  }
  if (themeSwitch) {
    themeSwitch.addEventListener('click', toggleTheme);
  }
  if ($('#resetFromSettings')) {
    $('#resetFromSettings').addEventListener('click', openResetDialog);
  }
  if ($('#confirmReset')) {
    $('#confirmReset').addEventListener('click', resetProgress);
  }
}

/* =========================================================
   Timer / lifecycle
   ========================================================= */

function updateLiveTiming() {
  if (!session || view !== 'practice' || session.finished || session.runningSince === null) return;
  const { elapsed, cpm } = liveStats();
  const timer = $('#timer');
  const cpmEl = $('#liveCpm');
  if (timer) timer.textContent = formatDuration(elapsed);
  if (cpmEl) cpmEl.textContent = String(formatLiveCpm(cpm));

  const now = performance.now();
  if (now - lastAutoSaveAt > 1800) {
    lastAutoSaveAt = now;
    saveState();
  }
}

window.setInterval(updateLiveTiming, 220);

document.addEventListener('visibilitychange', () => {
  if (view !== 'practice' || !session || session.finished) return;
  if (document.hidden) {
    pauseSession();
    saveState();
  } else {
    resumeSession();
    syncPractice();
    scheduleSave();
  }
});

window.addEventListener('pagehide', () => saveState());
window.addEventListener('beforeunload', () => saveState());

window.addEventListener('hashchange', () => {
  const hash = window.location.hash.replace(/^#/, '') || 'practice';
  if (['practice', 'keymap', 'stats'].includes(hash) && hash !== view) setView(hash);
});

window.addEventListener('compositionstart', () => {
  if (view !== 'practice' || compositionWarned) return;
  compositionWarned = true;
  showToast('检测到输入法组合。练习时建议切换到英文输入状态，直接敲字母键。', 'accent');
});

window.addEventListener('keydown', handleKeydown);
app.addEventListener('click', handleAppClick);
app.addEventListener('input', (event) => {
  if (event.target instanceof HTMLInputElement && event.target.id === 'mapSearch') {
    updateLookup(event.target.value);
  }
});
app.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement && event.target.id === 'mapSearch' && event.key === 'Enter') {
    event.preventDefault();
    updateLookup(event.target.value);
  }
});
initDialogs();
initRangeDialog();
initTextDialog();
applyTheme();
syncViewHash();
render();
saveState();

if (restoredNotice) {
  let restoredLabel;
  if (session.mode === 'text') {
    restoredLabel = `文本 · 第 ${session.textPageIndex + 1}/${session.textPageCount} 页`;
  } else if (session.mode === 'custom') {
    restoredLabel = `自定义 ${pad3(session.customRange.start)}–${pad3(session.customRange.end)}`;
  } else {
    const restoredLevel = getLevel(session.levelId);
    restoredLabel = `第 ${pad2(restoredLevel.id)} 阶`;
  }
  window.setTimeout(() => {
    showToast(
      `已恢复上次进度 · ${restoredLabel} · 第 ${session.index + 1} / ${session.chars.length} 字`,
      'accent',
    );
  }, 420);
}
