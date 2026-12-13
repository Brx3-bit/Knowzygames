const STORAGE_KEY = 'pulse_arcade_v1';

export function getTodayKey() {
  // Uses local calendar date YYYY-MM-DD
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getYesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : { streak: 0, lastPlayedDate: null, dailyCompletions: {}, gameStates: {} };
  } catch {
    return { streak: 0, lastPlayedDate: null, dailyCompletions: {}, gameStates: {} };
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function markDailyComplete(gameId, dateKey = getTodayKey()) {
  const state = loadState();
  if (!state.dailyCompletions[dateKey]) state.dailyCompletions[dateKey] = {};
  state.dailyCompletions[dateKey][gameId] = true;

  // Update global streak if playing today
  const today = getTodayKey();
  if (dateKey === today && state.lastPlayedDate !== today) {
    state.streak = (state.lastPlayedDate === getYesterdayKey()) ? state.streak + 1 : 1;
    state.lastPlayedDate = today;
  }

  saveState(state);
  return state;
}

export function isDailyComplete(gameId, dateKey = getTodayKey()) {
  const state = loadState();
  return Boolean(state.dailyCompletions?.[dateKey]?.[gameId]);
}

export function getGameData(gameId) {
  return loadState().gameStates?.[gameId] || null;
}

export function setGameData(gameId, data) {
  const state = loadState();
  state.gameStates[gameId] = data;
  saveState(state);
}
