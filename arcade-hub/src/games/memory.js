import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { shareResult } from '../share.js';

const MAX_ERRORS = 4;
const PAIR_COUNT = 6; // 6 pairs = 12 cards (4x3 grid). Set to 8 for a 4x4 grid (16 cards).

const ICON_POOL = [
  '🚀', '🎯', '⚡', '🔥', '🎲', '💎', '🎧', '🧩',
  '🌟', '🍀', '🎸', '🛸', '🦊', '🐙', '🍕', '🏆'
];

function hashDate(dateKey) {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function getDayNumber(dateKey) {
  const epoch = Date.UTC(2024, 7, 8);
  const [y, m, d] = dateKey.split('-').map(Number);
  const current = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.floor((current - epoch) / 86400000) + 1);
}

function getYesterdayKey(todayKey) {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function buildDailyBoard(dateKey) {
  let seed = hashDate(`memory:${dateKey}`);
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Pick PAIR_COUNT unique icons deterministically
  const pool = [...ICON_POOL];
  const chosen = [];
  for (let i = 0; i < PAIR_COUNT && pool.length > 0; i++) {
    const idx = Math.floor(nextRand() * pool.length);
    chosen.push(pool[idx]);
    pool.splice(idx, 1);
  }

  // Duplicate into pairs and shuffle
  const deck = [...chosen, ...chosen];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  return {
    dayNumber: getDayNumber(dateKey),
    dateKey,
    cards: deck.map((icon, index) => ({ id: index, icon }))
  };
}

function launchConfettiBurst() {
  const colors = ['#FFD166', '#06D6A0', '#FF5A5F', '#38BDF8', '#FFFDF2'];
  for (let i = 0; i < 34; i++) {
    const piece = document.createElement('div');
    piece.className = 'kz-confetti';
    piece.style.left = `${50 + (Math.random() - 0.5) * 30}%`;
    piece.style.top = '42%';
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty('--dx', `${(Math.random() - 0.5) * 360}px`);
    piece.style.setProperty('--dy', `${(Math.random() - 0.2) * 340}px`);
    piece.style.setProperty('--rot', `${(Math.random() - 0.5) * 720}deg`);
    document.body.appendChild(piece);
    setTimeout(() => piece.remove(), 1300);
  }
}

export async function mount(container, { onExit, onToast, onDailyComplete }) {
  const todayKey = getTodayKey();
  const yesterdayKey = getYesterdayKey(todayKey);
  let activeDateKey = todayKey;

  const savedAll = getGameData('memory') || {};
  let board = null;
  let state = null;
  let flippedIndices = [];
  let lockBoard = false;
  let flipTimer = null;

  function loadDate(targetDateKey) {
    if (flipTimer) {
      clearTimeout(flipTimer);
      flipTimer = null;
    }
    board = buildDailyBoard(targetDateKey);
    flippedIndices = [];
    lockBoard = false;

    state = savedAll[targetDateKey] || {
      matchedIds: [],
      errors: 0,
      moves: 0,
      status: 'playing' // 'playing' | 'won' | 'lost'
    };
  }

  function persist() {
    savedAll[activeDateKey] = state;
    setGameData('memory', savedAll);
  }

  function buildShareText() {
    const pairsFound = state.matchedIds.length / 2;
    const statusLabel = state.status === 'won' ? 'Cleared!' : `${pairsFound}/${PAIR_COUNT} pairs`;
    const hearts = '❤️'.repeat(Math.max(0, MAX_ERRORS - state.errors)) + '🖤'.repeat(state.errors);
    return `Knowzy Games — Memory #${board.dayNumber} (${statusLabel})\n${hearts}\nMoves: ${state.moves}`;
  }

  function handleCardClick(index) {
    if (lockBoard || state.status !== 'playing') return;
    if (state.matchedIds.includes(index)) return;
    if (flippedIndices.includes(index)) return;

    flippedIndices.push(index);
    const cardEl = container.querySelector(`.mem-card[data-idx="${index}"]`);
    if (cardEl) cardEl.classList.add('flipped');

    if (flippedIndices.length < 2) return;

    // Second card selected
    state.moves += 1;
    const [firstIdx, secondIdx] = flippedIndices;
    const firstCard = board.cards[firstIdx];
    const secondCard = board.cards[secondIdx];

    if (firstCard.icon === secondCard.icon) {
      state.matchedIds.push(firstIdx, secondIdx);
      flippedIndices = [];

      const el1 = container.querySelector(`.mem-card[data-idx="${firstIdx}"]`);
      const el2 = container.querySelector(`.mem-card[data-idx="${secondIdx}"]`);
      if (el1) el1.classList.add('matched');
      if (el2) el2.classList.add('matched');

      if (state.matchedIds.length === board.cards.length) {
        state.status = 'won';
        if (activeDateKey === todayKey) {
          markDailyComplete('memory', todayKey);
          if (onDailyComplete) onDailyComplete();
        }
        launchConfettiBurst();
        if (onToast) onToast('All pairs matched!');
        persist();
        setTimeout(() => render(), 450);
        return;
      }

      if (onToast) onToast(`Matched ${firstCard.icon}!`);
      persist();
      updateHeader();
    } else {
      state.errors += 1;
      lockBoard = true;
      persist();
      updateHeader();

      const el1 = container.querySelector(`.mem-card[data-idx="${firstIdx}"]`);
      const el2 = container.querySelector(`.mem-card[data-idx="${secondIdx}"]`);
      if (el1) el1.classList.add('wrong');
      if (el2) el2.classList.add('wrong');

      flipTimer = setTimeout(() => {
        if (el1) el1.classList.remove('flipped', 'wrong');
        if (el2) el2.classList.remove('flipped', 'wrong');
        flippedIndices = [];
        lockBoard = false;

        if (state.errors >= MAX_ERRORS) {
          state.status = 'lost';
          if (activeDateKey === todayKey) {
            markDailyComplete('memory', todayKey);
            if (onDailyComplete) onDailyComplete();
          }
          persist();
          if (onToast) onToast('Out of tries!');
          render();
        }
      }, 750);
    }
  }

  function updateHeader() {
    const errorsEl = container.querySelector('#mem-errors-label');
    if (errorsEl) {
      errorsEl.innerHTML = `Errors: <strong>${state.errors} / ${MAX_ERRORS}</strong>`;
    }
  }

  function render() {
    const isYesterday = activeDateKey === yesterdayKey;
    const isOver = state.status !== 'playing';
    const pairsFound = state.matchedIds.length / 2;

    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-header">
          <button id="mem-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="mem-tab-today" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${!isYesterday ? 'background:var(--yellow);' : ''}">Today</button>
            <button id="mem-tab-yesterday" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${isYesterday ? 'background:var(--yellow);' : ''}">Yesterday</button>
          </div>
          <span id="mem-errors-label" class="cs-attempts">
            Errors: <strong>${state.errors} / ${MAX_ERRORS}</strong>
          </span>
        </div>

        <div class="cs-prompt-card">
          <div class="cs-prompt-title">
            ${state.status === 'won'
              ? 'All Pairs Matched!'
              : state.status === 'lost'
                ? `Out of Tries (${pairsFound}/${PAIR_COUNT} Pairs)`
                : `Match the ${PAIR_COUNT} Icon Pairs${isYesterday ? ' · Yesterday' : ''}`}
          </div>
          <div class="cs-instructions">
            ${isOver
              ? `Finished in <strong>${state.moves}</strong> moves with <strong>${state.errors}/${MAX_ERRORS}</strong> errors.`
              : `Flip two cards at a time. You can make up to <strong>${MAX_ERRORS}</strong> mistakes.`}
          </div>
          ${isOver ? `
            <div class="cs-end-actions" style="margin-top:14px;">
              <button id="mem-share" class="btn-primary" style="flex:1;">Share Result</button>
              <button id="mem-hub" class="btn-secondary">Back to Hub</button>
            </div>
          ` : ''}
        </div>

        <div class="mem-grid">
          ${board.cards.map((card, idx) => {
            const isMatched = state.matchedIds.includes(idx);
            const isFlipped = isMatched || flippedIndices.includes(idx) || state.status === 'lost';
            return `
              <button
                type="button"
                class="mem-card ${isFlipped ? 'flipped' : ''} ${isMatched ? 'matched' : ''}"
                data-idx="${idx}"
                aria-label="Card ${idx + 1}"
                ${isMatched || isOver ? 'disabled' : ''}
              >
                <div class="mem-card-inner">
                  <div class="mem-card-face mem-card-front">?</div>
                  <div class="mem-card-face mem-card-back">${card.icon}</div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;

    container.querySelector('#mem-back').addEventListener('click', onExit);
    container.querySelector('#mem-tab-today').addEventListener('click', () => {
      if (activeDateKey === todayKey) return;
      activeDateKey = todayKey;
      loadDate(activeDateKey);
      render();
    });
    container.querySelector('#mem-tab-yesterday').addEventListener('click', () => {
      if (activeDateKey === yesterdayKey) return;
      activeDateKey = yesterdayKey;
      loadDate(activeDateKey);
      render();
    });

    if (!isOver) {
      container.querySelectorAll('.mem-card').forEach((btn) => {
        btn.addEventListener('click', () => handleCardClick(Number(btn.dataset.idx)));
      });
    } else {
      container.querySelector('#mem-share')?.addEventListener('click', () => {
        shareResult({
          title: `Memory #${board.dayNumber}`,
          text: buildShareText(),
          gameId: 'memory',
          onToast
        });
      });
      container.querySelector('#mem-hub')?.addEventListener('click', onExit);
    }
  }

  loadDate(activeDateKey);
  render();

  return () => {
    if (flipTimer) clearTimeout(flipTimer);
  };
}
