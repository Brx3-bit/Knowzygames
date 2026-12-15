const MAP_POOL = [
  {
    id: 'map_1812_hindoostan',
    title: 'Arrowsmith & Lewis Regional Survey',
    region: 'South Asia & Indian Subcontinent',
    clue: 'Early regional cartography mapping rivers, provinces, and coastal trade routes before modern rail lines.',
    year: 1812,
    imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Hindoostanmap1812.jpg?width=1200'
  },
  {
    id: 'map_1861_civil_war_theater',
    title: 'US Theater & Border Survey',
    region: 'United States',
    clue: 'Mid-19th-century American campaign and territorial chart across eastern and western states.',
    year: 1861,
    imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Civil_War,_1861-1862_LOC_91684691.jpg?width=1200'
  },
  {
    id: 'map_1944_normandy',
    title: 'Normandy Front Campaign Map',
    region: 'Western Europe',
    clue: 'Allied operational map of northwestern France showing coastal sectors and inland push lines.',
    year: 1944,
    imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Map_of_the_Normandy_Front,_2_July_1944.jpg?width=1200'
  },
  {
    id: 'map_1775_boston',
    title: 'Boston Harbor & Vicinity Chart',
    region: 'New England',
    clue: '18th-century coastal and harbor map of Boston, surrounding peninsulas, and islands.',
    year: 1775,
    imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/Map_of_Boston_and_vicinity_1775.jpg?width=1200'
  }
];

function sanitizeYearText(str) {
  return String(str || '').replace(/\b(1[5-9]\d{2}|20\d{2})\b/g, 'the era').replace(/\s{2,}/g, ' ').trim();
}

function hashDate(dateKey) {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

async function generateRegionalYearFact({ region, mapTitle, year, targetYear }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const fallbackFact = `In ${year}, ${region} experienced major regional events around the period of "${mapTitle}" (${targetYear}).`;

  if (!apiKey) return fallbackFact;

  const promptText = [
    `Write ONE concise, engaging historical trivia fact (1–2 sentences, max 45 words) specifically about the year ${year} in the geographic area of "${region}" (shown on "${mapTitle}").`,
    `Focus strictly on events, infrastructure, borders, culture, or milestones in that region during ${year}. Do not mention guessing, points, or game mechanics.`
  ].join('\n');

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            temperature: 0.7
          }
        })
      }
    );

    if (!geminiRes.ok) return fallbackFact;
    const data = await geminiRes.json();
    const factText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return factText || fallbackFact;
  } catch {
    return fallbackFact;
  }
}

export default async function handler(req, res) {
  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const year = Number(body.year);
      const targetYear = Number(body.targetYear) || year;
      const region = String(body.region || 'the mapped region').trim();
      const mapTitle = sanitizeYearText(body.mapTitle || 'Historical Map');

      if (!Number.isFinite(year)) {
        return res.status(400).json({ error: 'Valid year is required' });
      }

      const fact = await generateRegionalYearFact({
        region,
        mapTitle,
        year: Math.round(year),
        targetYear: Math.round(targetYear)
      });

      return res.status(200).json({ year: Math.round(year), region, fact });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to generate fact' });
    }
  }

  const dateParam = typeof req.query?.date === 'string' ? req.query.date : '';
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
    ? dateParam
    : new Date().toISOString().slice(0, 10);

  const epoch = new Date('2024-08-08T00:00:00Z').getTime();
  const current = new Date(`${dateKey}T00:00:00Z`).getTime();
  const dayNumber = Math.max(1, Math.floor((current - epoch) / 86400000) + 1);

  const seed = hashDate(dateKey);
  const pool = [...MAP_POOL];
  const rounds = [];

  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const idx = (seed + i * 7) % pool.length;
    const item = pool[idx];
    rounds.push({
      ...item,
      title: sanitizeYearText(item.title),
      clue: sanitizeYearText(item.clue)
    });
    pool.splice(idx, 1);
  }

  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).json({
    dayNumber,
    dateKey,
    title: 'Historical Map Time',
    minYear: 1500,
    maxYear: 2000,
    rounds
  });
}
