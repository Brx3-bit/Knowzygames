export default async function handler(req, res) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Missing GEMINI_API_KEY on server' });
  }

  const dateParam = typeof req.query?.date === 'string' ? req.query.date : '';
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
    ? dateParam
    : new Date().toISOString().slice(0, 10);

  const epoch = new Date('2024-08-08T00:00:00Z').getTime();
  const current = new Date(`${dateKey}T00:00:00Z`).getTime();
  const dayNumber = Math.max(1, Math.floor((current - epoch) / 86400000) + 1);

  const themes = [
    'Box office lifetime grosses in USD',
    'Mountain peak elevations in meters',
    'Animal top speeds in mph',
    'Video game or movie release years',
    'Country populations in millions',
    'Building or tower heights in meters',
    'Album or song release years',
    'Planet or moon diameters in km'
  ];
  const metricTheme = themes[dayNumber % themes.length];

  const promptText = [
    `Create a daily Higher/Lower trivia game for Knowzy Games (#${dayNumber}, ${dateKey}).`,
    `Metric theme: ${metricTheme}.`,
    `Return ONLY valid JSON with this exact shape:`,
    `{`,
    `  "title": "Short catchy title, e.g. Box Office Showdown",`,
    `  "metricLabel": "Clear label, e.g. Worldwide Box Office",`,
    `  "items": [`,
    `    { "name": "Item Name", "value": 1200, "displayValue": "$1.2B" }`,
    `  ]`,
    `}`,
    `Rules: Include exactly 7 well-known items with distinct numeric values (no ties). Do NOT sort them; keep them mixed in order so Higher and Lower both appear naturally across the 6 rounds.`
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
            responseMimeType: 'application/json',
            temperature: 0.75
          }
        })
      }
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return res.status(502).json({ error: `Gemini request failed: ${errText}` });
    }

    const data = await geminiRes.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(rawJson);

    if (!Array.isArray(parsed.items) || parsed.items.length !== 7) {
      return res.status(500).json({ error: 'Expected exactly 7 items' });
    }

    const items = parsed.items.map((item, idx) => ({
      id: `ou_${dateKey}_${idx + 1}`,
      name: String(item.name),
      value: Number(item.value),
      displayValue: String(item.displayValue)
    }));

    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({
      dayNumber,
      dateKey,
      title: String(parsed.title || 'Higher or Lower'),
      metricLabel: String(parsed.metricLabel || metricTheme),
      items
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to generate puzzle' });
  }
}
