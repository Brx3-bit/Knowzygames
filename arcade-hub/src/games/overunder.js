import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { shareResult } from '../share.js';

const DAILY_PACKS = [
  {
    title: 'Speed Showdown',
    metricLabel: 'Top Speed (mph)',
    items: [
      { id: 'sp_1', name: 'Usain Bolt (Top Sprint)', value: 27.8, displayValue: '27.8 mph' },
      { id: 'sp_2', name: 'Greyhound', value: 45, displayValue: '45 mph' },
      { id: 'sp_3', name: 'Sailfish', value: 68, displayValue: '68 mph' },
      { id: 'sp_4', name: 'Cheetah', value: 75, displayValue: '75 mph' },
      { id: 'sp_5', name: 'Formula 1 Car', value: 220, displayValue: '220 mph' },
      { id: 'sp_6', name: 'Peregrine Falcon (Dive)', value: 240, displayValue: '240 mph' },
      { id: 'sp_7', name: 'Commercial Jetliner', value: 575, displayValue: '575 mph' }
    ]
  },
  {
    title: 'Towering Heights',
    metricLabel: 'Height (feet)',
    items: [
      { id: 'ht_1', name: 'Statue of Liberty (to torch)', value: 305, displayValue: '305 ft' },
      { id: 'ht_2', name: 'Big Ben (Elizabeth Tower)', value: 315, displayValue: '315 ft' },
      { id: 'ht_3', name: 'Eiffel Tower', value: 1083, displayValue: '1,083 ft' },
      { id: 'ht_4', name: 'Empire State Building (roof)', value: 1250, displayValue: '1,250 ft' },
      { id: 'ht_5', name: 'One World Trade Center', value: 1776, displayValue: '1,776 ft' },
      { id: 'ht_6', name: 'Shanghai Tower', value: 2073, displayValue: '2,073 ft' },
      { id: 'ht_7', name: 'Burj Khalifa', value: 2717, displayValue: '2,717 ft' }
    ]
  },
  {
    title: 'Heavyweights',
    metricLabel: 'Average Weight (lbs)',
    items: [
      { id: 'wt_1', name: 'Emperor Penguin', value: 65, displayValue: '65 lbs' },
      { id: 'wt_2', name: 'Adult Lioness', value: 280, displayValue: '280 lbs' },
      { id: 'wt_3', name: 'Bottlenose Dolphin', value: 500, displayValue: '500 lbs' },
      { id: 'wt_4', name: 'Grand Piano', value: 950, displayValue: '950 lbs' },
      { id: 'wt_5', name: 'Polar Bear (Male)', value: 1100, displayValue: '1,100 lbs' },
      { id: 'wt_6', name: 'Hippopotamus', value: 3300, displayValue: '3,300 lbs' },
      { id: 'wt_7', name: 'African Bush Elephant', value: 13000, displayValue: '13,000 lbs' }
    ]
  },
  {
    title: 'Longevity Lineup',
    metricLabel: 'Typical Lifespan (years)',
    items: [
      { id: 'lf_1', name: 'House Mouse', value: 2, displayValue: '2 yrs' },
      { id: 'lf_2', name: 'Honeybee Worker', value: 0.15, displayValue: '~6 weeks' },
      { id: 'lf_3', name: 'Golden Retriever', value: 11, displayValue: '11 yrs' },
      { id: 'lf_4', name: 'African Grey Parrot', value: 45, displayValue: '45 yrs' },
      { id: 'lf_5', name: 'Bowhead Whale', value: 150, displayValue: '150 yrs' },
      { id: 'lf_6', name: 'Galápagos Giant Tortoise', value: 120, displayValue: '120 yrs' },
      { id: 'lf_7', name: 'Ocean Quahog Clam', value: 300, displayValue: '300+ yrs' }
    ]
  }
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

function buildDailyFallbackPuzzle(dateKey) {
  const seed = hashDate(`overunder:${dateKey}`);
  const pack = DAILY_PACKS[seed % DAILY_PACKS.length];
  const pool = [...pack.items];
  let rng = seed;
  const ordered = [];
  while (pool.length > 0) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const idx = rng % pool.length;
    ordered.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return {
    dayNumber: getDayNumber(dateKey),
    dateKey,
    title: pack.title,
    metricLabel: pack.metricLabel,
    items: ordered
  };
}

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

export async function mount(container, { onExit, onToast, onDailyComplete }) {
  const todayKey = getTodayKey();
  const yesterdayKey = getYesterdayKey(todayKey);
  let activeDateKey = todayKey;

  const savedAll = getGameData('overunder') || {};
  let puzzle = null;
  let state = null;

  async function loadDate(targetDateKey) {
    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-prompt-card">
          <div class="cs-prompt-title">Loading ${targetDateKey === todayKey ? "today's" : "yesterday's"} HigherLower...</div>
          <div class="cs-instructions">Fetching challenge for ${targetDateKey}</div>
        </div>
      </div>
    `;

    try {
      const res = await fetch(`/api/overunder?date=${encodeURIComponent(targetDateKey)}`);
      if (!res.ok) throw new Error('API failed');
      const data = await res.json();
      if (!Array.isArray(data.items) || data.items.length < 2) {
        throw new Error('Invalid puzzle payload');
      }
      puzzle = data;
    } catch {
      puzzle = buildDailyFallbackPuzzle(targetDateKey);
    }

    const totalRounds = puzzle.items.length - 1;
    state = savedAll[targetDateKey] || {
      roundIndex: 0,
      picks: [],
      status: 'playing',
      totalRounds
    };
  }

  function persist() {
    savedAll[activeDateKey] = state;
    setGameData('overunder', savedAll);
  }

  function pick(direction) {
    if (state.status !== 'playing') return;
    const baseItem = puzzle.items[state.roundIndex];
    const nextItem = puzzle.items[state.roundIndex + 1];
    const maxRounds = puzzle.items.length - 1;

    const isHigher = nextItem.value >= baseItem.value;
    const isLower = nextItem.value <= baseItem.value;
    const correct = direction === 'higher' ? isHigher : isLower;

    state.picks.push({ guess: direction, correct });

    if (!correct) {
      state.status = 'lost';
      if (activeDateKey === todayKey) {
        markDailyComplete('overunder', todayKey);
        if (onDailyComplete) onDailyComplete();
      }
      if (onToast) onToast(`Oof! ${nextItem.name} is ${nextItem.displayValue}`);
    } else if (state.roundIndex + 1 >= maxRounds) {
      state.roundIndex += 1;
      state.status = 'won';
      if (activeDateKey === todayKey) {
        markDailyComplete('overunder', todayKey);
        if (onDailyComplete) onDailyComplete();
      }
      launchConfettiBurst();
      if (onToast) onToast(`🎉 Clean sweep! All ${maxRounds} nailed!`);
    } else {
      state.roundIndex += 1;
      if (onToast) onToast(`✅ ${nextItem.displayValue} — keep rolling!`);
    }

    persist();
    render();
  }

  function buildShareText() {
    const score = state.status === 'won'
      ? `${state.picks.length}/${state.picks.length}`
      : `${state.picks.filter((p) => p.correct).length}/${state.picks.length}`;
    const grid = state.picks.map((p) => (p.correct ? '🟩' : '🟥')).join('');
    return `Knowzy Games — HigherLower #${puzzle.dayNumber} (${score})\n${grid}`;
  }

  function render() {
    const isYesterday = activeDateKey === yesterdayKey;
    const isOver = state.status !== 'playing';
    const currentItem = puzzle.items[Math.min(state.roundIndex, puzzle.items.length - 2)];
    const challengerItem = puzzle.items[Math.min(state.roundIndex + 1, puzzle.items.length - 1)];
    const roundsDone = state.picks.length;
    const maxRounds = puzzle.items.length - 1;

    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-header">
          <button id="ou-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="ou-tab-today" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${!isYesterday ? 'background:var(--yellow);' : ''}">Today</button>
            <button id="ou-tab-yesterday" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${isYesterday ? 'background:var(--yellow);' : ''}">Yesterday</button>
          </div>
          <span class="cs-attempts">Streak: <strong>${roundsDone} / ${maxRounds}</strong></span>
        </div>

        <div class="cs-prompt-card">
          <div class="cs-prompt-title">${puzzle.title}</div>
          <div class="cs-instructions">Metric: <strong>${puzzle.metricLabel}</strong>${isYesterday ? " · Yesterday's Board" : ''}</div>
        </div>

        <div class="cs-item revealed" style="animation:none;background:var(--surface-elevated);">
          <span class="cs-rank">★</span>
          <span class="cs-name">${currentItem.name}</span>
          <span class="cs-val-badge">${currentItem.displayValue}</span>
        </div>

        ${!isOver ? `
          <div class="cs-prompt-card" style="background:var(--surface-hover);">
            <div style="font-size:0.74rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:var(--text-muted);margin-bottom:4px;">
              Round ${roundsDone + 1} of ${maxRounds} — Challenger
            </div>
            <div class="cs-prompt-title" style="margin-bottom:14px;">${challengerItem.name}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button id="ou-higher" class="btn-primary" style="background:var(--mint);color:#000;">▲ HIGHER</button>
              <button id="ou-lower" class="btn-primary" style="background:var(--coral);color:#000;">▼ LOWER</button>
            </div>
          </div>
        ` : `
          <div class="cs-prompt-card">
            <div class="cs-prompt-title">
              ${state.status === 'won' ? `🏆 You cleared all ${maxRounds} rounds!` : `💥 Missed on "${challengerItem.name}" (${challengerItem.displayValue})`}
            </div>
            <div class="cs-instructions" style="margin-bottom:14px;">
              You finished with <strong>${state.picks.filter((p) => p.correct).length} / ${maxRounds}</strong> correct calls.
            </div>
            <div class="cs-end-actions">
              <button id="ou-share" class="btn-primary" style="flex:1;">Share Result</button>
              <button id="ou-hub" class="btn-secondary">Back to Hub</button>
            </div>
          </div>
        `}

        ${state.picks.length > 0 ? `
          <div class="cs-history">
            <h4>Round Picks</h4>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${state.picks.map((p, idx) => `
                <span class="cs-match-pill ${p.correct ? 'perfect' : ''}">
                  R${idx + 1}: ${p.correct ? '✅' : '❌'} ${p.guess.toUpperCase()}
                </span>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;

    container.querySelector('#ou-back').addEventListener('click', onExit);
    container.querySelector('#ou-tab-today').addEventListener('click', async () => {
      if (activeDateKey === todayKey) return;
      activeDateKey = todayKey;
      await loadDate(activeDateKey);
      render();
    });
    container.querySelector('#ou-tab-yesterday').addEventListener('click', async () => {
      if (activeDateKey === yesterdayKey) return;
      activeDateKey = yesterdayKey;
      await loadDate(activeDateKey);
      render();
    });

    if (!isOver) {
      container.querySelector('#ou-higher').addEventListener('click', () => pick('higher'));
      container.querySelector('#ou-lower').addEventListener('click', () => pick('lower'));
    } else {
      container.querySelector('#ou-share').addEventListener('click', () => {
        shareResult({
          title: `HigherLower #${puzzle.dayNumber}`,
          text: buildShareText(),
          gameId: 'overunder',
          onToast
        });
      });
      container.querySelector('#ou-hub').addEventListener('click', onExit);
    }
  }

  await loadDate(activeDateKey);
  render();
  return () => {};
}
