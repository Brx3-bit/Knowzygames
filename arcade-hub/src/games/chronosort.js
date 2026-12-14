import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { shareResult } from '../share.js';
import { getDailyPuzzle } from '../data/chronosort-puzzles.js';

const MAX_ATTEMPTS = 4;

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

export function mount(container, { onExit, onToast, onDailyComplete }) {
  const dateKey = getTodayKey();
  const puzzle = getDailyPuzzle(dateKey);
  const correctOrderIds = [...puzzle.items]
    .sort((a, b) => a.value - b.value)
    .map((item) => item.id);

  const savedAll = getGameData('chronosort') || {};
  let state = savedAll[dateKey] || {
    currentOrder: seededShuffle(puzzle.items, dateKey).map((i) => i.id),
    guesses: [],
    status: 'playing'
  };

  let selectedIndex = null;
  let dragSourceIndex = null;

  function persist() {
    savedAll[dateKey] = state;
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
      markDailyComplete('chronosort', dateKey);
      if (onDailyComplete) onDailyComplete();
    } else if (state.guesses.length >= MAX_ATTEMPTS) {
      state.status = 'lost';
      markDailyComplete('chronosort', dateKey);
      if (onDailyComplete) onDailyComplete();
    }

    selectedIndex = null;
    persist();
    render();
  }

  function buildShareText() {
    const score = state.status === 'won' ? `${state.guesses.length}/${MAX_ATTEMPTS}` : `X/${MAX_ATTEMPTS}`;
    const rows = state.guesses.map((g, i) => {
      const green = '🟩'.repeat(g.exactMatches);
      const gray = '⬛'.repeat(correctOrderIds.length - g.exactMatches);
      return `Attempt ${i + 1}: ${green}${gray} (${g.exactMatches}/6)`;
    });
    return `ChronoSort #${puzzle.dayNumber} — ${score}\n${rows.join('\n')}`;
  }

  function setupTouchDrag(listEl) {
    let touchDragIdx = null;
    let activeRow = null;
    let currentTargetIdx = null;

    listEl.querySelectorAll('.cs-drag-handle').forEach((handle) => {
      handle.addEventListener('touchstart', (e) => {
        if (state.status !== 'playing') return;
        e.preventDefault();
        touchDragIdx = Number(handle.dataset.idx);
        currentTargetIdx = touchDragIdx;
        activeRow = handle.closest('.cs-item');
        activeRow.classList.add('dragging');
      }, { passive: false });

      handle.addEventListener('touchmove', (e) => {
        if (touchDragIdx === null) return;
        e.preventDefault();
        const touch = e.touches[0];
        const rows = Array.from(listEl.querySelectorAll('.cs-item'));
        rows.forEach((r) => r.classList.remove('drag-over'));

        const hovered = rows.find((r) => {
          const rect = r.getBoundingClientRect();
          return touch.clientY >= rect.top && touch.clientY <= rect.bottom;
        });

        if (hovered) {
          currentTargetIdx = Number(hovered.dataset.idx);
          if (currentTargetIdx !== touchDragIdx) {
            hovered.classList.add('drag-over');
          }
        }
      }, { passive: false });

      handle.addEventListener('touchend', () => {
        if (touchDragIdx === null) return;
        if (activeRow) activeRow.classList.remove('dragging');
        listEl.querySelectorAll('.cs-item').forEach((r) => r.classList.remove('drag-over'));

        const from = touchDragIdx;
        const to = currentTargetIdx;
        touchDragIdx = null;
        activeRow = null;
        currentTargetIdx = null;

        if (to !== null && from !== to) {
          moveItem(from, to);
        }
      });
    });
  }

  function render() {
    const itemMap = Object.fromEntries(puzzle.items.map((item) => [item.id, item]));
    const isOver = state.status !== 'playing';
    const displayOrderIds = isOver ? correctOrderIds : state.currentOrder;

    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-header">
          <button id="cs-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <span class="cs-day">Daily #${puzzle.dayNumber}</span>
          <span class="cs-attempts">Attempts: <strong>${state.guesses.length} / ${MAX_ATTEMPTS}</strong></span>
        </div>

        <div class="cs-prompt-card">
          <div class="cs-prompt-title">${puzzle.prompt}</div>
          <div class="cs-instructions">
            ${isOver 
              ? (state.status === 'won' ? '🎉 Locked in! Exact order revealed below.' : 'Out of attempts! Here is the true order:') 
              : 'Drag cards to reorder, tap two to swap, or use arrows. Submit to check exact slot matches.'}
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
                ${!isOver ? 'draggable="true"' : ''}
              >
                ${!isOver ? `<span class="cs-drag-handle" data-idx="${idx}" title="Drag to reorder">⋮⋮</span>` : ''}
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

    if (!isOver) {
      const listEl = container.querySelector('#cs-sortable-list');
      container.querySelector('#cs-submit').addEventListener('click', submitGuess);

      // Arrow buttons
      container.querySelectorAll('.cs-arrow-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.dataset.idx);
          const dir = Number(btn.dataset.dir);
          swapItems(idx, idx + dir);
        });
      });

      // Desktop HTML5 Drag & Drop + Click-to-Swap
      container.querySelectorAll('.cs-item').forEach((row) => {
        const idx = Number(row.dataset.idx);

        row.addEventListener('dragstart', (e) => {
          dragSourceIndex = idx;
          row.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(idx));
        });

        row.addEventListener('dragover', (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dragSourceIndex !== null && dragSourceIndex !== idx) {
            row.classList.add('drag-over');
          }
        });

        row.addEventListener('dragleave', () => {
          row.classList.remove('drag-over');
        });

        row.addEventListener('drop', (e) => {
          e.preventDefault();
          row.classList.remove('drag-over');
          const from = dragSourceIndex !== null ? dragSourceIndex : Number(e.dataTransfer.getData('text/plain'));
          dragSourceIndex = null;
          if (!Number.isNaN(from) && from !== idx) {
            moveItem(from, idx);
          }
        });

        row.addEventListener('dragend', () => {
          dragSourceIndex = null;
          container.querySelectorAll('.cs-item').forEach((r) => {
            r.classList.remove('dragging', 'drag-over');
          });
        });

        row.addEventListener('click', () => {
          if (selectedIndex === null) {
            selectedIndex = idx;
            render();
          } else if (selectedIndex === idx) {
            selectedIndex = null;
            render();
          } else {
            swapItems(selectedIndex, idx);
          }
        });
      });

      // Mobile Touch Drag via Grip Handle
      setupTouchDrag(listEl);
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

  render();
  return () => {};
}
