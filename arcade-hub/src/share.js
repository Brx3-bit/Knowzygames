export async function shareResult({ title, text, gameId, onToast }) {
  const url = `${window.location.origin}/?game=${gameId}`;
  const fullText = `${title}\n${text}\n${url}`;

  if (navigator.share) {
    try {
      await navigator.share({ title, text: fullText });
      return;
    } catch {
      // Fallback to clipboard if user cancels or share fails
    }
  }

  try {
    await navigator.clipboard.writeText(fullText);
    if (onToast) onToast('Result copied to clipboard!');
  } catch {
    if (onToast) onToast('Unable to copy result.');
  }
}
