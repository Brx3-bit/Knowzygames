import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { shareResult } from '../share.js';

const FALLBACK_PUZZLE = {
  dayNumber: 1,
  title: 'Historical Map Time',
  minYear: 1500,
  maxYear: 2000,
  rounds: [
    {
      id: 'fb_map_1',
      title: 'Arrowsmith & Lewis South Asia Map',
      region: 'South Asia & Indian Subcontinent',
      clue: 'Early 19th-century regional survey before modern rail networks.',
      year: 1812,
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8b/Map_of_Hindoostan_1812.jpg/1280px-Map_of_Hindoostan_1812.jpg'
    },
    {
      id: 'fb_map_2',
      title: 'US Theater & Border Survey',
      region: 'United States',
      clue: 'Mid-19th-century American cartography around the outbreak of the Civil War.',
      year: 1861,
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/23/US_Civil_War_map.jpg/1280px-US_Civil_War_map.jpg'
    },
    {
      id: 'fb_map_3',
      title: 'Western Europe Campaign Map',
      region: 'Western Europe',
      clue: 'Mid-20th-century Allied military situation map from WWII.',
      year: 1944,
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0a/Normandy_1944_map.jpg/1280px-Normandy_1944_map.jpg'
    }
  ]
};

function getYesterdayKey(todayKey) {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function calculateRoundScore(guessYear, targetYear) {
  const yearsOff = Math.abs(Number(guessYear) - Number(targetYear));
  const score = Math.max(0, Math.min(100, Math.round(100 - yearsOff)));
  return { yearsOff, score };
}

function scoreToSquare(score) {
  if (score >= 90) return '🟩';
  if (score >= 70) return '🟨';
  if (score >= 40) return '🟧';
  return '🟥';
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

  const savedAll = getGameData('maptime') || {};
  let puzzle = null;
  let state = null;
  let guessYear = 1800;
  let zoomed = false;
  let loadingFact = false;

  async function loadDate(targetDateKey) {
    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-prompt-card">
          <div class="cs-prompt-title">Loading ${targetDateKey === todayKey ? "today's" : "yesterday's"} Map Time...</div>
          <div class="cs-instructions">Preparing 3 historical maps for ${targetDateKey}</div>
        </div>
      </div>
    `;

    try {
      const res = await fetch(`/api/maptime?date=${encodeURIComponent(targetDateKey)}`);
      if (!res.ok) throw new Error('API failed');
      const data = await res.json();
      if (!Array.isArray(data.rounds) || data.rounds.length < 1) {
        throw new Error('Invalid rounds');
      }
      puzzle = data;
    } catch {
      puzzle = { ...FALLBACK_PUZZLE, dateKey: targetDateKey };
    }

    state = savedAll[targetDateKey] || {
      roundIndex: 0,
      results: [], // { mapTitle, region, targetYear, guessYear, yearsOff, score, fact }
      pendingReveal: null, // shown right after guessing before clicking Next Round
      status: 'playing' // 'playing' | 'done'
    };

    const minY = puzzle.minYear ?? 1500;
    const maxY = puzzle.maxYear ?? 2000;
    guessYear = Math.round((minY + maxY) / 2);
    zoomed = false;
    loadingFact = false;
  }

  function persist() {
    savedAll[activeDateKey] = state;
    setGameData('maptime', savedAll);
  }

  async function fetchRegionalFact(round, year) {
    const fallbackFact = `In ${year}, ${round.region} saw regional shifts leading up to or following "${round.title}" (${round.year}).`;
    try {
      const res = await fetch('/api/maptime', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year,
          targetYear: round.year,
          region: round.region,
          mapTitle: round.title
        })
      });
      if (!res.ok) return fallbackFact;
      const data = await res.json();
      return typeof data.fact === 'string' && data.fact.trim() ? data.fact.trim() : fallbackFact;
    } catch {
      return fallbackFact;
    }
  }

  async function submitGuess() {
    if (state.status !== 'playing' || state.pendingReveal || loadingFact) return;
    const minY = puzzle.minYear ?? 1500;
    const maxY = puzzle.maxYear ?? 2000;
    const clampedYear = Math.max(minY, Math.min(maxY, Math.round(Number(guessYear) || minY)));
    const round = puzzle.rounds[state.roundIndex];
    const { yearsOff, score } = calculateRoundScore(clampedYear, round.year);

    loadingFact = true;
    render();

    const fact = await fetchRegionalFact(round, clampedYear);

    const entry = {
      mapTitle: round.title,
      region: round.region,
      targetYear: round.year,
      guessYear: clampedYear,
      yearsOff,
      score,
      fact
    };

    state.results.push(entry);
    state.pendingReveal = entry;
    loadingFact = false;
    persist();

    if (onToast) {
      onToast(`${clampedYear} vs ${round.year} (${yearsOff} yrs off) → ${score} pts`);
    }

    render();
  }

  function advanceAfterReveal() {
    if (!state.pendingReveal) return;
    state.pendingReveal = null;
    zoomed = false;

    if (state.roundIndex + 1 >= puzzle.rounds.length) {
      state.status = 'done';
      if (activeDateKey === todayKey) {
        markDailyComplete('maptime', todayKey);
        if (onDailyComplete) onDailyComplete();
      }
      const totalScore = getTotalScore();
      if (totalScore >= 240) {
        launchConfettiBurst();
      }
    } else {
      state.roundIndex += 1;
      const minY = puzzle.minYear ?? 1500;
      const maxY = puzzle.maxYear ?? 2000;
      guessYear = Math.round((minY + maxY) / 2);
    }

    persist();
    render();
  }

  function getTotalScore() {
    return state.results.reduce((sum, r) => sum + r.score, 0);
  }

  function buildShareText() {
    const maxPts = puzzle.rounds.length * 100;
    const total = getTotalScore();
    const squares = state.results.map((r) => scoreToSquare(r.score)).join('');
    const lines = state.results.map(
      (r, i) => `R${i + 1}: guessed ${r.guessYear} (actual ${r.targetYear}) → ${r.score}/${100}`
    );
    return `Knowzy Games — Map Time #${puzzle.dayNumber} (${total}/${maxPts})\n${squares}\n${lines.join('\n')}`;
  }

  function render() {
    const isYesterday = activeDateKey === yesterdayKey;
    const isDone = state.status === 'done';
    const minY = puzzle.minYear ?? 1500;
    const maxY = puzzle.maxYear ?? 2000;
    const maxPts = puzzle.rounds.length * 100;
    const totalScore = getTotalScore();
    const currentRound = puzzle.rounds[Math.min(state.roundIndex, puzzle.rounds.length - 1)];
    const reveal = state.pendingReveal;

    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-header">
          <button id="mt-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="mt-tab-today" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${!isYesterday ? 'background:var(--yellow);' : ''}">Today</button>
            <button id="mt-tab-yesterday" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${isYesterday ? 'background:var(--yellow);' : ''}">Yesterday</button>
          </div>
          <span class="cs-attempts">
            ${isDone ? `Score: <strong>${totalScore} / ${maxPts}</strong>` : `Round: <strong>${Math.min(state.roundIndex + 1, puzzle.rounds.length)} / ${puzzle.rounds.length}</strong>`}
          </span>
        </div>

        ${!isDone ? `
          <div class="cs-prompt-card">
            <div style="font-size:0.74rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:var(--text-muted);margin-bottom:4px;">
              ${puzzle.title}${isYesterday ? " · Yesterday's Board" : ''} — ${currentRound.region}
            </div>
            <div class="cs-prompt-title">${currentRound.title}</div>
            <div class="cs-instructions">${currentRound.clue}</div>
          </div>

          <div style="border:2px solid var(--border-color);border-radius:14px;overflow:hidden;background:var(--surface-card);box-shadow:var(--shadow-sm);margin-bottom:12px;">
            <div style="position:relative;overflow:hidden;background:#181818;max-height:360px;display:flex;align-items:center;justify-content:center;">
              <img
                src="${currentRound.imageUrl}"
                alt="${currentRound.title}"
                style="width:100%;max-height:360px;object-fit:contain;transition:transform 0.25s ease;transform:scale(${zoomed ? '1.75' : '1'});cursor:${zoomed ? 'zoom-out' : 'zoom-in'};"
                id="mt-map-img"
              />
              <button
                type="button"
                id="mt-zoom-btn"
                class="btn-secondary"
                style="position:absolute;bottom:10px;right:10px;padding:5px 10px;font-size:0.76rem;"
              >${zoomed ? 'Reset Zoom' : 'Zoom Map'}</button>
            </div>
          </div>

          ${!reveal ? `
            <div class="cs-prompt-card" style="margin-bottom:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px;">
                <label for="mt-year-input" style="font-weight:800;font-size:0.92rem;">Guess the Year (${minY}–${maxY})</label>
                <input
                  id="mt-year-input"
                  type="number"
                  min="${minY}"
                  max="${maxY}"
                  value="${guessYear}"
                  style="width:104px;padding:6px 10px;border:2px solid var(--border-color);border-radius:8px;font-weight:800;font-size:1rem;background:var(--surface-elevated);color:var(--text-main);"
                />
              </div>
              <input
                id="mt-year-slider"
                type="range"
                min="${minY}"
                max="${maxY}"
                value="${guessYear}"
                aria-label="Year slider"
                style="width:100%;cursor:pointer;"
              />
            </div>

            <button
              id="mt-submit"
              class="btn-primary cs-submit-btn"
              ${loadingFact ? 'disabled' : ''}
            >
              ${loadingFact ? 'Checking & Fetching Regional Fact...' : `Lock In Year (${guessYear})`}
            </button>
          ` : `
            <div class="cs-prompt-card" style="margin-bottom:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                <div class="cs-prompt-title" style="margin:0;">
                  Actual Year: ${reveal.targetYear}
                </div>
                <span class="cs-match-pill ${reveal.score >= 85 ? 'perfect' : ''}">
                  +${reveal.score} pts (${reveal.yearsOff === 0 ? 'Exact!' : `${reveal.yearsOff} ${reveal.yearsOff === 1 ? 'yr' : 'yrs'} off`})
                </span>
              </div>
              <div style="font-size:0.86rem;color:var(--text-muted);margin-bottom:10px;">
                You guessed <strong>${reveal.guessYear}</strong> · Score = 100 − years off (min 0)
              </div>
              <div style="padding:10px 12px;border-radius:10px;background:var(--surface-elevated);border:1.5px solid var(--border-color);font-size:0.88rem;line-height:1.45;">
                <strong>${reveal.guessYear} in ${reveal.region}:</strong> ${reveal.fact}
              </div>
            </div>

            <button id="mt-next" class="btn-primary cs-submit-btn">
              ${state.roundIndex + 1 >= puzzle.rounds.length ? 'Finish & See Final Score' : `Next Map (Round ${state.roundIndex + 2} of ${puzzle.rounds.length}) →`}
            </button>
          `}
        ` : `
          <div class="cs-prompt-card">
            <div class="cs-prompt-title">🗺️ Map Time Complete — ${totalScore} / ${maxPts} pts</div>
            <div class="cs-instructions" style="margin-bottom:14px;">
              Each round scores 100 minus years off (down to 0). Share your results or review each round's regional fact below.
            </div>
            <div class="cs-end-actions">
              <button id="mt-share" class="btn-primary" style="flex:1;">Share Result</button>
              <button id="mt-hub" class="btn-secondary">Back to Hub</button>
            </div>
          </div>
        `}

        ${state.results.length > 0 ? `
          <div class="cs-history">
            <h4>Round Summary</h4>
            ${state.results.map((r, idx) => `
              <div class="cs-history-row" style="flex-direction:column;align-items:stretch;gap:6px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <span>
                    <strong>R${idx + 1}:</strong> ${r.mapTitle} — Guessed <strong>${r.guessYear}</strong> (Actual <strong>${r.targetYear}</strong>)
                  </span>
                  <span class="cs-match-pill ${r.score >= 85 ? 'perfect' : ''}">${r.score} pts</span>
                </div>
                <div style="font-size:0.82rem;color:var(--text-muted);line-height:1.4;">
                  <strong>${r.guessYear} (${r.region}):</strong> ${r.fact}
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;

    container.querySelector('#mt-back').addEventListener('click', onExit);
    container.querySelector('#mt-tab-today').addEventListener('click', async () => {
      if (activeDateKey === todayKey) return;
      activeDateKey = todayKey;
      await loadDate(activeDateKey);
      render();
    });
    container.querySelector('#mt-tab-yesterday').addEventListener('click', async () => {
      if (activeDateKey === yesterdayKey) return;
      activeDateKey = yesterdayKey;
      await loadDate(activeDateKey);
      render();
    });

    if (!isDone) {
      const zoomBtn = container.querySelector('#mt-zoom-btn');
      const mapImg = container.querySelector('#mt-map-img');
      const toggleZoom = () => {
        zoomed = !zoomed;
        render();
      };
      zoomBtn?.addEventListener('click', toggleZoom);
      mapImg?.addEventListener('click', toggleZoom);

      if (!reveal) {
        const slider = container.querySelector('#mt-year-slider');
        const numInput = container.querySelector('#mt-year-input');
        const submitBtn = container.querySelector('#mt-submit');

        slider?.addEventListener('input', () => {
          guessYear = Number(slider.value);
          if (numInput) numInput.value = String(guessYear);
          if (submitBtn && !loadingFact) {
            submitBtn.textContent = `Lock In Year (${guessYear})`;
          }
        });

        numInput?.addEventListener('input', () => {
          const parsed = Number(numInput.value);
          if (Number.isFinite(parsed)) {
            guessYear = Math.max(minY, Math.min(maxY, Math.round(parsed)));
            if (slider) slider.value = String(guessYear);
            if (submitBtn && !loadingFact) {
              submitBtn.textContent = `Lock In Year (${guessYear})`;
            }
          }
        });

        submitBtn?.addEventListener('click', submitGuess);
      } else {
        container.querySelector('#mt-next')?.addEventListener('click', advanceAfterReveal);
      }
    } else {
      container.querySelector('#mt-share')?.addEventListener('click', () => {
        shareResult({
          title: `Map Time #${puzzle.dayNumber}`,
          text: buildShareText(),
          gameId: 'maptime',
          onToast
        });
      });
      container.querySelector('#mt-hub')?.addEventListener('click', onExit);
    }
  }

  await loadDate(activeDateKey);
  render();
  return () => {};
}
