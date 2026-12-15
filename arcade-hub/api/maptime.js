const MAP_POOL = [
  {
    id: 'map_1689_world',
    title: 'Amsterdam World Chart',
    region: 'Global & European Maritime Trade',
    clue: 'Late 17th-century chart showing early coastal mapping and sea lanes.',
    year: 1689,
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3e/World_Map_1689.JPG/1280px-World_Map_1689.JPG'
  },
  {
    id: 'map_1812_hindoostan',
    title: 'Arrowsmith & Lewis South Asia Map',
    region: 'South Asia & Indian Subcontinent',
    clue: 'Early 19th-century regional survey before modern rail networks.',
    year: 1812,
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8b/Map_of_Hindoostan_1812.jpg/1280px-Map_of_Hindoostan_1812.jpg'
  },
  {
    id: 'map_1861_civil_war',
    title: 'US Theater & Border Survey',
    region: 'United States',
    clue: 'Mid-19th-century American cartography around the outbreak of the Civil War.',
    year: 1861,
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/23/US_Civil_War_map.jpg/1280px-US_Civil_War_map.jpg'
  },
  {
    id: 'map_1888_central_america',
    title: 'Central America & Isthmus Chart',
    region: 'Central America',
    clue: 'Late-19th-century regional map from the era of canal debates.',
    year: 1888,
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5d/Central_America_1888.jpg/1280px-Central_America_1888.jpg'
  },
  {
    id: 'map_1919_greater_us',
    title: 'Historical-Geographical US Series',
    region: 'United States',
    clue: 'Early 20th-century classroom & historical geography plate.',
    year: 1919,
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9a/Greater_United_States_1919.jpg/1280px-Greater_United_States_1919.jpg'
  },
  {
    id: 'map_1944_dday',
    title: 'Western Europe Campaign Map',
    region: 'Western Europe',
    clue: 'Mid-20th-century Allied military situation map from WWII.',
    year: 1944,
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0a/Normandy_1944_map.jpg/1280px-Normandy_1944_map.jpg'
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

async function generateRegionalYearFact({ region, mapTitle, year, targetYear }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const fallbackFact = `In ${year}, ${region} was shaped by major regional developments reflected around the era of "${mapTitle}" (${targetYear}).`;

  if (!apiKey) return fallbackFact;

  const promptText = [
    `Write ONE concise, engaging historical trivia fact (1–2 sentences, max 45 words) specifically about the year ${year} in the geographic area of "${region}" (shown on the map "${mapTitle}").`,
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
      const mapTitle = String(body.mapTitle || 'Historical Map').trim();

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
    rounds.push(pool[idx]);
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
