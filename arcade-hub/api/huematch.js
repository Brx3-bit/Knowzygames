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

  const promptText = [
    `Create a 3-round color matching daily puzzle for Knowzy Games (#${dayNumber}, ${dateKey}).`,
    `Each round names a specific everyday physical object or food/brand/nature item (e.g., "Ripe Strawberry", "Classic Yellow School Bus", "Cobalt Mug", "Matcha Latte", "Terracotta Pot", "Tennis Ball") and gives its realistic hex color.`,
    `Return ONLY valid JSON with this exact shape:`,
    `{`,
    `  "title": "Short title, e.g. Everyday Palette",`,
    `  "rounds": [`,
    `    { "item": "Everyday Item Name", "hint": "Short clue or context", "hex": "#D93829" }`,
    `  ]`,
    `}`,
    `Rules: Include exactly 3 varied rounds with distinct hues/shades and valid 6-digit #RRGGBB hex codes.`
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

    if (!Array.isArray(parsed.rounds) || parsed.rounds.length !== 3) {
      return res.status(500).json({ error: 'Expected exactly 3 rounds' });
    }

    const rounds = parsed.rounds.map((r, idx) => {
      const cleanHex = /^#[0-9A-Fa-f]{6}$/.test(String(r.hex || '').trim())
        ? String(r.hex).trim().toUpperCase()
        : '#D9534F';
      return {
        id: `hm_${dateKey}_${idx + 1}`,
        item: String(r.item || `Everyday Item #${idx + 1}`),
        hint: String(r.hint || 'Match the true color of this item'),
        hex: cleanHex
      };
    });

    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({
      dayNumber,
      dateKey,
      title: String(parsed.title || 'Everyday HueMatch'),
      rounds
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to generate color puzzle' });
  }
}
