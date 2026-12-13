import { initFirebase, createRoom, lookupRoom, subscribeRoom, updateRoomState } from '../firebase.js';
import { shareResult } from '../share.js';
import { OVERBID_PROMPTS, pickRandomDeck, formatPromptValue } from '../data/overbid-prompts.js';

const TOTAL_ROUNDS = 5;

function scoreRound(players, bids, answer) {
  // players: [{ id, name, score }], bids: { [playerId]: number }
  const entries = players.map((p) => ({
    id: p.id,
    name: p.name,
    bid: Number(bids[p.id])
  }));

  const valid = entries
    .filter((e) => !Number.isNaN(e.bid) && e.bid <= answer)
    .sort((a, b) => b.bid - a.bid); // Highest valid bid first

  const highestValidBid = valid.length > 0 ? valid[0].bid : null;
  const lowestValidBid = valid.length > 0 ? valid[valid.length - 1].bid : null;
  // Eliminate lowest valid bidder only when 3+ players submitted valid, non-identical bids
  const applySharkRule = valid.length >= 3 && highestValidBid !== lowestValidBid;

  const outcomes = {};
  entries.forEach((e) => {
    if (Number.isNaN(e.bid) || e.bid > answer) {
      outcomes[e.id] = { bid: e.bid, status: 'BUST', points: 0, label: 'BUST (Over)' };
    } else if (applySharkRule && e.bid === lowestValidBid) {
      outcomes[e.id] = { bid: e.bid, status: 'LOW', points: 0, label: 'TOO LOW' };
    } else if (e.bid === highestValidBid) {
      outcomes[e.id] = { bid: e.bid, status: 'WIN', points: 2, label: 'WINNER (+2)' };
    } else {
      outcomes[e.id] = { bid: e.bid, status: 'SAFE', points: 1, label: 'SAFE (+1)' };
    }
  });

  return outcomes;
}

export async function mount(container, { room: initialRoomCode, onExit, onToast }) {
  let unsubscribe = null;
  let myUid = null;
  let roomCode = initialRoomCode || null;
  let roomData = null;

  // Local Pass & Play state
  let localState = null;

  const fb = await initFirebase().catch(() => null);
  if (fb) myUid = fb.uid;

  function cleanup() {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  }

  // --- ONLINE FIREBASE SYNC ---
  function attachRoomListener(code) {
    cleanup();
    roomCode = code;
    unsubscribe = subscribeRoom(code, (data) => {
      roomData = data;
      renderOnline();
    });
  }

  async function handleCreateOnline(playerName) {
    try {
      const deckIds = pickRandomDeck(TOTAL_ROUNDS).map((p) => p.id);
      const { code, uid } = await createRoom('overbid', {
        round: 0,
        phase: 'lobby', // 'lobby' | 'bidding' | 'reveal' | 'final'
        deckIds,
        players: [{ id: uid, name: playerName, score: 0 }],
        bids: {},
        lastOutcomes: null
      });
      myUid = uid;
      const url = new URL(window.location.href);
      url.searchParams.set('game', 'overbid');
      url.searchParams.set('room', code);
      history.replaceState({}, '', url);
      attachRoomListener(code);
    } catch (err) {
      if (onToast) onToast(err.message || 'Could not create online room.');
    }
  }

  async function handleJoinExisting(code, playerName) {
    const existing = await lookupRoom(code);
    if (!existing || existing.gameType !== 'overbid') {
      if (onToast) onToast('Overbid room not found.');
      return;
    }
    const players = existing.state.players || [];
    if (!players.some((p) => p.id === myUid)) {
      if (existing.state.phase !== 'lobby') {
        if (onToast) onToast('Game already in progress.');
        return;
      }
      await updateRoomState(code, {
        'state.players': [...players, { id: myUid, name: playerName, score: 0 }]
      });
    }
    attachRoomListener(code);
  }

  // --- RENDER: MODE SELECTOR ---
  function renderSetup() {
    container.innerHTML = `
      <div class="ob-wrapper">
        <div class="ob-header">
          <button id="ob-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <span class="ob-tag">BLIND AUCTION</span>
        </div>

        <div class="ob-card">
          <h2>Overbid</h2>
          <p class="ob-sub">Bid closest to the real answer without going over. With 3+ valid bids, the <strong>lowest bidder also busts</strong>.</p>

          <div class="ob-field">
            <label>Your Nickname</label>
            <input type="text" id="ob-nick" maxlength="14" placeholder="Enter your name" />
          </div>

          <div class="ob-mode-grid">
            <div class="ob-mode-box">
              <h4>Online Room</h4>
              <p>Play live on separate phones via 4-letter room code.</p>
              <button id="ob-host-online" class="btn-primary" style="width:100%;">Create Online Room</button>
            </div>

            <div class="ob-mode-box">
              <h4>Pass & Play</h4>
              <p>3–6 players sharing one phone around the table.</p>
              <button id="ob-start-local" class="btn-secondary" style="width:100%;">Setup Pass & Play</button>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#ob-back').addEventListener('click', onExit);

    container.querySelector('#ob-host-online').addEventListener('click', () => {
      const name = container.querySelector('#ob-nick').value.trim() || 'Host';
      handleCreateOnline(name);
    });

    container.querySelector('#ob-start-local').addEventListener('click', () => {
      const first = container.querySelector('#ob-nick').value.trim() || 'Player 1';
      renderLocalSetup([first, 'Player 2', 'Player 3']);
    });
  }

  // --- PASS & PLAY SETUP & ENGINE ---
  function renderLocalSetup(names) {
    container.innerHTML = `
      <div class="ob-wrapper">
        <div class="ob-header">
          <button id="ob-local-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Back</button>
          <span class="ob-tag">PASS & PLAY</span>
        </div>

        <div class="ob-card">
          <h3>Players (3–6 Recommended)</h3>
          <div id="ob-player-inputs" class="ob-stack">
            ${names.map((n, i) => `
              <div class="ob-player-row">
                <input type="text" class="ob-p-input" data-idx="${i}" value="${n}" maxlength="14" />
                ${names.length > 2 ? `<button class="ob-del-p" data-idx="${i}">✕</button>` : ''}
              </div>
            `).join('')}
          </div>

          <div class="ob-row-actions">
            ${names.length < 6 ? `<button id="ob-add-p" class="btn-secondary">+ Add Player</button>` : ''}
            <button id="ob-launch-local" class="btn-primary" style="flex:1;">Start Match</button>
          </div>
        </div>
      </div>
    `;

    const syncInputs = () =>
      Array.from(container.querySelectorAll('.ob-p-input')).map((inp, i) => inp.value.trim() || `Player ${i + 1}`);

    container.querySelector('#ob-local-back').addEventListener('click', renderSetup);
    container.querySelectorAll('.ob-del-p').forEach((btn) => {
      btn.addEventListener('click', () => {
        const current = syncInputs();
        current.splice(Number(btn.dataset.idx), 1);
        renderLocalSetup(current);
      });
    });

    const addBtn = container.querySelector('#ob-add-p');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        const current = syncInputs();
        renderLocalSetup([...current, `Player ${current.length + 1}`]);
      });
    }

    container.querySelector('#ob-launch-local').addEventListener('click', () => {
      const finalNames = syncInputs();
      localState = {
        round: 0,
        phase: 'handoff', // 'handoff' | 'input' | 'reveal' | 'final'
        turnIndex: 0,
        deck: pickRandomDeck(TOTAL_ROUNDS),
        players: finalNames.map((name, idx) => ({ id: `p_${idx}`, name, score: 0 })),
        bids: {},
        lastOutcomes: null
      };
      renderLocalGame();
    });
  }

  function renderLocalGame() {
    const s = localState;
    const prompt = s.deck[s.round];

    if (s.phase === 'final') {
      const sorted = [...s.players].sort((a, b) => b.score - a.score);
      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-card" style="text-align:center;">
            <span class="ob-tag">FINAL STANDINGS</span>
            <h2 style="margin:10px 0;">🏆 ${sorted[0].name} Wins!</h2>
            <div class="ob-scoreboard">
              ${sorted.map((p, idx) => `
                <div class="ob-score-row ${idx === 0 ? 'leader' : ''}">
                  <span>#${idx + 1} ${p.name}</span>
                  <strong>${p.score} pts</strong>
                </div>
              `).join('')}
            </div>
            <div class="ob-row-actions" style="margin-top:16px;">
              <button id="ob-share-local" class="btn-primary" style="flex:1;">Share Winner</button>
              <button id="ob-done-local" class="btn-secondary">Hub</button>
            </div>
          </div>
        </div>
      `;
      container.querySelector('#ob-share-local').addEventListener('click', () => {
        const lines = sorted.map((p, i) => `${i + 1}. ${p.name}: ${p.score} pts`).join('\n');
        shareResult({ title: 'Overbid Match Results', text: lines, gameId: 'overbid', onToast });
      });
      container.querySelector('#ob-done-local').addEventListener('click', onExit);
      return;
    }

    if (s.phase === 'handoff') {
      const activePlayer = s.players[s.turnIndex];
      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-header">
            <button id="ob-quit" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Exit</button>
            <span>Round ${s.round + 1} of ${TOTAL_ROUNDS}</span>
          </div>
          <div class="ob-card" style="text-align:center;padding:32px 20px;">
            <p class="ob-sub">Pass the device to</p>
            <h2 style="font-size:1.7rem;margin:8px 0 20px;">${activePlayer.name}</h2>
            <button id="ob-reveal-input" class="btn-primary" style="width:100%;">I'm ${activePlayer.name} — Enter Secret Bid</button>
          </div>
        </div>
      `;
      container.querySelector('#ob-quit').addEventListener('click', onExit);
      container.querySelector('#ob-reveal-input').addEventListener('click', () => {
        s.phase = 'input';
        renderLocalGame();
      });
      return;
    }

    if (s.phase === 'input') {
      const activePlayer = s.players[s.turnIndex];
      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-header">
            <span>Round ${s.round + 1} / ${TOTAL_ROUNDS}</span>
            <strong>${activePlayer.name}'s Turn</strong>
          </div>
          <div class="ob-card">
            <div class="ob-prompt">${prompt.question}</div>
            <div class="ob-field">
              <label>Your Secret Bid (${prompt.unit})</label>
              <input type="number" id="ob-bid-val" inputmode="decimal" placeholder="0" autofocus />
            </div>
            <button id="ob-lock-bid" class="btn-primary" style="width:100%;">Lock In Bid</button>
          </div>
        </div>
      `;
      container.querySelector('#ob-lock-bid').addEventListener('click', () => {
        const raw = container.querySelector('#ob-bid-val').value;
        if (raw === '' || Number(raw) < 0) {
          if (onToast) onToast('Enter a valid non-negative number.');
          return;
        }
        s.bids[activePlayer.id] = Number(raw);
        if (s.turnIndex + 1 < s.players.length) {
          s.turnIndex += 1;
          s.phase = 'handoff';
        } else {
          s.lastOutcomes = scoreRound(s.players, s.bids, prompt.answer);
          s.players.forEach((p) => { p.score += s.lastOutcomes[p.id].points; });
          s.phase = 'reveal';
        }
        renderLocalGame();
      });
      return;
    }

    if (s.phase === 'reveal') {
      const sortedPlayers = [...s.players].sort((a, b) => b.score - a.score);
      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-header">
            <span>Round ${s.round + 1} / ${TOTAL_ROUNDS}</span>
            <span class="ob-tag">REVEAL</span>
          </div>
          <div class="ob-card">
            <div class="ob-answer-box">
              <div class="ob-sub">ACTUAL ANSWER</div>
              <div class="ob-answer-num">${formatPromptValue(prompt.answer, prompt)}</div>
              <div class="ob-note">${prompt.note}</div>
            </div>

            <div class="ob-scoreboard">
              ${sortedPlayers.map((p) => {
                const out = s.lastOutcomes[p.id];
                return `
                  <div class="ob-score-row status-${out.status.toLowerCase()}">
                    <div>
                      <strong>${p.name}</strong>
                      <div style="font-size:0.8rem;color:var(--text-muted);">Bid: ${formatPromptValue(out.bid, prompt)}</div>
                    </div>
                    <div style="text-align:right;">
                      <span class="ob-outcome-badge">${out.label}</span>
                      <div style="font-size:0.8rem;margin-top:2px;">Total: ${p.score}</div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>

            <button id="ob-next-round" class="btn-primary" style="width:100%;margin-top:12px;">
              ${s.round + 1 < TOTAL_ROUNDS ? 'Next Round →' : 'See Final Podium'}
            </button>
          </div>
        </div>
      `;
      container.querySelector('#ob-next-round').addEventListener('click', () => {
        if (s.round + 1 < TOTAL_ROUNDS) {
          s.round += 1;
          s.turnIndex = 0;
          s.bids = {};
          s.lastOutcomes = null;
          s.phase = 'handoff';
        } else {
          s.phase = 'final';
        }
        renderLocalGame();
      });
    }
  }

  // --- ONLINE ROOM RENDERER ---
  function renderOnline() {
    if (!roomData) return;
    const s = roomData.state;
    const isHost = roomData.hostUid === myUid;
    const amInRoom = s.players.some((p) => p.id === myUid);

    if (!amInRoom) {
      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-card">
            <h3>Join Room ${roomCode}</h3>
            <div class="ob-field">
              <label>Your Nickname</label>
              <input type="text" id="ob-join-name" maxlength="14" placeholder="Enter name" />
            </div>
            <button id="ob-confirm-join" class="btn-primary" style="width:100%;">Join Lobby</button>
          </div>
        </div>
      `;
      container.querySelector('#ob-confirm-join').addEventListener('click', () => {
        const name = container.querySelector('#ob-join-name').value.trim() || 'Player';
        handleJoinExisting(roomCode, name);
      });
      return;
    }

    if (s.phase === 'lobby') {
      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-header">
            <button id="ob-leave" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Leave</button>
            <span class="ob-tag">ROOM: ${roomCode}</span>
          </div>
          <div class="ob-card" style="text-align:center;">
            <p class="ob-sub">Share this code with friends</p>
            <div class="ob-code-banner">${roomCode}</div>
            <button id="ob-copy-link" class="btn-secondary" style="margin-bottom:16px;">Copy Invite Link</button>

            <div class="ob-scoreboard">
              ${s.players.map((p) => `
                <div class="ob-score-row">
                  <span>${p.name} ${p.id === roomData.hostUid ? '👑' : ''}</span>
                  <span style="color:var(--success);font-size:0.8rem;">Ready</span>
                </div>
              `).join('')}
            </div>

            ${isHost
              ? `<button id="ob-host-start" class="btn-primary" style="width:100%;margin-top:14px;">Start Game (${s.players.length} Players)</button>`
              : `<p class="ob-sub" style="margin-top:14px;">Waiting for host to start...</p>`
            }
          </div>
        </div>
      `;
      container.querySelector('#ob-leave').addEventListener('click', onExit);
      container.querySelector('#ob-copy-link').addEventListener('click', async () => {
        await navigator.clipboard.writeText(`${window.location.origin}/?game=overbid&room=${roomCode}`);
        if (onToast) onToast('Invite link copied!');
      });
      if (isHost) {
        container.querySelector('#ob-host-start').addEventListener('click', () => {
          updateRoomState(roomCode, { 'state.phase': 'bidding', 'state.bids': {} });
        });
      }
      return;
    }

    const prompt = OVERBID_PROMPTS.find((p) => p.id === s.deckIds[s.round]) || OVERBID_PROMPTS[0];

    if (s.phase === 'bidding') {
      const myBid = s.bids?.[myUid];
      const submittedCount = Object.keys(s.bids || {}).length;
      const allSubmitted = submittedCount >= s.players.length;

      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-header">
            <span>Room ${roomCode}</span>
            <span>Round ${s.round + 1} / ${TOTAL_ROUNDS}</span>
          </div>
          <div class="ob-card">
            <div class="ob-prompt">${prompt.question}</div>
            ${myBid === undefined ? `
              <div class="ob-field">
                <label>Your Secret Bid (${prompt.unit})</label>
                <input type="number" id="ob-online-bid" inputmode="decimal" placeholder="0" />
              </div>
              <button id="ob-submit-online-bid" class="btn-primary" style="width:100%;">Lock In Bid</button>
            ` : `
              <div class="ob-answer-box">
                <div class="ob-sub">YOUR LOCKED BID</div>
                <div class="ob-answer-num">${formatPromptValue(myBid, prompt)}</div>
                <div class="ob-note">Waiting for others (${submittedCount}/${s.players.length} locked)...</div>
              </div>
            `}
            ${isHost && submittedCount > 0 ? `
              <button id="ob-force-reveal" class="btn-secondary" style="width:100%;margin-top:12px;">
                ${allSubmitted ? 'Reveal Results →' : `Force Reveal (${submittedCount}/${s.players.length})`}
              </button>
            ` : ''}
          </div>
        </div>
      `;

      const subBtn = container.querySelector('#ob-submit-online-bid');
      if (subBtn) {
        subBtn.addEventListener('click', () => {
          const val = container.querySelector('#ob-online-bid').value;
          if (val === '' || Number(val) < 0) return;
          updateRoomState(roomCode, { [`state.bids.${myUid}`]: Number(val) });
        });
      }

      const revBtn = container.querySelector('#ob-force-reveal');
      if (revBtn) {
        revBtn.addEventListener('click', () => {
          const outcomes = scoreRound(s.players, s.bids || {}, prompt.answer);
          const updatedPlayers = s.players.map((p) => ({
            ...p,
            score: p.score + (outcomes[p.id]?.points || 0)
          }));
          updateRoomState(roomCode, {
            'state.players': updatedPlayers,
            'state.lastOutcomes': outcomes,
            'state.phase': 'reveal'
          });
        });
      }
      return;
    }

    if (s.phase === 'reveal') {
      const sorted = [...s.players].sort((a, b) => b.score - a.score);
      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-header">
            <span>Round ${s.round + 1} / ${TOTAL_ROUNDS}</span>
            <span class="ob-tag">REVEAL</span>
          </div>
          <div class="ob-card">
            <div class="ob-answer-box">
              <div class="ob-sub">ACTUAL ANSWER</div>
              <div class="ob-answer-num">${formatPromptValue(prompt.answer, prompt)}</div>
              <div class="ob-note">${prompt.note}</div>
            </div>
            <div class="ob-scoreboard">
              ${sorted.map((p) => {
                const out = s.lastOutcomes?.[p.id] || { bid: 0, status: 'BUST', label: 'NO BID' };
                return `
                  <div class="ob-score-row status-${out.status.toLowerCase()}">
                    <div>
                      <strong>${p.name}</strong>
                      <div style="font-size:0.8rem;color:var(--text-muted);">Bid: ${formatPromptValue(out.bid, prompt)}</div>
                    </div>
                    <div style="text-align:right;">
                      <span class="ob-outcome-badge">${out.label}</span>
                      <div style="font-size:0.8rem;margin-top:2px;">Total: ${p.score}</div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
            ${isHost ? `
              <button id="ob-online-next" class="btn-primary" style="width:100%;margin-top:12px;">
                ${s.round + 1 < TOTAL_ROUNDS ? 'Next Round →' : 'Final Standings'}
              </button>
            ` : `<p class="ob-sub" style="text-align:center;margin-top:12px;">Waiting for host...</p>`}
          </div>
        </div>
      `;
      if (isHost) {
        container.querySelector('#ob-online-next').addEventListener('click', () => {
          if (s.round + 1 < TOTAL_ROUNDS) {
            updateRoomState(roomCode, {
              'state.round': s.round + 1,
              'state.bids': {},
              'state.lastOutcomes': null,
              'state.phase': 'bidding'
            });
          } else {
            updateRoomState(roomCode, { 'state.phase': 'final' });
          }
        });
      }
      return;
    }

    if (s.phase === 'final') {
      const sorted = [...s.players].sort((a, b) => b.score - a.score);
      container.innerHTML = `
        <div class="ob-wrapper">
          <div class="ob-card" style="text-align:center;">
            <span class="ob-tag">FINAL STANDINGS</span>
            <h2 style="margin:10px 0;">🏆 ${sorted[0].name} Wins!</h2>
            <div class="ob-scoreboard">
              ${sorted.map((p, idx) => `
                <div class="ob-score-row ${idx === 0 ? 'leader' : ''}">
                  <span>#${idx + 1} ${p.name}</span>
                  <strong>${p.score} pts</strong>
                </div>
              `).join('')}
            </div>
            <button id="ob-online-exit" class="btn-primary" style="width:100%;margin-top:16px;">Back to Hub</button>
          </div>
        </div>
      `;
      container.querySelector('#ob-online-exit').addEventListener('click', onExit);
    }
  }

  // Entry Point
  if (roomCode) {
    const existing = await lookupRoom(roomCode).catch(() => null);
    if (existing) {
      roomData = existing;
      attachRoomListener(roomCode);
      renderOnline();
    } else {
      renderSetup();
    }
  } else {
    renderSetup();
  }

  return cleanup;
}
