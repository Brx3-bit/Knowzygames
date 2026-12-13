import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { initFirebase, createRoom, lookupRoom, subscribeRoom, updateRoomState } from '../firebase.js';
import { shareResult } from '../share.js';

const GRID_SIZE = 5;
const TOTAL_TILES = 25;
const SAFE_COUNT = 8;
const MINE_COUNT = 3;
const MAX_TURNS = 4;

function generateBoard(seedStr) {
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }

  const deck = [
    ...Array(SAFE_COUNT).fill('safe'),
    ...Array(MINE_COUNT).fill('mine'),
    ...Array(TOTAL_TILES - SAFE_COUNT - MINE_COUNT).fill('neutral')
  ];

  for (let i = deck.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function getLineIndices(type, index) {
  const indices = [];
  for (let i = 0; i < GRID_SIZE; i++) {
    indices.push(type === 'row' ? index * GRID_SIZE + i : i * GRID_SIZE + index);
  }
  return indices;
}

function evaluateLine(board, revealed, type, index) {
  const indices = getLineIndices(type, index);
  let unrevealedSafe = 0;
  let unrevealedMines = 0;
  indices.forEach((idx) => {
    if (!revealed[idx]) {
      if (board[idx] === 'safe') unrevealedSafe++;
      if (board[idx] === 'mine') unrevealedMines++;
    }
  });
  return {
    type,
    index,
    label: `${type === 'row' ? 'Row' : 'Col'} ${index + 1}`,
    safe: unrevealedSafe,
    mines: unrevealedMines
  };
}

function pickBestAiClue(board, revealed, pastClues) {
  const usedKeys = new Set(pastClues.map((c) => `${c.type}-${c.index}`));
  const candidates = [];

  for (let i = 0; i < GRID_SIZE; i++) {
    ['row', 'col'].forEach((type) => {
      if (!usedKeys.has(`${type}-${i}`)) {
        const stats = evaluateLine(board, revealed, type, i);
        if (stats.safe > 0) {
          const score = stats.safe * 10 - stats.mines * 6;
          candidates.push({ ...stats, score });
        }
      }
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length > 0) {
    const { score, ...clue } = candidates[0];
    return clue;
  }
  return evaluateLine(board, revealed, 'row', 0);
}

export async function mount(container, { room: initialRoomCode, onExit, onToast, onDailyComplete }) {
  let unsubscribe = null;
  let myUid = null;
  let roomCode = initialRoomCode || null;
  let roomData = null;

  const fb = await initFirebase().catch(() => null);
  if (fb) myUid = fb.uid;

  function cleanup() {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  }

  // --- SOLO DAILY ENGINE ---
  function startSoloDaily() {
    cleanup();
    const dateKey = getTodayKey();
    let dayHash = 0;
    for (let i = 0; i < dateKey.length; i++) dayHash = (dayHash * 31 + dateKey.charCodeAt(i)) >>> 0;
    const dayNumber = (dayHash % 999) + 1;

    const savedAll = getGameData('signalnoise') || {};
    if (!savedAll[dateKey]) {
      const board = generateBoard(`sn_${dateKey}`);
      const revealed = Array(TOTAL_TILES).fill(false);
      const firstClue = pickBestAiClue(board, revealed, []);
      savedAll[dateKey] = {
        board,
        revealed,
        clues: [firstClue],
        picksThisTurn: 0,
        status: 'playing'
      };
      setGameData('signalnoise', savedAll);
    }

    let state = savedAll[dateKey];

    function persist() {
      savedAll[dateKey] = state;
      setGameData('signalnoise', savedAll);
    }

    function countFoundSafe() {
      return state.board.reduce((acc, val, idx) => acc + (val === 'safe' && state.revealed[idx] ? 1 : 0), 0);
    }

    function advanceTurn() {
      if (state.status !== 'playing') return;
      if (state.clues.length >= MAX_TURNS) {
        state.status = 'lost';
        markDailyComplete('signalnoise', dateKey);
        if (onDailyComplete) onDailyComplete();
      } else {
        const nextClue = pickBestAiClue(state.board, state.revealed, state.clues);
        state.clues.push(nextClue);
        state.picksThisTurn = 0;
      }
      persist();
      renderSolo();
    }

    function handleTileTap(idx) {
      if (state.status !== 'playing' || state.revealed[idx]) return;
      state.revealed[idx] = true;
      state.picksThisTurn += 1;

      const tile = state.board[idx];
      if (tile === 'mine') {
        state.status = 'lost';
        markDailyComplete('signalnoise', dateKey);
        if (onDailyComplete) onDailyComplete();
      } else if (countFoundSafe() === SAFE_COUNT) {
        state.status = 'won';
        markDailyComplete('signalnoise', dateKey);
        if (onDailyComplete) onDailyComplete();
      } else if (tile === 'neutral') {
        if (state.clues.length >= MAX_TURNS) {
          state.status = 'lost';
          markDailyComplete('signalnoise', dateKey);
          if (onDailyComplete) onDailyComplete();
        } else {
          if (onToast) onToast('Static hit! New transmission incoming...');
          const nextClue = pickBestAiClue(state.board, state.revealed, state.clues);
          state.clues.push(nextClue);
          state.picksThisTurn = 0;
        }
      }

      persist();
      renderSolo();
    }

    function renderSolo() {
      const isOver = state.status !== 'playing';
      const activeClue = state.clues[state.clues.length - 1];
      const highlightedSet = new Set(
        !isOver && activeClue ? getLineIndices(activeClue.type, activeClue.index) : []
      );
      const foundSafe = countFoundSafe();

      container.innerHTML = `
        <div class="sn-wrapper">
          <div class="sn-header">
            <button id="sn-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
            <span>Daily #${dayNumber}</span>
            <span>Signals: <strong>${foundSafe} / ${SAFE_COUNT}</strong></span>
          </div>

          <div class="sn-clue-card">
            ${!isOver ? `
              <div class="sn-turn-pill">TRANSMISSION ${state.clues.length} OF ${MAX_TURNS}</div>
              <div class="sn-clue-main">
                <strong>${activeClue.label}</strong>: 
                <span class="sn-safe-txt">${activeClue.safe} Safe</span> · 
                <span class="sn-mine-txt">${activeClue.mines} Mine${activeClue.mines === 1 ? '' : 's'}</span>
              </div>
              <div class="sn-sub">Tap tiles to extract all 8 Signals. Hitting Static ends your turn; hitting a Mine ends the game.</div>
            ` : `
              <div class="sn-clue-main">
                ${state.status === 'won' ? '🎉 All 8 Signals Extracted!' : '💥 Signal Lost! Full Grid Revealed'}
              </div>
              <div class="sn-sub">Found ${foundSafe}/${SAFE_COUNT} safe signals across ${state.clues.length} transmissions.</div>
            `}
          </div>

          <div class="sn-grid">
            ${state.board.map((type, idx) => {
              const show = isOver || state.revealed[idx];
              const isLit = highlightedSet.has(idx);
              let icon = '';
              let cls = 'sn-tile';
              if (isLit) cls += ' highlighted';
              if (show) {
                cls += ` revealed type-${type}`;
                if (type === 'safe') icon = '📡';
                else if (type === 'mine') icon = '💥';
                else icon = '·';
              }
              return `<button class="${cls}" data-idx="${idx}" ${show ? 'disabled' : ''}>${icon}</button>`;
            }).join('')}
          </div>

          ${!isOver ? `
            <button id="sn-end-turn" class="btn-secondary" style="width:100%;">
              End Turn & Request Next Transmission (${MAX_TURNS - state.clues.length} left)
            </button>
          ` : `
            <div class="sn-end-actions">
              <button id="sn-share" class="btn-primary" style="flex:1;">Share Grid</button>
              <button id="sn-coop-switch" class="btn-secondary">2P Co-Op Mode</button>
            </div>
          `}
        </div>
      `;

      container.querySelector('#sn-back').addEventListener('click', onExit);

      if (!isOver) {
        container.querySelector('#sn-end-turn').addEventListener('click', advanceTurn);
        container.querySelectorAll('.sn-tile').forEach((btn) => {
          btn.addEventListener('click', () => handleTileTap(Number(btn.dataset.idx)));
        });
      } else {
        container.querySelector('#sn-share').addEventListener('click', () => {
          const score = state.status === 'won' ? `${state.clues.length}/${MAX_TURNS} turns` : `X/${MAX_TURNS}`;
          const gridEmojis = [];
          for (let r = 0; r < GRID_SIZE; r++) {
            let rowStr = '';
            for (let c = 0; c < GRID_SIZE; c++) {
              const idx = r * GRID_SIZE + c;
              if (!state.revealed[idx]) rowStr += '⬛';
              else if (state.board[idx] === 'safe') rowStr += '🟩';
              else if (state.board[idx] === 'mine') rowStr += '🟥';
              else rowStr += '⬜';
            }
            gridEmojis.push(rowStr);
          }
          shareResult({
            title: `Signal & Noise #${dayNumber}`,
            text: `Signal & Noise #${dayNumber} — ${score}\n${gridEmojis.join('\n')}`,
            gameId: 'signalnoise',
            onToast
          });
        });
        container.querySelector('#sn-coop-switch').addEventListener('click', renderModeMenu);
      }
    }

    renderSolo();
  }

  // --- 2-PLAYER ONLINE CO-OP ENGINE ---
  function attachCoopRoom(code) {
    cleanup();
    roomCode = code;
    unsubscribe = subscribeRoom(code, (data) => {
      roomData = data;
      renderCoop();
    });
  }

  async function createCoopMatch() {
    try {
      const seed = `${Date.now()}_${Math.random()}`;
      const board = generateBoard(seed);
      const { code, uid } = await createRoom('signalnoise', {
        board,
        revealed: Array(TOTAL_TILES).fill(false),
        broadcasterUid: uid,
        defuserUid: null,
        turn: 1,
        phase: 'lobby',
        activeClue: null,
        usedLines: []
      });
      myUid = uid;
      const url = new URL(window.location.href);
      url.searchParams.set('game', 'signalnoise');
      url.searchParams.set('room', code);
      history.replaceState({}, '', url);
      attachCoopRoom(code);
    } catch (err) {
      if (onToast) onToast(err.message || 'Firebase room unavailable.');
    }
  }

  async function renderCoop() {
    if (!roomData) return;
    const s = roomData.state;

    if (!s.defuserUid && myUid && myUid !== s.broadcasterUid && s.phase === 'lobby') {
      await updateRoomState(roomCode, {
        'state.defuserUid': myUid,
        'state.phase': 'clue'
      });
      return;
    }

    const isBroadcaster = myUid === s.broadcasterUid;
    const isDefuser = myUid === s.defuserUid;

    if (s.phase === 'lobby') {
      container.innerHTML = `
        <div class="sn-wrapper">
          <div class="sn-header">
            <button id="sn-coop-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Exit</button>
            <span>2P CO-OP LOBBY</span>
          </div>
          <div class="sn-clue-card" style="text-align:center;padding:24px;">
            <div class="sn-sub">Send this room link to your partner (Defuser)</div>
            <div style="font-size:2rem;font-weight:900;letter-spacing:0.2em;margin:12px 0;">${roomCode}</div>
            <button id="sn-copy-coop" class="btn-primary">Copy 2P Invite Link</button>
          </div>
        </div>
      `;
      container.querySelector('#sn-coop-back').addEventListener('click', onExit);
      container.querySelector('#sn-copy-coop').addEventListener('click', async () => {
        await navigator.clipboard.writeText(`${window.location.origin}/?game=signalnoise&room=${roomCode}`);
        if (onToast) onToast('Co-op link copied!');
      });
      return;
    }

    const foundSafe = s.board.reduce((acc, val, idx) => acc + (val === 'safe' && s.revealed[idx] ? 1 : 0), 0);
    const isOver = s.phase === 'won' || s.phase === 'lost';
    const highlightedSet = new Set(
      !isOver && s.activeClue ? getLineIndices(s.activeClue.type, s.activeClue.index) : []
    );

    container.innerHTML = `
      <div class="sn-wrapper">
        <div class="sn-header">
          <button id="sn-coop-exit" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <span>Role: <strong>${isBroadcaster ? 'BROADCASTER' : isDefuser ? 'DEFUSER' : 'SPECTATOR'}</strong></span>
          <span>Signals: <strong>${foundSafe}/${SAFE_COUNT}</strong></span>
        </div>

        <div class="sn-clue-card">
          <div class="sn-turn-pill">TURN ${s.turn} / ${MAX_TURNS}</div>
          ${isOver ? `
            <div class="sn-clue-main">${s.phase === 'won' ? '🎉 Mission Accomplished!' : '💥 Signal Compromised!'}</div>
          ` : s.phase === 'clue' ? `
            <div class="sn-clue-main">
              ${isBroadcaster ? 'Select a Row or Column below to transmit its clue.' : 'Waiting for Broadcaster to transmit a line...'}
            </div>
          ` : `
            <div class="sn-clue-main">
              <strong>${s.activeClue.label}</strong>: 
              <span class="sn-safe-txt">${s.activeClue.safe} Safe</span> · 
              <span class="sn-mine-txt">${s.activeClue.mines} Mine${s.activeClue.mines === 1 ? '' : 's'}</span>
            </div>
            <div class="sn-sub">${isDefuser ? 'Tap tiles to uncover Safe Signals!' : 'Defuser is scanning tiles...'}</div>
          `}
        </div>

        ${isBroadcaster && s.phase === 'clue' ? `
          <div class="sn-line-picker">
            ${[0, 1, 2, 3, 4].map((i) => `
              <button class="sn-line-btn" data-type="row" data-idx="${i}">Row ${i + 1}</button>
            `).join('')}
            ${[0, 1, 2, 3, 4].map((i) => `
              <button class="sn-line-btn" data-type="col" data-idx="${i}">Col ${i + 1}</button>
            `).join('')}
          </div>
        ` : ''}

        <div class="sn-grid">
          ${s.board.map((type, idx) => {
            const show = isOver || isBroadcaster || s.revealed[idx];
            const isLit = highlightedSet.has(idx);
            let cls = 'sn-tile';
            if (isLit) cls += ' highlighted';
            if (show) cls += ` revealed type-${type}`;
            if (isBroadcaster && !s.revealed[idx] && !isOver) cls += ' unrevealed-peek';
            const icon = show ? (type === 'safe' ? '📡' : type === 'mine' ? '💥' : '·') : '';
            const canClick = isDefuser && s.phase === 'guess' && !s.revealed[idx];
            return `<button class="${cls}" data-idx="${idx}" ${!canClick ? 'disabled' : ''}>${icon}</button>`;
          }).join('')}
        </div>

        ${isDefuser && s.phase === 'guess' ? `
          <button id="sn-coop-pass" class="btn-secondary" style="width:100%;">
            End Turn → Request Next Clue
          </button>
        ` : ''}
      </div>
    `;

    container.querySelector('#sn-coop-exit').addEventListener('click', onExit);

    container.querySelectorAll('.sn-line-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.type;
        const index = Number(btn.dataset.idx);
        const clue = evaluateLine(s.board, s.revealed, type, index);
        updateRoomState(roomCode, {
          'state.activeClue': clue,
          'state.phase': 'guess'
        });
      });
    });

    container.querySelectorAll('.sn-tile').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const nextRevealed = [...s.revealed];
        nextRevealed[idx] = true;
        const tile = s.board[idx];
        const nextSafe = s.board.reduce((acc, v, i) => acc + (v === 'safe' && nextRevealed[i] ? 1 : 0), 0);

        if (tile === 'mine') {
          updateRoomState(roomCode, { 'state.revealed': nextRevealed, 'state.phase': 'lost' });
        } else if (nextSafe === SAFE_COUNT) {
          updateRoomState(roomCode, { 'state.revealed': nextRevealed, 'state.phase': 'won' });
        } else if (tile === 'neutral') {
          if (s.turn >= MAX_TURNS) {
            updateRoomState(roomCode, { 'state.revealed': nextRevealed, 'state.phase': 'lost' });
          } else {
            updateRoomState(roomCode, {
              'state.revealed': nextRevealed,
              'state.turn': s.turn + 1,
              'state.activeClue': null,
              'state.phase': 'clue'
            });
          }
        } else {
          updateRoomState(roomCode, { 'state.revealed': nextRevealed });
        }
      });
    });

    const passBtn = container.querySelector('#sn-coop-pass');
    if (passBtn) {
      passBtn.addEventListener('click', () => {
        if (s.turn >= MAX_TURNS) {
          updateRoomState(roomCode, { 'state.phase': 'lost' });
        } else {
          updateRoomState(roomCode, {
            'state.turn': s.turn + 1,
            'state.activeClue': null,
            'state.phase': 'clue'
          });
        }
      });
    }
  }

  // --- MODE SELECTOR ---
  function renderModeMenu() {
    cleanup();
    container.innerHTML = `
      <div class="sn-wrapper">
        <div class="sn-header">
          <button id="sn-menu-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <span>GRID DEDUCTION</span>
        </div>

        <div class="ob-card">
          <h2>Signal & Noise</h2>
          <p class="ob-sub">Find all <strong>8 Safe Signals (📡)</strong> hidden in a 5×5 grid while avoiding <strong>3 Mines (💥)</strong>.</p>

          <div class="ob-mode-grid">
            <div class="ob-mode-box">
              <h4>Solo Daily</h4>
              <p>Deduce today's grid using AI Broadcaster row/column transmissions.</p>
              <button id="sn-go-solo" class="btn-primary" style="width:100%;">Play Daily</button>
            </div>

            <div class="ob-mode-box">
              <h4>2-Player Co-Op Link</h4>
              <p>One player sees the map and sends row/col clues; the other defuses.</p>
              <button id="sn-go-coop" class="btn-secondary" style="width:100%;">Create 2P Link</button>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#sn-menu-back').addEventListener('click', onExit);
    container.querySelector('#sn-go-solo').addEventListener('click', startSoloDaily);
    container.querySelector('#sn-go-coop').addEventListener('click', createCoopMatch);
  }

  // Entry Point
  if (roomCode) {
    const existing = await lookupRoom(roomCode).catch(() => null);
    if (existing && existing.gameType === 'signalnoise') {
      roomData = existing;
      attachCoopRoom(roomCode);
      renderCoop();
    } else {
      renderModeMenu();
    }
  } else {
    renderModeMenu();
  }

  return cleanup;
}
