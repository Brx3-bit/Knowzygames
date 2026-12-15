export async function shareResult({ title, text, gameId, onToast }) {
  const url = `${window.location.origin}/?game=${gameId}`;
  const fullText = `${text}\n${url}`;

  if (navigator.share) {
    try {
      await navigator.share({ text: fullText });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }

  try {
    await navigator.clipboard.writeText(fullText);
    if (onToast) onToast('Result copied to clipboard!');
  } catch {
    if (onToast) onToast('Could not copy result.');
  }
}
