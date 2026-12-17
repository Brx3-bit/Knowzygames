import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { shareResult } from '../share.js';

const COLOR_POOL = [
  { id: 'hm_1', item: 'Ripe Strawberry', hint: 'Bright red berry', hex: '#D92B2B' },
  { id: 'hm_2', item: 'School Bus', hint: 'Classic national school bus gloss', hex: '#F5B800' },
  { id: 'hm_3', item: 'Tennis Ball', hint: 'Optic yellow-green felt', hex: '#C8E62E' },
  { id: 'hm_4', item: 'Blueberry', hint: 'Deep dusty indigo-blue skin', hex: '#4A5D9E' },
  { id: 'hm_5', item: 'Matcha Latte', hint: 'Earthy whisked green tea', hex: '#8FB359' },
  { id: 'hm_6', item: 'Terracotta Pot', hint: 'Warm baked clay orange-brown', hex: '#C86442' },
  { id: 'hm_7', item: 'Royal Amethyst', hint: 'Rich violet-purple gem tone', hex: '#7E3AF2' },
  { id: 'hm_8', item: 'Seafoam Glass', hint: 'Soft coastal aqua-green', hex: '#6EC6B8' },
  { id: 'hm_9', item: 'Cinnamon Stick', hint: 'Warm spiced russet bark', hex: '#9A4E2A' },
  { id: 'hm_10', item: 'Flamingo Feather', hint: 'Vivid coral-pink plumage', hex: '#FF6F91' },
  { id: 'hm_11', item: 'Midnight Denim', hint: 'Dark indigo workwear twill', hex: '#233554' },
  { id: 'hm_12', item: 'Lemon Zest', hint: 'Bright citrus yellow rind', hex: '#FACC15' }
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
  const pool = [...COLOR_POOL];
  let seed = hashDate(`huematch:${dateKey}`);
  const rounds = [];
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const idx = seed % pool.length;
    rounds.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return {
    dayNumber: getDayNumber(dateKey),
    dateKey,
    title: 'Everyday Palette',
    rounds
  };
}

function getYesterdayKey(todayKey) {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const num = parseInt(clean.length === 6 ? clean : '000000', 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hsvToRgb(h, s, v) {
  // h in [0, 360], s in [0, 1], v in [0, 1]
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (h >= 0 && h < 60) {
    rPrime = c; gPrime = x; bPrime = 0;
  } else if (h >= 60 && h < 120) {
    rPrime = x; gPrime = c; bPrime = 0;
  } else if (h >= 120 && h < 180) {
    rPrime = 0; gPrime = c; bPrime = x;
  } else if (h >= 180 && h < 240) {
    rPrime = 0; gPrime = x; bPrime = c;
  } else if (h >= 240 && h < 300) {
    rPrime = x; gPrime = 0; bPrime = c;
  } else {
    rPrime = c; gPrime = 0; bPrime = x;
  }

  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255)
  };
}

function scoreColorMatch(guessHex, targetHex) {
  const a = hexToRgb(guessHex);
  const b = hexToRgb(targetHex);
  const dist = Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
  const maxDist = Math.sqrt(255 ** 2 * 3); // ~441.67
  const pct = Math.max(0, Math.min(100, Math.round((1 - dist / maxDist) * 1000) / 10));
  return pct;
}

function pctToSquare(pct) {
  if (pct >= 90) return '🟩';
  if (pct >= 75) return '🟨';
  if (pct >= 55) return '🟧';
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

  const savedAll = getGameData('huematch') || {};
  let puzzle = null;
  let state = null;

  // Picker state: hue [0..360], sat [0..1], val [0..1]
  let hue = 8;
  let sat = 0.78;
  let val = 0.85;

  function getCurrentHex() {
    const { r, g, b } = hsvToRgb(hue, sat, val);
    return rgbToHex(r, g, b);
  }

  async function loadDate(targetDateKey) {
    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-prompt-card">
          <div class="cs-prompt-title">Loading ${targetDateKey === todayKey ? "today's" : "yesterday's"} HueMatch...</div>
          <div class="cs-instructions">Fetching color rounds for ${targetDateKey}</div>
        </div>
      </div>
    `;

    try {
      const res = await fetch(`/api/huematch?date=${encodeURIComponent(targetDateKey)}`);
      if (!res.ok) throw new Error('API failed');
      const data = await res.json();
      if (!Array.isArray(data.rounds) || data.rounds.length < 1) {
        throw new Error('Invalid rounds');
      }
      puzzle = data;
    } catch {
      puzzle = buildDailyFallbackPuzzle(targetDateKey);
    }

    state = savedAll[targetDateKey] || {
      roundIndex: 0,
      results: [], // { item, targetHex, guessHex, pct }
      status: 'playing' // 'playing' | 'done'
    };

    hue = 8;
    sat = 0.78;
    val = 0.85;
  }

  function persist() {
    savedAll[activeDateKey] = state;
    setGameData('huematch', savedAll);
  }

  function lockInRound() {
    if (state.status !== 'playing') return;
    const round = puzzle.rounds[state.roundIndex];
    const guessHex = getCurrentHex();
    const pct = scoreColorMatch(guessHex, round.hex);

    state.results.push({
      item: round.item,
      targetHex: round.hex,
      guessHex,
      pct
    });

    if (onToast) {
      onToast(`${round.item}: ${pct.toFixed(1)}% match!`);
    }

    if (state.roundIndex + 1 >= puzzle.rounds.length) {
      state.status = 'done';
      if (activeDateKey === todayKey) {
        markDailyComplete('huematch', todayKey);
        if (onDailyComplete) onDailyComplete();
      }
      const avg = state.results.reduce((sum, r) => sum + r.pct, 0) / state.results.length;
      if (avg >= 75) {
        launchConfettiBurst();
      }
    } else {
      state.roundIndex += 1;
      sat = 0.75;
      val = 0.85;
    }

    persist();
    render();
  }

  function getAverageScore() {
    if (!state.results.length) return 0;
    const total = state.results.reduce((sum, r) => sum + r.pct, 0);
    return Math.round((total / state.results.length) * 10) / 10;
  }

  function buildShareText() {
    const avg = getAverageScore();
    const squares = state.results.map((r) => pctToSquare(r.pct)).join('');
    const lines = state.results.map((r, i) => `R${i + 1} (${r.item}): ${r.pct.toFixed(1)}%`);
    return `Knowzy Games — HueMatch #${puzzle.dayNumber} (Avg ${avg.toFixed(1)}%)\n${squares}\n${lines.join('\n')}`;
  }

  function syncPickerVisuals() {
    const currentHex = getCurrentHex();
    const pureHueHex = rgbToHex(...Object.values(hsvToRgb(hue, 1, 1)));

    const swatchEl = container.querySelector('#hm-current-swatch');
    const fieldEl = container.querySelector('#hm-sv-field');
    const knobEl = container.querySelector('#hm-sv-knob');
    const hueInput = container.querySelector('#hm-hue-slider');
    const hexLabel = container.querySelector('#hm-hex-readout');

    if (swatchEl) swatchEl.style.background = currentHex;
    if (fieldEl) {
      fieldEl.style.background = `
        linear-gradient(to top, #000000, transparent),
        linear-gradient(to right, #ffffff, ${pureHueHex})
      `;
    }
    if (knobEl) {
      knobEl.style.left = `${sat * 100}%`;
      knobEl.style.top = `${(1 - val) * 100}%`;
    }
    if (hueInput && Number(hueInput.value) !== hue) {
      hueInput.value = String(hue);
    }
    if (hexLabel) {
      hexLabel.textContent = currentHex;
    }
  }

  function bindPickerControls() {
    const fieldEl = container.querySelector('#hm-sv-field');
    const hueInput = container.querySelector('#hm-hue-slider');

    if (fieldEl) {
      const updateFromPointer = (e) => {
        const rect = fieldEl.getBoundingClientRect();
        const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
        sat = rect.width > 0 ? x / rect.width : 0.5;
        val = rect.height > 0 ? 1 - y / rect.height : 0.5;
        syncPickerVisuals();
      };

      fieldEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        fieldEl.setPointerCapture(e.pointerId);
        updateFromPointer(e);

        const onMove = (moveEvent) => updateFromPointer(moveEvent);
        const onUp = () => {
          fieldEl.removeEventListener('pointermove', onMove);
          fieldEl.removeEventListener('pointerup', onUp);
          fieldEl.removeEventListener('pointercancel', onUp);
        };

        fieldEl.addEventListener('pointermove', onMove);
        fieldEl.addEventListener('pointerup', onUp);
        fieldEl.addEventListener('pointercancel', onUp);
      });
    }

    if (hueInput) {
      hueInput.addEventListener('input', () => {
        hue = Number(hueInput.value);
        syncPickerVisuals();
      });
    }

    syncPickerVisuals();
  }

  function render() {
    const isYesterday = activeDateKey === yesterdayKey;
    const isDone = state.status === 'done';
    const currentRound = puzzle.rounds[Math.min(state.roundIndex, puzzle.rounds.length - 1)];
    const avgScore = getAverageScore();

    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-header">
          <button id="hm-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="hm-tab-today" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${!isYesterday ? 'background:var(--yellow);' : ''}">Today</button>
            <button id="hm-tab-yesterday" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${isYesterday ? 'background:var(--yellow);' : ''}">Yesterday</button>
          </div>
          <span class="cs-attempts">
            ${isDone ? `Avg: <strong>${avgScore.toFixed(1)}%</strong>` : `Round: <strong>${Math.min(state.roundIndex + 1, puzzle.rounds.length)} / ${puzzle.rounds.length}</strong>`}
          </span>
        </div>

        ${!isDone ? `
          <div class="cs-prompt-card">
            <div style="font-size:0.74rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:var(--text-muted);margin-bottom:4px;">
              ${puzzle.title}${isYesterday ? " · Yesterday's Board" : ''} — Target Item
            </div>
            <div class="cs-prompt-title">${currentRound.item}</div>
            <div class="cs-instructions">${currentRound.hint}</div>
          </div>

          <div style="border:2px solid var(--border-color);border-radius:14px;overflow:hidden;background:var(--surface-card);box-shadow:var(--shadow-sm);">
            <div style="display:grid;grid-template-columns:110px 1fr;min-height:175px;">
              <div id="hm-current-swatch" style="background:${getCurrentHex()};border-right:2px solid var(--border-color);display:flex;align-items:flex-end;padding:8px;">
                <span id="hm-hex-readout" style="font-size:0.72rem;font-weight:800;background:rgba(255,253,242,0.92);color:#000;padding:2px 6px;border-radius:6px;border:1.5px solid #000;">${getCurrentHex()}</span>
              </div>
              <div id="hm-sv-field" style="position:relative;cursor:crosshair;touch-action:none;min-height:175px;">
                <div id="hm-sv-knob" style="position:absolute;width:20px;height:20px;border-radius:50%;border:2.5px solid #ffffff;box-shadow:0 0 0 1.5px #000000, inset 0 0 0 1.5px #000000;transform:translate(-50%, -50%);pointer-events:none;"></div>
              </div>
            </div>
            <div style="padding:10px 14px;background:var(--surface-elevated);border-top:2px solid var(--border-color);display:flex;align-items:center;gap:10px;">
              <span style="font-size:0.74rem;font-weight:800;text-transform:uppercase;">Hue</span>
              <input
                id="hm-hue-slider"
                type="range"
                min="0"
                max="360"
                value="${hue}"
                aria-label="Hue"
                style="flex:1;height:14px;border-radius:999px;cursor:pointer;appearance:none;-webkit-appearance:none;background:linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);border:2px solid var(--border-color);"
              />
            </div>
          </div>

          <button id="hm-submit" class="btn-primary cs-submit-btn">
            Lock In Color (Round ${state.roundIndex + 1} of ${puzzle.rounds.length})
          </button>
        ` : `
          <div class="cs-prompt-card">
            <div class="cs-prompt-title">🎨 Daily HueMatch Complete — ${avgScore.toFixed(1)}% Avg</div>
            <div class="cs-instructions" style="margin-bottom:14px;">
              See how close your picks were compared to each item's real color below.
            </div>
            <div class="cs-end-actions">
              <button id="hm-share" class="btn-primary" style="flex:1;">Share Result</button>
              <button id="hm-hub" class="btn-secondary">Back to Hub</button>
            </div>
          </div>
        `}

        ${state.results.length > 0 ? `
          <div class="cs-history">
            <h4>Round Scores</h4>
            ${state.results.map((r, idx) => `
              <div class="cs-history-row" style="gap:10px;">
                <span style="display:flex;align-items:center;gap:8px;flex:1;">
                  <span style="display:inline-flex;align-items:center;border:1.5px solid var(--border-color);border-radius:6px;overflow:hidden;">
                    <span title="Your Pick (${r.guessHex})" style="width:20px;height:20px;background:${r.guessHex};display:inline-block;"></span>
                    <span title="Target (${r.targetHex})" style="width:20px;height:20px;background:${r.targetHex};display:inline-block;border-left:1.5px solid var(--border-color);"></span>
                  </span>
                  <span><strong>R${idx + 1}:</strong> ${r.item}</span>
                </span>
                <span class="cs-match-pill ${r.pct >= 80 ? 'perfect' : ''}">
                  ${r.pct.toFixed(1)}%
                </span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;

    container.querySelector('#hm-back').addEventListener('click', onExit);
    container.querySelector('#hm-tab-today').addEventListener('click', async () => {
      if (activeDateKey === todayKey) return;
      activeDateKey = todayKey;
      await loadDate(activeDateKey);
      render();
    });
    container.querySelector('#hm-tab-yesterday').addEventListener('click', async () => {
      if (activeDateKey === yesterdayKey) return;
      activeDateKey = yesterdayKey;
      await loadDate(activeDateKey);
      render();
    });

    if (!isDone) {
      bindPickerControls();
      container.querySelector('#hm-submit').addEventListener('click', lockInRound);
    } else {
      container.querySelector('#hm-share').addEventListener('click', () => {
        shareResult({
          title: `HueMatch #${puzzle.dayNumber}`,
          text: buildShareText(),
          gameId: 'huematch',
          onToast
        });
      });
      container.querySelector('#hm-hub').addEventListener('click', onExit);
    }
  }

  await loadDate(activeDateKey);
  render();
  return () => {};
}
