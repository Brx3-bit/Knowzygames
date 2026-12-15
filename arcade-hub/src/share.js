export async function shareResult({ title, text, gameId, onToast }) {
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const shareUrl = gameId ? `${baseUrl}?game=${encodeURIComponent(gameId)}` : baseUrl;
  const fullMessage = `◈ ${text}\n${shareUrl}`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: title || 'Knowzy Games',
        text: `◈ ${text}`,
        url: shareUrl
      });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  try {
    await navigator.clipboard.writeText(fullMessage);
    if (onToast) onToast('Result & link copied to clipboard!');
  } catch {
    if (onToast) onToast('Unable to copy result automatically.');
  }
}
