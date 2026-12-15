import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { shareResult } from '../share.js';
import { getDailyPuzzle } from '../data/chronosort-puzzles.js';

const MAX_ATTEMPTS = 4;

function getYesterdayKey(todayKey) {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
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

function seededShuffle(items, seedStr) {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 33 + seedStr.charCodeAt(i)) >>> 0;

  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const isAlreadySolved = arr.every((item, idx) => item.id === items[idx].id);
  if (isAlreadySolved && arr.length > 1) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

export async function mount(container, { onExit, onToast, onDailyComplete }) {
  const todayKey = getTodayKey();
  const yesterdayKey = getYesterdayKey(todayKey);
  let activeDateKey = todayKey;

  const savedAll = getGameData('chronosort') || {};
  let puzzle = null;
  let correctOrderIds = [];
  let state = null;
  let selectedIndex = null;

  async function loadPuzzleForDate(targetDateKey) {
    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-prompt-card">
          <div class="cs-prompt-title">Loading ${targetDateKey === todayKey ? "today's" : "yesterday's"} ChronoSort...</div>
          <div class="cs-instructions">Fetching puzzle for ${targetDateKey}</div>
        </div>
      </div>
    `;

    try {
      const res = await fetch(`/api/chronosort?date=${encodeURIComponent(targetDateKey)}`);
      if (!res.ok) throw new Error('API request failed');
      puzzle = await res.json();
    } catch {
      puzzle = getDailyPuzzle(targetDateKey);
    }

    correctOrderIds = [...puzzle.items]
      .sort((a, b) => a.value - b.value)
      .map((item) => item.id);

    state = savedAll[targetDateKey] || {
      currentOrder: seededShuffle(puzzle.items, targetDateKey).map((i) => i.id),
      guesses: [],
      status: 'playing'
    };
    selectedIndex = null;
  }

  let selectedIndex = null;

  function persist() {
    savedAll[activeDateKey] = state;
    setGameData('chronosort', savedAll);
  }

  function swapItems(idxA, idxB) {
    if (state.status !== 'playing') return;
    if (idxA < 0 || idxB < 0 || idxA >= state.currentOrder.length || idxB >= state.currentOrder.length) return;
    const next = [...state.currentOrder];
    [next[idxA], next[idxB]] = [next[idxB], next[idxA]];
    state.currentOrder = next;
    selectedIndex = null;
    persist();
    render();
  }

  function moveItem(fromIdx, toIdx) {
    if (state.status !== 'playing') return;
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    const next = [...state.currentOrder];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    state.currentOrder = next;
    selectedIndex = null;
    persist();
    render();
  }

function submitGuess() {
    if (state.status !== 'playing') return;

    let exactMatches = 0;
    state.currentOrder.forEach((id, idx) => {
      if (id === correctOrderIds[idx]) exactMatches++;
    });

    state.guesses.push({
      order: [...state.currentOrder],
      exactMatches
    });

    if (exactMatches === correctOrderIds.length) {
      state.status = 'won';
      if (activeDateKey === todayKey) {
        markDailyComplete('chronosort', todayKey);
        if (onDailyComplete) onDailyComplete();
      }
      launchConfettiBurst();
    } else if (state.guesses.length >= MAX_ATTEMPTS) {
      state.status = 'lost';
      if (activeDateKey === todayKey) {
        markDailyComplete('chronosort', todayKey);
        if (onDailyComplete) onDailyComplete();
      }
    } else if (onToast) {
      const msg = exactMatches >= 4
        ? `🔥 Hot! ${exactMatches}/6 in exact position!`
        : exactMatches === 0
          ? `😬 0/6 exact — shake it up!`
          : `${exactMatches}/6 in the right slot!`;
      onToast(msg);
    }

    selectedIndex = null;
    persist();
    render();
  }

  function buildShareText() {
      const score = state.status === 'won' ? `${state.guesses.length}/${MAX_ATTEMPTS}` : `X/${MAX_ATTEMPTS}`;
      const rows = state.guesses.map((g) => {
        const grid = g.order
          .map((id, idx) => {
            const correctIdx = correctOrderIds.indexOf(id);
            const dist = Math.abs(correctIdx - idx);
            if (dist === 0) return '🟩';
            if (dist === 1) return '🟨';
            return '⬛';
          })
          .join('');
        return `${grid} (${g.exactMatches}/6)`;
      });
  
      return `Knowzy Games — ChronoSort #${puzzle.dayNumber} (${score})\n${rows.join('\n')}`;
    }

  function setupLivePointerSort(listEl) {
    const rows = Array.from(listEl.querySelectorAll('.cs-item'));
    if (rows.length === 0) return;

    rows.forEach((row, startIdx) => {
      row.addEventListener('pointerdown', (e) => {
        if (state.status !== 'playing') return;
        // Ignore clicks on the Up/Down arrow buttons
        if (e.target.closest('.cs-arrow-btn')) return;
        // Only primary mouse button or touch/pen
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        e.preventDefault();
        row.setPointerCapture(e.pointerId);

        const startY = e.clientY;
        let currentTargetIdx = startIdx;
        let hasDragged = false;

        // Measure row stride (card height + gap)
        const rects = rows.map((r) => r.getBoundingClientRect());
        const stride = rects.length > 1 ? rects[1].top - rects[0].top : rects[0].height + 8;

        const onPointerMove = (moveEvent) => {
          const deltaY = moveEvent.clientY - startY;

          // Require 6px movement before entering drag mode so clean taps still trigger Tap-to-Swap
          if (!hasDragged && Math.abs(deltaY) < 6) return;

          if (!hasDragged) {
            hasDragged = true;
            selectedIndex = null;
            row.classList.add('is-dragging');
            rows.forEach((r) => {
              r.classList.remove('selected');
              if (r !== row) r.classList.add('is-shifting');
            });
          }

          // Move dragged card smoothly with pointer
          row.style.transform = `translateY(${deltaY}px) scale(1.02)`;

          // Determine target slot based on vertical shift
          const rawShift = Math.round(deltaY / stride);
          currentTargetIdx = Math.max(0, Math.min(rows.length - 1, startIdx + rawShift));

          // Temporarily shift all other rows out of the way
          rows.forEach((otherRow, idx) => {
            if (idx === startIdx) {
              const rankBadge = otherRow.querySelector('.cs-rank');
              if (rankBadge) rankBadge.textContent = currentTargetIdx + 1;
              return;
            }

            let offsetSlots = 0;
            if (startIdx < currentTargetIdx && idx > startIdx && idx <= currentTargetIdx) {
              offsetSlots = -1; // Slide up
            } else if (startIdx > currentTargetIdx && idx >= currentTargetIdx && idx < startIdx) {
              offsetSlots = 1; // Slide down
            }

            otherRow.style.transform = offsetSlots !== 0 ? `translateY(${offsetSlots * stride}px)` : '';
            const rankBadge = otherRow.querySelector('.cs-rank');
            if (rankBadge) rankBadge.textContent = idx + 1 + offsetSlots;
          });
        };

        const finishInteraction = (cancelled = false) => {
          row.removeEventListener('pointermove', onPointerMove);
          row.removeEventListener('pointerup', onPointerUp);
          row.removeEventListener('pointercancel', onPointerCancel);

          if (!hasDragged) {
            // Treat as a normal tap-to-swap selection
            if (selectedIndex === null) {
              selectedIndex = startIdx;
              render();
            } else if (selectedIndex === startIdx) {
              selectedIndex = null;
              render();
            } else {
              swapItems(selectedIndex, startIdx);
            }
            return;
          }

          // Reset temporary transforms before committing or snapping back
          rows.forEach((r) => {
            r.classList.remove('is-dragging', 'is-shifting');
            r.style.transform = '';
          });

          if (!cancelled && currentTargetIdx !== startIdx) {
            moveItem(startIdx, currentTargetIdx);
          } else {
            render();
          }
        };

        const onPointerUp = () => finishInteraction(false);
        const onPointerCancel = () => finishInteraction(true);

        row.addEventListener('pointermove', onPointerMove);
        row.addEventListener('pointerup', onPointerUp);
        row.addEventListener('pointercancel', onPointerCancel);
      });
    });
  }

function render() {
    const itemMap = Object.fromEntries(puzzle.items.map((item) => [item.id, item]));
    const isOver = state.status !== 'playing';
    const displayOrderIds = isOver ? correctOrderIds : state.currentOrder;
    const isYesterday = activeDateKey === yesterdayKey;

    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-header">
          <button id="cs-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="cs-tab-today" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${!isYesterday ? 'background:var(--yellow);' : ''}">Today</button>
            <button id="cs-tab-yesterday" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${isYesterday ? 'background:var(--yellow);' : ''}">Yesterday</button>
          </div>
          <span class="cs-attempts">Attempts: <strong>${state.guesses.length} / ${MAX_ATTEMPTS}</strong></span>
        </div>

        <div class="cs-prompt-card">
          <div class="cs-prompt-title">${puzzle.prompt}</div>
          <div class="cs-instructions">
            ${isOver
              ? (state.status === 'won'
                  ? `🎉 Locked in (${isYesterday ? "Yesterday's" : "Today's"} #${puzzle.dayNumber})! Exact order revealed below.`
                  : `Out of attempts (${isYesterday ? "Yesterday's" : "Today's"} #${puzzle.dayNumber})! Here is the true order:`)
              : `${isYesterday ? "Playing Yesterday's puzzle · " : ''}Drag cards to reorder, tap two to swap, or use arrows. Submit to check exact slot matches.`}
          </div>
        </div>

        <div class="cs-bound-label">▲ ${puzzle.lowLabel}</div>

        <div class="cs-list" id="cs-sortable-list">
          ${displayOrderIds.map((id, idx) => {
            const item = itemMap[id];
            const isSelected = selectedIndex === idx;
            return `
              <div
                class="cs-item ${isSelected ? 'selected' : ''} ${isOver ? 'revealed' : ''}"
                data-idx="${idx}"
              >
                ${!isOver ? `<span class="cs-drag-handle" title="Drag to reorder">⋮⋮</span>` : ''}
                <span class="cs-rank">${idx + 1}</span>
                <span class="cs-name">${item.name}</span>
                ${isOver
                  ? `<span class="cs-val-badge">${item.displayValue}</span>`
                  : `<div class="cs-arrows">
                      <button class="cs-arrow-btn" data-dir="-1" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Move up">▲</button>
                      <button class="cs-arrow-btn" data-dir="1" data-idx="${idx}" ${idx === displayOrderIds.length - 1 ? 'disabled' : ''} aria-label="Move down">▼</button>
                    </div>`
                }
              </div>
            `;
          }).join('')}
        </div>

        <div class="cs-bound-label">▼ ${puzzle.highLabel}</div>

        ${!isOver ? `
          <button id="cs-submit" class="btn-primary cs-submit-btn">
            Lock In Order (${MAX_ATTEMPTS - state.guesses.length} left)
          </button>
        ` : `
          <div class="cs-end-actions">
            <button id="cs-share" class="btn-primary" style="flex:1;">Share Result</button>
            <button id="cs-hub-done" class="btn-secondary">Back to Hub</button>
          </div>
        `}

        ${state.guesses.length > 0 ? `
          <div class="cs-history">
            <h4>Attempt Log</h4>
            ${state.guesses.map((g, i) => `
              <div class="cs-history-row">
                <span>Guess #${i + 1}</span>
                <span class="cs-match-pill ${g.exactMatches === 6 ? 'perfect' : ''}">
                  ${g.exactMatches} / 6 in exact slot
                </span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;

    container.querySelector('#cs-back').addEventListener('click', onExit);
    container.querySelector('#cs-tab-today').addEventListener('click', async () => {
      if (activeDateKey === todayKey) return;
      activeDateKey = todayKey;
      await loadPuzzleForDate(activeDateKey);
      render();
    });
    container.querySelector('#cs-tab-yesterday').addEventListener('click', async () => {
      if (activeDateKey === yesterdayKey) return;
      activeDateKey = yesterdayKey;
      await loadPuzzleForDate(activeDateKey);
      render();
    });

    if (!isOver) {
      const listEl = container.querySelector('#cs-sortable-list');
      container.querySelector('#cs-submit').addEventListener('click', submitGuess);

      container.querySelectorAll('.cs-arrow-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.dataset.idx);
          const dir = Number(btn.dataset.dir);
          swapItems(idx, idx + dir);
        });
      });

      setupLivePointerSort(listEl);
    } else {
      container.querySelector('#cs-share').addEventListener('click', () => {
        shareResult({
          title: `ChronoSort #${puzzle.dayNumber}`,
          text: buildShareText(),
          gameId: 'chronosort',
          onToast
        });
      });
      container.querySelector('#cs-hub-done').addEventListener('click', onExit);
    }
  }

  await loadPuzzleForDate(activeDateKey);
  render();
  return () => {};
}
