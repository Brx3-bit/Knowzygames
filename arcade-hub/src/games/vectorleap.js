import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { shareResult } from '../share.js';
import { WORD_VECTORS, cosineSimilarity, getDailyVectorPair } from '../data/vectorleap-lexicon.js';

const MAX_STEPS = 6;
const MIN_LINK_SIMILARITY = 0.50; // Must relate to previous word
const WIN_TARGET_SIMILARITY = 0.85; // Close enough to lock onto target

function getHeatBadge(pct) {
  if (pct >= 85) return { icon: '🎯', label: 'LOCKED', cls: 'heat-win' };
  if (pct >= 74) return { icon: '🔥', label: 'SCORCHING', cls: 'heat-hot' };
  if (pct >= 62) return { icon: '🌤️', label: 'WARM', cls: 'heat-warm' };
  return { icon: '🧊', label: 'COLD', cls: 'heat-cold' };
}

export function mount(container, { onExit, onToast, onDailyComplete }) {
  const dateKey = getTodayKey();
  const daily = getDailyVectorPair(dateKey);
  const allWords = Object.keys(WORD_VECTORS).sort();

  const savedAll = getGameData('vectorleap') || {};
  let state = savedAll[dateKey] || {
    chain: [
      {
        word: daily.start,
        targetPct: Math.round(cosineSimilarity(daily.start, daily.target) * 100),
        linkPct: 100
      }
    ],
    status: 'playing' // 'playing' | 'won' | 'lost'
  };

  function persist() {
    savedAll[dateKey] = state;
    setGameData('vectorleap', savedAll);
  }

  function tryAddWord(rawWord) {
    if (state.status !== 'playing') return;
    const word = rawWord.trim().toUpperCase();

    if (!WORD_VECTORS[word]) {
      if (onToast) onToast(`"${word}" isn't in today's lexicon. Pick from suggestions!`);
      return;
    }

    if (state.chain.some((step) => step.word === word)) {
      if (onToast) onToast(`You already used ${word}.`);
      return;
    }

    const prevWord = state.chain[state.chain.length - 1].word;
    const linkSim = cosineSimilarity(prevWord, word);

    if (linkSim < MIN_LINK_SIMILARITY) {
      const linkPct = Math.round(linkSim * 100);
      if (onToast) onToast(`Too far from ${prevWord} (${linkPct}% link — need 50%+).`);
      return;
    }

    const targetSim = word === daily.target ? 1 : cosineSimilarity(word, daily.target);
    const targetPct = Math.round(targetSim * 100);
    const linkPct = Math.round(linkSim * 100);

    state.chain.push({ word, targetPct, linkPct });

    const stepsTaken = state.chain.length - 1;
    if (word === daily.target || targetSim >= WIN_TARGET_SIMILARITY) {
      state.status = 'won';
      markDailyComplete('vectorleap', dateKey);
      if (onDailyComplete) onDailyComplete();
    } else if (stepsTaken >= MAX_STEPS) {
      state.status = 'lost';
      markDailyComplete('vectorleap', dateKey);
      if (onDailyComplete) onDailyComplete();
    }

    persist();
    render();
  }

  function buildShareText() {
    const stepsTaken = state.chain.length - 1;
    const score = state.status === 'won' ? `${stepsTaken}/${MAX_STEPS} leaps` : `X/${MAX_STEPS}`;
    const emojis = state.chain.slice(1).map((s) => getHeatBadge(s.targetPct).icon).join('');
    return `VectorLeap #${daily.dayNumber} (${daily.start} → ${daily.target})\n${score}: ${emojis}`;
  }

  function render() {
    const isOver = state.status !== 'playing';
    const stepsTaken = state.chain.length - 1;
    const usedSet = new Set(state.chain.map((s) => s.word));
    const currentWord = state.chain[state.chain.length - 1].word;

    container.innerHTML = `
      <div class="vl-wrapper">
        <div class="vl-header">
          <button id="vl-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <span>Daily #${daily.dayNumber}</span>
          <span>Leaps: <strong>${stepsTaken} / ${MAX_STEPS}</strong></span>
        </div>

        <div class="vl-banner">
          <div class="vl-endpoint">
            <span class="vl-ep-label">START</span>
            <strong>${daily.start}</strong>
          </div>
          <div class="vl-arrow">⟶</div>
          <div class="vl-endpoint target">
            <span class="vl-ep-label">TARGET</span>
            <strong>${daily.target}</strong>
          </div>
        </div>

        <div class="vl-chain">
          ${state.chain.map((step, idx) => {
            const heat = getHeatBadge(step.targetPct);
            return `
              <div class="vl-node ${idx === 0 ? 'start-node' : ''} ${heat.cls}">
                <div class="vl-node-left">
                  <span class="vl-step-num">${idx === 0 ? 'START' : `#${idx}`}</span>
                  <strong>${step.word}</strong>
                  ${idx > 0 ? `<span class="vl-link-tag">Link ${step.linkPct}%</span>` : ''}
                </div>
                <div class="vl-node-right">
                  <span class="vl-heat-pill">${heat.icon} ${step.targetPct}%</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        ${!isOver ? `
          <div class="vl-input-card">
            <label for="vl-word-input">Leap from <strong>${currentWord}</strong> (needs 50%+ link, reach 85%+ target heat)</label>
            <div class="vl-input-row">
              <input type="text" id="vl-word-input" placeholder="Type a word..." autocomplete="off" />
              <button id="vl-leap-btn" class="btn-primary">Leap</button>
            </div>
            <div id="vl-suggestions" class="vl-chips"></div>
          </div>
        ` : `
          <div class="vl-end-card">
            <h3>${state.status === 'won' ? `🎉 Bridged in ${stepsTaken} leaps!` : `Out of leaps! Target was ${daily.target}.`}</h3>
            <div class="vl-end-actions">
              <button id="vl-share" class="btn-primary" style="flex:1;">Share Path</button>
              <button id="vl-done" class="btn-secondary">Back to Hub</button>
            </div>
          </div>
        `}
      </div>
    `;

    container.querySelector('#vl-back').addEventListener('click', onExit);

    if (!isOver) {
      const input = container.querySelector('#vl-word-input');
      const suggBox = container.querySelector('#vl-suggestions');

      function updateSuggestions(query) {
        const q = query.trim().toUpperCase();
        const matches = allWords
          .filter((w) => !usedSet.has(w) && (q === '' || w.startsWith(q) || w.includes(q)))
          .slice(0, 12);

        suggBox.innerHTML = matches
          .map((w) => `<button type="button" class="vl-chip" data-word="${w}">${w}</button>`)
          .join('');

        suggBox.querySelectorAll('.vl-chip').forEach((chip) => {
          chip.addEventListener('click', () => tryAddWord(chip.dataset.word));
        });
      }

      updateSuggestions('');
      input.addEventListener('input', () => updateSuggestions(input.value));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          tryAddWord(input.value);
        }
      });
      container.querySelector('#vl-leap-btn').addEventListener('click', () => tryAddWord(input.value));
    } else {
      container.querySelector('#vl-share').addEventListener('click', () => {
        shareResult({
          title: `VectorLeap #${daily.dayNumber}`,
          text: buildShareText(),
          gameId: 'vectorleap',
          onToast
        });
      });
      container.querySelector('#vl-done').addEventListener('click', onExit);
    }
  }

  render();
  return () => {};
}
