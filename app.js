// --- PROMPTS BANK ---
const PROMPTS = [
  {
    text: "How many seconds does the average elevator ride take?",
    unit: "sec",
    min: 5,
    max: 120,
    trueValue: 45,
    mode: "anchor",
    modeLabel: "ROUND 1 · ANCHOR",
  },
  {
    text: "How many bones are in an adult human hand (one hand)?",
    unit: "bones",
    min: 10,
    max: 50,
    trueValue: 27,
    mode: "herd",
    modeLabel: "ROUND 2 · THE HERD (MEDIAN)",
  },
  {
    text: "What year was the very first commercial email sent?",
    unit: "year",
    min: 1960,
    max: 1995,
    trueValue: 1971,
    mode: "blindspot",
    modeLabel: "ROUND 3 · BLINDSPOT SNIPE",
  },
  {
    text: "How many fluid ounces are in a standard US gallon?",
    unit: "fl oz",
    min: 64,
    max: 200,
    trueValue: 128,
    mode: "squeeze",
    modeLabel: "ROUND 4 · BRACKET SQUEEZE",
  },
];

// --- LOCAL STATE ---
const state = {
  roomCode: "",
  playerName: "You",
  players: [],
  roundIndex: 0,
  timerInterval: null,
  timeLeft: 30,
  hasLocked: false,
};

// --- DOM REFS ---
const views = {
  home: document.getElementById("view-home"),
  lobby: document.getElementById("view-lobby"),
  game: document.getElementById("view-game"),
  reveal: document.getElementById("view-reveal"),
};

const roomPill = document.getElementById("room-pill");
const headerRoomCode = document.getElementById("header-room-code");
const lobbyRoomCode = document.getElementById("lobby-room-code");
const lobbyPlayerList = document.getElementById("lobby-player-list");

const playerNameInput = document.getElementById("player-name");
const joinCodeInput = document.getElementById("join-code");

const roundModeBadge = document.getElementById("round-mode-badge");
const roundTimer = document.getElementById("round-timer");
const promptText = document.getElementById("prompt-text");
const guessValueEl = document.getElementById("guess-value");
const promptUnitEl = document.getElementById("prompt-unit");
const guessSlider = document.getElementById("guess-slider");
const rangeMinEl = document.getElementById("range-min");
const rangeMaxEl = document.getElementById("range-max");
const bracketSlider = document.getElementById("bracket-slider");
const bracketWidthLabel = document.getElementById("bracket-width-label");

const revealHeadline = document.getElementById("reveal-headline");
const histogramTrack = document.getElementById("histogram-track");
const revealScores = document.getElementById("reveal-scores");
const btnNextRound = document.getElementById("btn-next-round");

// --- VIEW SWITCHER ---
function showView(name) {
  Object.entries(views).forEach(([key, el]) => {
    el.classList.toggle("hidden", key !== name);
  });
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// --- LOBBY SETUP ---
function enterLobby(code) {
  const rawName = playerNameInput.value.trim();
  state.playerName = rawName || "Player 1";
  state.roomCode = code;
  state.roundIndex = 0;

  // Local test bots so you can feel the histogram immediately
  state.players = [
    { id: "me", name: state.playerName, score: 0, isBot: false },
    { id: "bot1", name: "Alex (Bot)", score: 0, isBot: true },
    { id: "bot2", name: "Maya (Bot)", score: 0, isBot: true },
    { id: "bot3", name: "Devon (Bot)", score: 0, isBot: true },
  ];

  headerRoomCode.textContent = code;
  lobbyRoomCode.textContent = code;
  roomPill.classList.remove("hidden");

  renderLobbyPlayers();
  showView("lobby");
}

function renderLobbyPlayers() {
  lobbyPlayerList.innerHTML = state.players
    .map(
      (p) =>
        `<li><span>${p.name}</span><span>${p.isBot ? "READY" : "HOST"}</span></li>`
    )
    .join("");
}

// --- GAME ROUND ---
function startRound() {
  const prompt = PROMPTS[state.roundIndex];
  state.hasLocked = false;
  state.timeLeft = 30;

  roundModeBadge.textContent = prompt.modeLabel;
  promptText.textContent = prompt.text;
  promptUnitEl.textContent = prompt.unit;
  rangeMinEl.textContent = prompt.min;
  rangeMaxEl.textContent = prompt.max;

  const mid = Math.round((prompt.min + prompt.max) / 2);
  const totalRange = prompt.max - prompt.min;

  guessSlider.min = prompt.min;
  guessSlider.max = prompt.max;
  guessSlider.value = mid;
  guessValueEl.textContent = mid;

  const maxBracket = prompt.mode === "squeeze"
    ? Math.max(2, Math.round(totalRange * 0.12))
    : Math.max(4, Math.round(totalRange * 0.35));

  bracketSlider.min = Math.max(1, Math.round(totalRange * 0.02));
  bracketSlider.max = maxBracket;
  bracketSlider.value = Math.round(maxBracket * 0.5);
  bracketWidthLabel.textContent = `±${bracketSlider.value}`;

  roundTimer.textContent = `${state.timeLeft}s`;
  clearInterval(state.timerInterval);
  state.timerInterval = setInterval(() => {
    state.timeLeft -= 1;
    roundTimer.textContent = `${state.timeLeft}s`;
    if (state.timeLeft <= 0) {
      clearInterval(state.timerInterval);
      if (!state.hasLocked) lockGuess();
    }
  }, 1000);

  showView("game");
}

// --- SCORING & REVEAL ---
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function generateBotGuess(prompt) {
  const totalRange = prompt.max - prompt.min;
  const spread = totalRange * 0.25;
  const raw = Math.round(prompt.trueValue + (Math.random() * 2 - 1) * spread);
  const value = Math.max(prompt.min, Math.min(prompt.max, raw));
  const halfBracket = Math.max(2, Math.round(totalRange * (0.06 + Math.random() * 0.14)));
  return { value, halfBracket };
}

function lockGuess() {
  if (state.hasLocked) return;
  state.hasLocked = true;
  clearInterval(state.timerInterval);

  const prompt = PROMPTS[state.roundIndex];
  const totalRange = prompt.max - prompt.min;

  const guesses = state.players.map((p) => {
    if (!p.isBot) {
      return {
        player: p,
        value: Number(guessSlider.value),
        halfBracket: Number(bracketSlider.value),
      };
    }
    const bg = generateBotGuess(prompt);
    return { player: p, ...bg };
  });

  const roomMedian = median(guesses.map((g) => g.value));
  const target = prompt.mode === "herd" ? roomMedian : prompt.trueValue;

  // Score calculation
  let blindspotWinnerId = null;
  if (prompt.mode === "blindspot") {
    const qualifiers = guesses.filter(
      (g) => Math.abs(g.value - prompt.trueValue) <= totalRange * 0.15
    );
    if (qualifiers.length > 0) {
      qualifiers.sort(
        (a, b) =>
          Math.abs(b.value - prompt.trueValue) -
          Math.abs(a.value - prompt.trueValue)
      );
      blindspotWinnerId = qualifiers[0].player.id;
    }
  }

  const results = guesses.map((g) => {
    const dist = Math.abs(g.value - target);
    const accuracy = Math.max(0, 1 - dist / (totalRange * 0.5));
    const basePts = Math.round(accuracy * 100);
    const inside = dist <= g.halfBracket;

    const bracketRatio = (g.halfBracket * 2) / totalRange;
    const multiplier = inside ? 1 + (1 - Math.min(1, bracketRatio)) * 1.2 : 0.5;
    let roundPts = Math.round(basePts * multiplier);
    let badge = inside ? "IN BRACKET" : "MISSED";

    if (prompt.mode === "blindspot" && g.player.id === blindspotWinnerId) {
      roundPts += 60;
      badge = "BLINDSPOT SNIPE +60";
    }

    g.player.score += roundPts;
    return { ...g, roundPts, badge };
  });

  renderReveal(prompt, target, results);
}

function renderReveal(prompt, target, results) {
  const totalRange = prompt.max - prompt.min;
  const pct = (val) => Math.max(4, Math.min(96, ((val - prompt.min) / totalRange) * 100));

  revealHeadline.textContent =
    prompt.mode === "herd"
      ? `Room Median: ${target} ${prompt.unit} (True: ${prompt.trueValue})`
      : `Target: ${target} ${prompt.unit}`;

  // Draw histogram pins
  histogramTrack.innerHTML = "";

  const targetLine = document.createElement("div");
  targetLine.style.cssText = `
    position: absolute; top: 0; bottom: 0; left: ${pct(target)}%;
    width: 3px; background: #000; z-index: 2;
  `;
  histogramTrack.appendChild(targetLine);

  results.forEach((r, idx) => {
    const pin = document.createElement("div");
    const isMe = !r.player.isBot;
    pin.title = `${r.player.name}: ${r.value} (±${r.halfBracket})`;
    pin.style.cssText = `
      position: absolute;
      left: ${pct(r.value)}%;
      top: ${14 + (idx % 3) * 18}px;
      transform: translateX(-50%);
      padding: 2px 6px;
      border-radius: 999px;
      font-size: 0.65rem;
      font-weight: 800;
      border: 2px solid #000;
      background: ${isMe ? "#000" : "#fff"};
      color: ${isMe ? "#fffdf2" : "#000"};
      z-index: ${isMe ? 4 : 3};
      white-space: nowrap;
    `;
    pin.textContent = isMe ? `YOU: ${r.value}` : `${r.value}`;
    histogramTrack.appendChild(pin);
  });

  // Sort by total score
  const sorted = [...results].sort((a, b) => b.player.score - a.player.score);
  revealScores.innerHTML = sorted
    .map(
      (r) => `
        <li>
          <span>${r.player.name} <small style="color:#55554e; font-weight:600;">(${r.badge})</small></span>
          <span>+${r.roundPts} → <strong>${r.player.score}</strong></span>
        </li>
      `
    )
    .join("");

  btnNextRound.textContent =
    state.roundIndex < PROMPTS.length - 1 ? "Next Round" : "Play Again";

  showView("reveal");
}

// --- EVENT LISTENERS ---
document.getElementById("btn-create-room").addEventListener("click", () => {
  enterLobby(generateRoomCode());
});

document.getElementById("btn-join-room").addEventListener("click", () => {
  const code = joinCodeInput.value.trim().toUpperCase();
  if (code.length < 4) {
    joinCodeInput.focus();
    return;
  }
  enterLobby(code);
});

document.getElementById("btn-leave-lobby").addEventListener("click", () => {
  roomPill.classList.add("hidden");
  showView("home");
});

document.getElementById("btn-start-game").addEventListener("click", startRound);

guessSlider.addEventListener("input", () => {
  guessValueEl.textContent = guessSlider.value;
});

bracketSlider.addEventListener("input", () => {
  bracketWidthLabel.textContent = `±${bracketSlider.value}`;
});

document.getElementById("btn-lock-guess").addEventListener("click", lockGuess);

btnNextRound.addEventListener("click", () => {
  if (state.roundIndex < PROMPTS.length - 1) {
    state.roundIndex += 1;
    startRound();
  } else {
    state.roundIndex = 0;
    state.players.forEach((p) => (p.score = 0));
    showView("lobby");
  }
});

document.getElementById("btn-privacy").addEventListener("click", () => {
  alert("Knowzy stores only temporary room names and scores while you play. No personal data is sold or tracked.");
});
