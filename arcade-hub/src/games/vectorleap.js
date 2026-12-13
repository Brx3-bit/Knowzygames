export function mount(container, { onExit }) {
  container.innerHTML = `
    <div style="padding: 32px; background: var(--surface); border-radius: var(--radius); text-align: center;">
      <h2>Module Ready</h2>
      <p style="color: var(--text-muted); margin: 12px 0 20px;">Ready to build this game engine.</p>
      <button id="tmp-back" class="btn-secondary">← Back to Hub</button>
    </div>
  `;
  container.querySelector('#tmp-back').addEventListener('click', onExit);
  return () => {}; // Cleanup hook
}
