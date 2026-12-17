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
  initMobileCarousel();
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

function initMobileCarousel() {
  const grid = document.querySelector('.game-grid');
  if (!grid || grid.dataset.carouselReady === 'true') return;
  if (window.innerWidth > 768) return;

  const originalCards = Array.from(grid.querySelectorAll('.game-card'));
  if (originalCards.length < 2) return;

  grid.dataset.carouselReady = 'true';

  const firstClone = originalCards[0].cloneNode(true);
  const lastClone = originalCards[originalCards.length - 1].cloneNode(true);
  firstClone.dataset.clone = 'true';
  lastClone.dataset.clone = 'true';

  const forwardClick = (clone, realCard) => {
    clone.addEventListener('click', (e) => {
      e.preventDefault();
      realCard.click();
    });
  };
  forwardClick(firstClone, originalCards[0]);
  forwardClick(lastClone, originalCards[originalCards.length - 1]);

  grid.insertBefore(lastClone, originalCards[0]);
  grid.appendChild(firstClone);

  const allCards = Array.from(grid.querySelectorAll('.game-card'));

  const centerOnCard = (card, instant = false) => {
    const prevBehavior = grid.style.scrollBehavior;
    if (instant) grid.style.scrollBehavior = 'auto';
    grid.scrollLeft = card.offsetLeft - (grid.clientWidth - card.offsetWidth) / 2;
    if (instant) {
      void grid.offsetWidth;
      grid.style.scrollBehavior = prevBehavior;
    }
  };

  requestAnimationFrame(() => centerOnCard(originalCards[0], true));

  const updateTransforms = () => {
    if (window.innerWidth > 768) {
      allCards.forEach((card) => {
        card.style.transform = '';
        card.style.opacity = '';
      });
      return;
    }

    const gridCenter = grid.scrollLeft + grid.clientWidth / 2;
    allCards.forEach((card) => {
      const cardCenter = card.offsetLeft + card.offsetWidth / 2;
      const distance = (cardCenter - gridCenter) / card.offsetWidth;
      const clamped = Math.max(-1.5, Math.min(1.5, distance));
      const absDist = Math.abs(clamped);

      const scale = Math.max(0.86, 1 - absDist * 0.12);
      const rotateY = -clamped * 12;
      const opacity = Math.max(0.6, 1 - absDist * 0.35);

      card.style.transform = `perspective(900px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
      card.style.opacity = opacity.toFixed(2);
    });
  };

  let snapTimer;
  grid.addEventListener('scroll', () => {
    updateTransforms();
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => {
      const gridCenter = grid.scrollLeft + grid.clientWidth / 2;
      const cloneDist = (el) => Math.abs((el.offsetLeft + el.offsetWidth / 2) - gridCenter);

      if (cloneDist(lastClone) < lastClone.offsetWidth * 0.35) {
        centerOnCard(originalCards[originalCards.length - 1], true);
        updateTransforms();
      } else if (cloneDist(firstClone) < firstClone.offsetWidth * 0.35) {
        centerOnCard(originalCards[0], true);
        updateTransforms();
      }
    }, 120);
  }, { passive: true });

  window.addEventListener('resize', updateTransforms);
  updateTransforms();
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
  initMobileCarousel();
  const params = new URLSearchParams(window.location.search);
  const initialGame = params.get('game');
  if (initialGame && GAME_LOADERS[initialGame]) {
    launchGame(initialGame);
  }
})();
