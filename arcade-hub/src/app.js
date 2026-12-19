import { loadState, isDailyComplete } from './storage.js';

// Add future games right here:
const GAME_LOADERS = {
  chronosort: () => import('./games/chronosort.js'),
  overunder: () => import('./games/overunder.js'),
  huematch: () => import('./games/huematch.js'),
  memory: () => import('./games/memory.js')
};

const DAILY_GAME_IDS = ['chronosort', 'overunder', 'huematch', 'memory'];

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
    if (dot) {
      dot.innerHTML = '';
      dot.classList.toggle('completed', isDailyComplete(id));
    }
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

  // Cache card geometry so scroll frames never force layout reflows
  let metrics = [];
  const measure = () => {
    const viewCenterOffset = grid.clientWidth / 2;
    metrics = allCards.map((card) => {
      card.style.transition = 'none';
      card.style.willChange = 'transform';
      return {
        card,
        center: card.offsetLeft + card.offsetWidth / 2,
        width: card.offsetWidth || 1,
        viewCenterOffset
      };
    });
  };

  const centerOnCard = (targetCard) => {
    const item = metrics.find((m) => m.card === targetCard);
    if (!item) return;
    const prevBehavior = grid.style.scrollBehavior;
    grid.style.scrollBehavior = 'auto';
    grid.scrollLeft = item.center - item.viewCenterOffset;
    grid.style.scrollBehavior = prevBehavior;
  };

  let rafId = null;
  const applyTransforms = () => {
    rafId = null;
    if (window.innerWidth > 768) {
      metrics.forEach(({ card }) => {
        card.style.transform = '';
      });
      return;
    }

    const scrollCenter = grid.scrollLeft + grid.clientWidth / 2;
    for (let i = 0; i < metrics.length; i++) {
      const { card, center, width } = metrics[i];
      const dist = Math.max(-1.5, Math.min(1.5, (center - scrollCenter) / width));
      const scale = Math.max(0.88, 1 - Math.abs(dist) * 0.1);
      card.style.transform = `translate3d(0, 0, 0) scale(${scale.toFixed(3)})`;
    }
  };

  const scheduleTransforms = () => {
    if (rafId === null) {
      rafId = requestAnimationFrame(applyTransforms);
    }
  };

  const handleCloneWrap = () => {
    if (window.innerWidth > 768) return;
    const scrollCenter = grid.scrollLeft + grid.clientWidth / 2;
    const lastCloneCenter = lastClone.offsetLeft + lastClone.offsetWidth / 2;
    const firstCloneCenter = firstClone.offsetLeft + firstClone.offsetWidth / 2;

    if (Math.abs(lastCloneCenter - scrollCenter) < lastClone.offsetWidth * 0.35) {
      centerOnCard(originalCards[originalCards.length - 1]);
      scheduleTransforms();
    } else if (Math.abs(firstCloneCenter - scrollCenter) < firstClone.offsetWidth * 0.35) {
      centerOnCard(originalCards[0]);
      scheduleTransforms();
    }
  };

  let settleTimer;
  grid.addEventListener('scroll', () => {
    scheduleTransforms();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(handleCloneWrap, 90);
  }, { passive: true });

  if ('onscrollend' in grid) {
    grid.addEventListener('scrollend', () => {
      clearTimeout(settleTimer);
      handleCloneWrap();
    }, { passive: true });
  }

  window.addEventListener('resize', () => {
    measure();
    scheduleTransforms();
  }, { passive: true });

  requestAnimationFrame(() => {
    measure();
    centerOnCard(originalCards[0]);
    applyTransforms();
  });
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
