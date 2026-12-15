import { loadState, isDailyComplete } from './storage.js';

// Add future games right here:
const GAME_LOADERS = {
  chronosort: () => import('./games/chronosort.js'),
  maptime: () => import('./games/maptime.js'),
  overunder: () => import('./games/overunder.js'),
  huematch: () => import('./games/huematch.js')
};

const DAILY_GAME_IDS = ['chronosort', 'maptime', 'overunder', 'huematch'];

let activeCleanup = null;

const hubView = document.getElementById('hub-view');
const gameView = document.getElementById('game-view');
const gameViewport = document.getElementById('game-viewport');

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

  DAILY_GAME_IDS.forEach((id) => {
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

export async function launchGame(gameId) {
  const loader = GAME_LOADERS[gameId];
  if (!loader) return;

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
    history.replaceState({}, '', url);

    activeCleanup = await gameModule.mount(gameViewport, {
      onExit: navigateToHub,
      onToast: showToast,
      onDailyComplete: refreshHubUI
    });
  } catch (err) {
    console.error(`Failed to launch ${gameId}:`, err);
    showToast(`Error loading ${gameId}: ${err.message}`);
  }
}

// Hub & Game Card Listeners
document.getElementById('btn-home')?.addEventListener('click', navigateToHub);

document.querySelectorAll('.game-card[data-game]').forEach((card) => {
  card.addEventListener('click', () => launchGame(card.dataset.game));
});

// Privacy Policy Modal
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

// Boot Sequence
(function init() {
  refreshHubUI();
  const params = new URLSearchParams(window.location.search);
  const initialGame = params.get('game');
  if (initialGame && GAME_LOADERS[initialGame]) {
    launchGame(initialGame);
  }
})();
