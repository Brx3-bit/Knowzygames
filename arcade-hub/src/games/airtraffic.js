import { getTodayKey, getGameData, setGameData, markDailyComplete } from '../storage.js';
import { shareResult } from '../share.js';

const AIRPORTS = [
  { code: 'LHR', city: 'London', country: 'UK', lat: 51.47, lon: -0.45 },
  { code: 'CDG', city: 'Paris', country: 'France', lat: 49.01, lon: 2.55 },
  { code: 'MAD', city: 'Madrid', country: 'Spain', lat: 40.49, lon: -3.57 },
  { code: 'FCO', city: 'Rome', country: 'Italy', lat: 41.8, lon: 12.25 },
  { code: 'IST', city: 'Istanbul', country: 'Turkey', lat: 41.28, lon: 28.73 },
  { code: 'CAI', city: 'Cairo', country: 'Egypt', lat: 30.12, lon: 31.41 },
  { code: 'JFK', city: 'New York', country: 'USA', lat: 40.64, lon: -73.78 },
  { code: 'BOS', city: 'Boston', country: 'USA', lat: 42.37, lon: -71.01 },
  { code: 'MIA', city: 'Miami', country: 'USA', lat: 25.8, lon: -80.29 },
  { code: 'ORD', city: 'Chicago', country: 'USA', lat: 41.98, lon: -87.9 },
  { code: 'SFO', city: 'San Francisco', country: 'USA', lat: 37.62, lon: -122.38 },
  { code: 'SEA', city: 'Seattle', country: 'USA', lat: 47.45, lon: -122.31 },
  { code: 'YYZ', city: 'Toronto', country: 'Canada', lat: 43.68, lon: -79.63 },
  { code: 'MEX', city: 'Mexico City', country: 'Mexico', lat: 19.44, lon: -99.07 },
  { code: 'GRU', city: 'São Paulo', country: 'Brazil', lat: -23.43, lon: -46.47 },
  { code: 'EZE', city: 'Buenos Aires', country: 'Argentina', lat: -34.82, lon: -58.54 },
  { code: 'JNB', city: 'Johannesburg', country: 'South Africa', lat: -26.13, lon: 28.23 },
  { code: 'DXB', city: 'Dubai', country: 'UAE', lat: 25.25, lon: 55.36 },
  { code: 'DEL', city: 'Delhi', country: 'India', lat: 28.56, lon: 77.1 },
  { code: 'SIN', city: 'Singapore', country: 'Singapore', lat: 1.36, lon: 103.99 },
  { code: 'HKG', city: 'Hong Kong', country: 'China', lat: 22.31, lon: 114.18 },
  { code: 'HND', city: 'Tokyo', country: 'Japan', lat: 35.55, lon: 139.78 },
  { code: 'ICN', city: 'Seoul', country: 'South Korea', lat: 37.46, lon: 126.44 },
  { code: 'SYD', city: 'Sydney', country: 'Australia', lat: -33.95, lon: 151.18 },
  { code: 'AKL', city: 'Auckland', country: 'New Zealand', lat: -37.01, lon: 174.79 },
  { code: 'KEF', city: 'Reykjavik', country: 'Iceland', lat: 63.99, lon: -22.61 },
  { code: 'ANC', city: 'Anchorage', country: 'USA', lat: 61.17, lon: -149.99 }
];

// Simplified unlabelled continent polygons [lon, lat] for clean radar rendering
const CONTINENTS = [
  [
    [-168, 71], [-140, 69], [-125, 49], [-105, 29], [-97, 19], [-83, 9],
    [-77, 10], [-80, 25], [-74, 41], [-64, 46], [-56, 52], [-79, 62],
    [-95, 69], [-135, 70]
  ],
  [
    [-81, 12], [-61, 10], [-50, 1], [-35, -6], [-40, -23], [-54, -35],
    [-68, -54], [-75, -46], [-71, -18], [-80, -3]
  ],
  [
    [-10, 36], [-9, 44], [3, 51], [10, 54], [28, 60], [31, 70],
    [14, 68], [5, 60], [-6, 54], [-9, 38]
  ],
  [
    [-17, 15], [12, 37], [32, 31], [43, 12], [51, 12], [40, -11],
    [32, -26], [18, -34], [12, -17], [8, 4], [-16, 11]
  ],
  [
    [28, 41], [40, 42], [60, 55], [90, 72], [140, 72], [170, 65],
    [142, 46], [130, 35], [121, 23], [105, 10], [98, 16], [78, 8],
    [70, 24], [56, 25], [48, 30], [35, 34]
  ],
  [
    [114, -22], [131, -12], [143, -11], [153, -28], [147, -39],
    [136, -35], [115, -34]
  ],
  [
    [166, -35], [178, -37], [176, -46], [167, -46]
  ]
];

const deg2rad = (d) => (d * Math.PI) / 180;
const rad2deg = (r) => (r * 180) / Math.PI;

function haversineKm(a, b) {
  const R = 6371;
  const dLat = deg2rad(b.lat - a.lat);
  const dLon = deg2rad(b.lon - a.lon);
  const lat1 = deg2rad(a.lat);
  const lat2 = deg2rad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function interpolateGreatCircle(origin, dest, t) {
  const lat1 = deg2rad(origin.lat);
  const lon1 = deg2rad(origin.lon);
  const lat2 = deg2rad(dest.lat);
  const lon2 = deg2rad(dest.lon);

  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const delta = 2 * Math.asin(Math.min(1, Math.sqrt(a)));

  if (delta < 1e-6) {
    return { lat: origin.lat, lon: origin.lon, bearing: 0 };
  }

  const sinDelta = Math.sin(delta);
  const wA = Math.sin((1 - t) * delta) / sinDelta;
  const wB = Math.sin(t * delta) / sinDelta;

  const x = wA * Math.cos(lat1) * Math.cos(lon1) + wB * Math.cos(lat2) * Math.cos(lon2);
  const y = wA * Math.cos(lat1) * Math.sin(lon1) + wB * Math.cos(lat2) * Math.sin(lon2);
  const z = wA * Math.sin(lat1) + wB * Math.sin(lat2);

  const lat = rad2deg(Math.atan2(z, Math.sqrt(x * x + y * y)));
  const lon = rad2deg(Math.atan2(y, x));

  // Heading toward next point along arc
  const t2 = Math.min(1, t + 0.02);
  const wA2 = Math.sin((1 - t2) * delta) / sinDelta;
  const wB2 = Math.sin(t2 * delta) / sinDelta;
  const x2 = wA2 * Math.cos(lat1) * Math.cos(lon1) + wB2 * Math.cos(lat2) * Math.cos(lon2);
  const y2 = wA2 * Math.cos(lat1) * Math.sin(lon1) + wB2 * Math.cos(lat2) * Math.sin(lon2);
  const z2 = wA2 * Math.sin(lat1) + wB2 * Math.sin(lat2);
  const latN = rad2deg(Math.atan2(z2, Math.sqrt(x2 * x2 + y2 * y2)));
  const lonN = rad2deg(Math.atan2(y2, x2));

  const yB = Math.sin(deg2rad(lonN - lon)) * Math.cos(deg2rad(latN));
  const xB =
    Math.cos(deg2rad(lat)) * Math.sin(deg2rad(latN)) -
    Math.sin(deg2rad(lat)) * Math.cos(deg2rad(latN)) * Math.cos(deg2rad(lonN - lon));
  const bearing = (rad2deg(Math.atan2(yB, xB)) + 360) % 360;

  return { lat, lon, bearing };
}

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

function getYesterdayKey(todayKey) {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function buildDailyShift(dateKey) {
  let seed = hashDate(`airtraffic:${dateKey}`);
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Ramp from short regional hops (Rounds 1-2) to long/polar routes (Rounds 3-5)
  const flights = [];
  const usedPairs = new Set();

  for (let r = 0; r < 5; r++) {
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const a = AIRPORTS[Math.floor(nextRand() * AIRPORTS.length)];
      const b = AIRPORTS[Math.floor(nextRand() * AIRPORTS.length)];
      if (a.code === b.code) continue;
      const key = `${a.code}-${b.code}`;
      if (usedPairs.has(key)) continue;

      const dist = haversineKm(a, b);
      const minKm = r < 2 ? 400 : r < 4 ? 3200 : 6200;
      const maxKm = r < 2 ? 2600 : r < 4 ? 7500 : 18000;

      if (dist >= minKm && dist <= maxKm) {
        usedPairs.add(key);
        // ~8s per round -> faster flight progression so it lands smoothly around 8s
        const durationMs = 8000;
        best = {
          round: r + 1,
          tier: r < 2 ? 'Regional Hop' : r < 4 ? 'Long-Haul' : 'Polar / Transoceanic',
          origin: a,
          destination: b,
          distanceKm: Math.round(dist),
          durationMs
        };
        break;
      }
    }

    if (!best) {
      const a = AIRPORTS[r % AIRPORTS.length];
      const b = AIRPORTS[(r * 5 + 3) % AIRPORTS.length];
      best = {
        round: r + 1,
        tier: r < 2 ? 'Regional Hop' : r < 4 ? 'Long-Haul' : 'Polar / Transoceanic',
        origin: a,
        destination: b,
        distanceKm: Math.round(haversineKm(a, b)),
        durationMs: 8000
      };
    }
    flights.push(best);
  }

  return {
    dayNumber: getDayNumber(dateKey),
    dateKey,
    flights
  };
}

function scorePin(pin, destination) {
  if (!pin) return { distanceKm: null, score: 0 };
  const dist = Math.round(haversineKm(pin, destination));
  const score = Math.max(0, Math.min(100, Math.round(100 - dist / 40)));
  return { distanceKm: dist, score };
}

function scoreToSquare(score) {
  if (score >= 85) return '🟩';
  if (score >= 60) return '🟨';
  if (score >= 30) return '🟧';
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

  const savedAll = getGameData('airtraffic') || {};
  let shift = buildDailyShift(activeDateKey);
  let state = null;
  let rafId = null;
  let roundStartTime = performance.now();

  function initStateForDate(targetDateKey) {
    shift = buildDailyShift(targetDateKey);
    state = savedAll[targetDateKey] || {
      roundIndex: 0,
      pin: null, // { lat, lon }
      results: [], // { originCode, originCity, destCode, destCity, pin, distanceKm, score }
      pendingReveal: null,
      status: 'playing' // 'playing' | 'done'
    };
    roundStartTime = performance.now();
  }

  function persist() {
    savedAll[activeDateKey] = state;
    setGameData('airtraffic', savedAll);
  }

  function getTotalScore() {
    return state.results.reduce((sum, r) => sum + r.score, 0);
  }

  function buildShareText() {
    const maxPts = shift.flights.length * 100;
    const total = getTotalScore();
    const squares = state.results.map((r) => scoreToSquare(r.score)).join('');
    const lines = state.results.map(
      (r, i) => `F${i + 1} (${r.originCode} → ${r.destCode}): ${r.distanceKm !== null ? `${r.distanceKm} km` : 'No pin'} (${r.score}/100)`
    );
    return `Knowzy Games — AirTraffic #${shift.dayNumber} (${total}/${maxPts})\n${squares}\n${lines.join('\n')}`;
  }

  function lonLatToCanvas(lon, lat, width, height) {
    const x = ((lon + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    return { x, y };
  }

  function canvasToLonLat(x, y, width, height) {
    const lon = Math.max(-180, Math.min(180, (x / width) * 360 - 180));
    const lat = Math.max(-85, Math.min(85, 90 - (y / height) * 180));
    return { lat, lon };
  }

  function resolveRound(flight, timedOut = false) {
    if (state.pendingReveal || state.status !== 'playing') return;
    const { distanceKm, score } = scorePin(state.pin, flight.destination);
    const entry = {
      originCode: flight.origin.code,
      originCity: flight.origin.city,
      destCode: flight.destination.code,
      destCity: flight.destination.city,
      destLat: flight.destination.lat,
      destLon: flight.destination.lon,
      pin: state.pin ? { ...state.pin } : null,
      distanceKm,
      score,
      timedOut
    };
    state.results.push(entry);
    state.pendingReveal = entry;
    persist();

    if (onToast) {
      if (!entry.pin) {
        onToast(`Flight landed! Drop a pin before touchdown next time (0 pts)`);
      } else {
        onToast(`${entry.distanceKm.toLocaleString()} km off → +${entry.score} pts`);
      }
    }

    render();
  }

  function nextFlight() {
    if (!state.pendingReveal) return;
    state.pendingReveal = null;
    state.pin = null;

    if (state.roundIndex + 1 >= shift.flights.length) {
      state.status = 'done';
      if (activeDateKey === todayKey) {
        markDailyComplete('airtraffic', todayKey);
        if (onDailyComplete) onDailyComplete();
      }
      if (getTotalScore() >= 375) {
        launchConfettiBurst();
      }
    } else {
      state.roundIndex += 1;
      roundStartTime = performance.now();
    }

    persist();
    render();
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);

    const draw = (now) => {
      const canvas = container.querySelector('#at-radar-canvas');
      if (canvas && state.status === 'playing') {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(280, Math.round(rect.width));
        const height = Math.max(190, Math.round(rect.height));

        if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
        }

        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        // Radar ocean background
        ctx.fillStyle = '#0c192c';
        ctx.fillRect(0, 0, width, height);

        // Subtle graticule grid (unlabelled)
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        for (let lon = -150; lon <= 150; lon += 30) {
          const p1 = lonLatToCanvas(lon, -85, width, height);
          const p2 = lonLatToCanvas(lon, 85, width, height);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
        for (let lat = -60; lat <= 60; lat += 30) {
          const p1 = lonLatToCanvas(-180, lat, width, height);
          const p2 = lonLatToCanvas(180, lat, width, height);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }

        // Unlabelled land silhouettes
        ctx.fillStyle = '#1e3552';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        CONTINENTS.forEach((poly) => {
          ctx.beginPath();
          poly.forEach(([lon, lat], idx) => {
            const pt = lonLatToCanvas(lon, lat, width, height);
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });

        const flight = shift.flights[state.roundIndex];
        const elapsed = now - roundStartTime;
        const progress = state.pendingReveal
          ? 1
          : Math.min(1, Math.max(0, elapsed / flight.durationMs));

        // Draw great-circle path
        const arcSteps = 64;
        ctx.beginPath();
        for (let i = 0; i <= arcSteps; i++) {
          const t = i / arcSteps;
          const pt = interpolateGreatCircle(flight.origin, flight.destination, t);
          const pos = lonLatToCanvas(pt.lon, pt.lat, width, height);
          if (i === 0) ctx.moveTo(pos.x, pos.y);
          else ctx.lineTo(pos.x, pos.y);
        }
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);

        // Draw traveled trail
        ctx.beginPath();
        const trailSteps = Math.max(1, Math.floor(arcSteps * progress));
        for (let i = 0; i <= trailSteps; i++) {
          const t = (i / arcSteps) * progress;
          const pt = interpolateGreatCircle(flight.origin, flight.destination, t);
          const pos = lonLatToCanvas(pt.lon, pt.lat, width, height);
          if (i === 0) ctx.moveTo(pos.x, pos.y);
          else ctx.lineTo(pos.x, pos.y);
        }
        ctx.strokeStyle = '#06d6a0';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Origin marker (known)
        const origPos = lonLatToCanvas(flight.origin.lon, flight.origin.lat, width, height);
        ctx.fillStyle = '#06d6a0';
        ctx.beginPath();
        ctx.arc(origPos.x, origPos.y, 5, 0, Math.PI * 2);
        ctx.fill();

        // Player dropped pin
        const activePin = state.pendingReveal ? state.pendingReveal.pin : state.pin;
        if (activePin) {
          const pinPos = lonLatToCanvas(activePin.lon, activePin.lat, width, height);
          ctx.fillStyle = '#ff5a5f';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pinPos.x, pinPos.y, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Reveal true destination & line on post-guess reveal
        if (state.pendingReveal) {
          const destPos = lonLatToCanvas(
            state.pendingReveal.destLon,
            state.pendingReveal.destLat,
            width,
            height
          );
          ctx.fillStyle = '#ffd166';
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(destPos.x, destPos.y, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          if (state.pendingReveal.pin) {
            const pinPos = lonLatToCanvas(
              state.pendingReveal.pin.lon,
              state.pendingReveal.pin.lat,
              width,
              height
            );
            ctx.strokeStyle = '#ff5a5f';
            ctx.setLineDash([3, 3]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(pinPos.x, pinPos.y);
            ctx.lineTo(destPos.x, destPos.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }

        // Plane icon moving along great circle
        const planePosData = interpolateGreatCircle(flight.origin, flight.destination, progress);
        const planePos = lonLatToCanvas(planePosData.lon, planePosData.lat, width, height);

        ctx.save();
        ctx.translate(planePos.x, planePos.y);
        ctx.rotate(deg2rad(planePosData.bearing));
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#0c192c';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(6.5, 6);
        ctx.lineTo(0, 3);
        ctx.lineTo(-6.5, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Update flight progress label
        const progEl = container.querySelector('#at-progress-label');
        if (progEl && !state.pendingReveal) {
          progEl.textContent = `In Flight: ${Math.round(progress * 100)}%`;
        }

        ctx.restore();

        if (!state.pendingReveal && progress >= 1) {
          resolveRound(flight, true);
          return;
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
  }

  function render() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    const isYesterday = activeDateKey === yesterdayKey;
    const isDone = state.status === 'done';
    const maxPts = shift.flights.length * 100;
    const totalScore = getTotalScore();
    const flight = shift.flights[Math.min(state.roundIndex, shift.flights.length - 1)];
    const reveal = state.pendingReveal;

    container.innerHTML = `
      <div class="cs-wrapper">
        <div class="cs-header">
          <button id="at-back" class="btn-secondary" style="padding:6px 12px;font-size:0.85rem;">← Hub</button>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="at-tab-today" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${!isYesterday ? 'background:var(--yellow);' : ''}">Today</button>
            <button id="at-tab-yesterday" class="btn-secondary" style="padding:5px 10px;font-size:0.78rem;${isYesterday ? 'background:var(--yellow);' : ''}">Yesterday</button>
          </div>
          <span class="cs-attempts">
            ${isDone ? `Score: <strong>${totalScore} / ${maxPts}</strong>` : `Flight: <strong>${Math.min(state.roundIndex + 1, shift.flights.length)} / ${shift.flights.length}</strong>`}
          </span>
        </div>

        ${!isDone ? `
          <div class="cs-prompt-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
              <span style="font-size:0.74rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:var(--text-muted);">
                ${flight.tier}${isYesterday ? " · Yesterday's Shift" : ''}
              </span>
              <span id="at-progress-label" style="font-size:0.76rem;font-weight:800;">
                ${reveal ? 'Landed' : 'In Flight: 0%'}
              </span>
            </div>
            <div class="cs-prompt-title">Departing: ${flight.origin.city} (${flight.origin.code})</div>
            <div class="cs-instructions">
              ${reveal ? '' : 'Tap or click the unlabelled radar map to drop your destination pin before touchdown.'}
            </div>
          </div>

          <div style="border:2px solid var(--border-color);border-radius:14px;overflow:hidden;background:#0c192c;box-shadow:var(--shadow-sm);margin-bottom:12px;">
            <canvas
              id="at-radar-canvas"
              style="display:block;width:100%;height:250px;cursor:${reveal ? 'default' : 'crosshair'};touch-action:none;"
            ></canvas>
          </div>

          ${!reveal ? `
            <button id="at-submit" class="btn-primary cs-submit-btn">
              ${state.pin ? 'Lock In Destination Pin' : 'Drop a Pin on the Map to Lock In'}
            </button>
          ` : `
            <div class="cs-prompt-card" style="margin-bottom:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
                <div class="cs-prompt-title" style="margin:0;">
                  Destination: ${reveal.destCity} (${reveal.destCode})
                </div>
                <span class="cs-match-pill ${reveal.score >= 80 ? 'perfect' : ''}">
                  +${reveal.score} pts
                </span>
              </div>
              <div style="font-size:0.86rem;color:var(--text-muted);">
                ${reveal.distanceKm !== null
                  ? `Your pin was <strong>${reveal.distanceKm.toLocaleString()} km</strong> from ${reveal.destCode} · Route length: ${flight.distanceKm.toLocaleString()} km`
                  : 'No pin dropped before touchdown'}
              </div>
            </div>

            <button id="at-next" class="btn-primary cs-submit-btn">
              ${state.roundIndex + 1 >= shift.flights.length ? 'Finish Shift & See Score' : `Next Flight (${state.roundIndex + 2} of ${shift.flights.length}) →`}
            </button>
          `}
        ` : `
          <div class="cs-prompt-card">
            <div class="cs-prompt-title">✈️ Shift Complete — ${totalScore} / ${maxPts} pts</div>
            <div class="cs-instructions" style="margin-bottom:14px;">
              5 flights logged across regional hops and great-circle routes.
            </div>
            <div class="cs-end-actions">
              <button id="at-share" class="btn-primary" style="flex:1;">Share Result</button>
              <button id="at-hub" class="btn-secondary">Back to Hub</button>
            </div>
          </div>
        `}

        ${state.results.length > 0 ? `
          <div class="cs-history">
            <h4>Flight Log</h4>
            ${state.results.map((r, idx) => `
              <div class="cs-history-row">
                <span>
                  <strong>F${idx + 1}:</strong> ${r.originCode} → ${r.destCode} (${r.destCity})
                  ${r.distanceKm !== null ? ` · ${r.distanceKm.toLocaleString()} km off` : ' · Missed timer'}
                </span>
                <span class="cs-match-pill ${r.score >= 80 ? 'perfect' : ''}">${r.score} pts</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;

    container.querySelector('#at-back').addEventListener('click', onExit);
    container.querySelector('#at-tab-today').addEventListener('click', () => {
      if (activeDateKey === todayKey) return;
      activeDateKey = todayKey;
      initStateForDate(activeDateKey);
      render();
    });
    container.querySelector('#at-tab-yesterday').addEventListener('click', () => {
      if (activeDateKey === yesterdayKey) return;
      activeDateKey = yesterdayKey;
      initStateForDate(activeDateKey);
      render();
    });

    if (!isDone) {
      const canvas = container.querySelector('#at-radar-canvas');
      if (canvas && !reveal) {
        canvas.addEventListener('pointerdown', (e) => {
          const rect = canvas.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          state.pin = canvasToLonLat(x, y, rect.width, rect.height);
          const submitBtn = container.querySelector('#at-submit');
          if (submitBtn) submitBtn.textContent = 'Lock In Destination Pin';
        });
      }

      if (!reveal) {
        container.querySelector('#at-submit')?.addEventListener('click', () => {
          if (!state.pin) {
            if (onToast) onToast('Tap the radar map to place your destination pin first');
            return;
          }
          resolveRound(flight, false);
        });
        roundStartTime = performance.now();
        startLoop();
      } else {
        container.querySelector('#at-next')?.addEventListener('click', nextFlight);
      }
    } else {
      container.querySelector('#at-share')?.addEventListener('click', () => {
        shareResult({
          title: `AirTraffic #${shift.dayNumber}`,
          text: buildShareText(),
          gameId: 'airtraffic',
          onToast
        });
      });
      container.querySelector('#at-hub')?.addEventListener('click', onExit);
    }
  }

  initStateForDate(activeDateKey);
  render();

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
  };
}
