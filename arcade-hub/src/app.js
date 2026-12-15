import { loadState, isDailyComplete } from './storage.js';
import { initFirebase, lookupRoom } from './firebase.js';

const GAME_LOADERS = {
  chronosort: () => import('./games/chronosort.js'),
  overbid: () => import('./games/overbid.js'),
  vectorleap: () => import('./games/vectorleap.js'),
  signalnoise: () => import('./games/signalnoise.js')
};

let activeCleanup = null;

const hubView = document.getElementById('hub-view');
const gameView = document.getElementById('game-view');
const gameViewport = document.getElementById('game-viewport');
const joinModal = document.getElementById('join-modal');
const roomInput = document.getElementById('room-code-input');
const joinError = document.getElementById('join-error');

export function showToast(msg) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3200);
}

export function refreshHubUI() {
  const state = loadState();
  const streakEl = document.getElementById('streak-count');
  if (streakEl) streakEl.textContent = state.streak || 0;

  ['chronosort', 'vectorleap', 'signalnoise'].forEach((id) => {
    const dot = document.getElementById(`status-${id}`);
    if (dot) dot.classList.toggle('completed', isDailyComplete(id));
  });
}

export function navigateToHub() {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }
  gameViewport.innerHTML = '';
  gameView.classList.add('hidden');
  hubView.classList.remove('hidden');
  history.replaceState({}, '', window.location.pathname);
  refreshHubUI();
}

export async function launchGame(gameId, params = {}) {
  const loader = GAME_LOADERS[gameId];
  if (!loader) return navigateToHub();

  try {
    const gameModule = await loader();

    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }

    hubView.classList.add('hidden');
    gameView.classList.remove('hidden');
    gameViewport.innerHTML = '';

    const url = new URL(window.location.href);
    url.searchParams.set('game', gameId);
    if (params.room) url.searchParams.set('room', params.room);
    else url.searchParams.delete('room');
    history.replaceState({}, '', url);

    activeCleanup = await gameModule.mount(gameViewport, {
      ...params,
      onExit: navigateToHub,
      onToast: showToast,
      onDailyComplete: refreshHubUI
    });
  } catch (err) {
    console.error(`Failed to launch ${gameId}:`, err);
    showToast(`Error loading ${gameId}: ${err.message}`);
  }
}

// Event Listeners
document.getElementById('btn-home')?.addEventListener('click', navigateToHub);

document.querySelectorAll('.game-card').forEach((card) => {
  card.addEventListener('click', () => launchGame(card.dataset.game));
});

document.getElementById('btn-open-join')?.addEventListener('click', () => {
  joinError.classList.add('hidden');
  roomInput.value = '';
  joinModal.showModal();
});

document.getElementById('btn-cancel-join')?.addEventListener('click', () => joinModal.close());

document.getElementById('btn-submit-join')?.addEventListener('click', async (e) => {
  e.preventDefault();
  const code = roomInput.value.trim().toUpperCase();
  if (code.length !== 4) {
    joinError.textContent = 'Please enter a 4-letter room code.';
    joinError.classList.remove('hidden');
    return;
  }

  try {
    const roomData = await lookupRoom(code);
    if (!roomData) {
      joinError.textContent = 'Room not found. Check the code and try again.';
      joinError.classList.remove('hidden');
      return;
    }
    joinModal.close();
    launchGame(roomData.gameType, { room: code });
  } catch (err) {
    joinError.textContent = err.message;
    joinError.classList.remove('hidden');
  }
});

// Boot Sequence
(async function init() {
  refreshHubUI();
  initFirebase().catch(() => {});

  const params = new URLSearchParams(window.location.search);
  const initialGame = params.get('game');
  const initialRoom = params.get('room');

  if (initialRoom && !initialGame) {
    const roomData = await lookupRoom(initialRoom).catch(() => null);
    if (roomData) return launchGame(roomData.gameType, { room: initialRoom });
  }

  if (initialGame && GAME_LOADERS[initialGame]) {
    launchGame(initialGame, { room: initialRoom });
  }
})();

const privacyModal = document.getElementById('privacy-modal');
const openPrivacy = () => privacyModal?.classList.remove('hidden');
const closePrivacy = () => privacyModal?.classList.add('hidden');

document.getElementById('btn-privacy')?.addEventListener('click', openPrivacy);
document.getElementById('btn-close-privacy')?.addEventListener('click', closePrivacy);
document.getElementById('btn-privacy-done')?.addEventListener('click', closePrivacy);

privacyModal?.addEventListener('click', (e) => {
  if (e.target === privacyModal) closePrivacy();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && privacyModal && !privacyModal.classList.contains('hidden')) {
    closePrivacy();
  }
});
