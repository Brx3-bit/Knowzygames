import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { initFirebase, createRoom, lookupRoom, subscribeRoom, updateRoomState } from '../firebase.js';
import { shareResult } from '../share.js';

const GRID_SIZE = 5;
const TOTAL_TILES = 25;
const SAFE_COUNT = 8;
const MINE_COUNT = 3;
const MAX_TURNS = 4;

// Deterministic board generator: returns array of 25 items: 'safe' | 'mine' | 'neutral'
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
    label: `${type === 'row' ? 'Row' : 'Col'} ${index + 1}`, safe: unrevealedSafe, mines: unrevealedMines }; }  // AI Broadcaster picks the most informative unrevealed line not yet used function pickBestAiClue(board, revealed, pastClues) { const usedKeys = new Set(pastClues.map((c) => `${c.type}-${c.index}`)); const candidates = [];  for (let i = 0; i < GRID_SIZE; i++) { ['row', 'col'].forEach((type) => { if (!usedKeys.has(`${type}-${i}`)) { const stats = evaluateLine(board, revealed, type, i); if (stats.safe > 0) { // Prioritize lines with high safe count and zero mines first const score = stats.safe * 10 - stats.mines * 6; candidates.push({ ...stats, score }); } } }); }  candidates.sort((a, b) => b.score - a.score); if (candidates.length > 0) { const { score, ...clue } = candidates[0]; return clue; } // Fallback to Row 1 if all safe lines were somehow exhausted return evaluateLine(board, revealed, 'row', 0); }  export async function mount(container, { room: initialRoomCode, onExit, onToast, onDailyComplete }) { let unsubscribe = null; let myUid = null; let roomCode = initialRoomCode \vert{}\vert{} null; let roomData = null;  const fb = await initFirebase().catch(() => null); if (fb) myUid = fb.uid;  function cleanup() { if (unsubscribe) { unsubscribe(); unsubscribe = null; } }  // --- SOLO DAILY ENGINE --- function startSoloDaily() { cleanup(); const dateKey = getTodayKey(); let dayHash = 0; for (let i = 0; i < dateKey.length; i++) dayHash = (dayHash * 31 + dateKey.charCodeAt(i)) >>> 0; const dayNumber = (dayHash \% 999) + 1;  const savedAll = getGameData('signalnoise') \vert{}\vert{} {}; if (!savedAll[dateKey]) { const board = generateBoard(`sn_${dateKey}`);
      const revealed = Array(TOTAL_TILES).fill(false);
      const firstClue = pickBestAiClue(board, revealed, []);
      savedAll[dateKey] = {
        board,
        revealed,
        clues: [firstClue],
        picksThisTurn: 0,
        status: 'playing' // 'playing' | 'won' | 'lost'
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
        // Hitting neutral static ends the current transmission turn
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
            <span>Signals: <strong>${foundSafe} /${SAFE_COUNT}</strong></span>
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
            title: `Signal & Noise #${dayNumber}`, text: `Signal & Noise #${dayNumber} — ${score}\n${gridEmojis.join('\n')}`,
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
        phase: 'lobby', // 'lobby' | 'clue' | 'guess' | 'won' | 'lost'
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

    // Auto-claim Defuser seat if joining an open lobby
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
            <div style="font-size:2rem;font-weight:900;letter
