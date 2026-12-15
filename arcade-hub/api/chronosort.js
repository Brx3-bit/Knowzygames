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
    'Movie release years or box office earnings',
    'Historical inventions and tech milestones',
    'World geography (area, elevation, population, or coastline)',
    'Video game or music album release years',
    'Animals by top speed, lifespan, or weight',
    'Famous landmarks or skyscrapers by height or year built',
    'Sports records, founding years, or stadium sizes',
    'Space exploration milestones or planetary facts'
  ];
  const theme = themes[dayNumber % themes.length];

  const promptText = [
    `Create a daily trivia ordering puzzle for ChronoSort #${dayNumber} (${dateKey}).`,
    `Theme: ${theme}.`,
    `Return ONLY valid JSON with this exact shape:`,
    `{`,
    `  "prompt": "Order by ... (Smallest to Largest or Earliest to Latest)",`,
    `  "lowLabel": "SHORT UPPERCASE LABEL",`,
    `  "highLabel": "SHORT UPPERCASE LABEL",`,
    `  "items": [`,
    `    { "name": "Item 1", "value": 100, "displayValue": "100" }`,
    `  ]`,
    `}`,
    `Rules: Include exactly 6 well-known items with distinct numeric values (no ties), ordered from lowest to highest value.`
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
            temperature: 0.7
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

    if (!Array.isArray(parsed.items) || parsed.items.length !== 6) {
      return res.status(500).json({ error: 'Invalid puzzle item count' });
    }

    const sortedItems = [...parsed.items]
      .map((item, i) => ({
        id: `cs_${dateKey}_${i + 1}`,
        name: String(item.name),
        value: Number(item.value),
        displayValue: String(item.displayValue)
      }))
      .sort((a, b) => a.value - b.value);

    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({
      dayNumber,
      dateKey,
      prompt: String(parsed.prompt),
      lowLabel: String(parsed.lowLabel || 'LOWEST').toUpperCase(),
      highLabel: String(parsed.highLabel || 'HIGHEST').toUpperCase(),
      items: sortedItems
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to generate puzzle' });
  }
}
