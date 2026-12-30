import './androidPresentation.css';

export function initAndroidViewport() {
  const container = document.getElementById('game-container');
  if (!container) throw new Error('Missing game-container');
  document.body.classList.add('android');
  const viewport = document.createElement('div');
  viewport.id = 'android-viewport';
  const scroll = document.createElement('div');
  scroll.id = 'android-scroll';
  scroll.appendChild(container);
  viewport.appendChild(scroll);
  document.body.appendChild(viewport);
  window.addEventListener('resize', () => {
    const input = document.activeElement;
    if (input instanceof HTMLInputElement && container.contains(input)) {
      requestAnimationFrame(() => input.scrollIntoView({ block: 'center', inline: 'nearest' }));
    }
  });
}

export function setAndroidPresentation(arena: boolean, menuHeight = 760, waiting = false) {
  const container = document.getElementById('game-container');
  const scroll = document.getElementById('android-scroll');
  if (!container || !scroll) throw new Error('Android viewport is not initialized');
  document.body.classList.toggle('android-arena', arena);
  document.body.classList.toggle('android-waiting', waiting);
  container.style.height = arena || waiting ? '100%' : `${menuHeight}px`;
  if (!arena) scroll.scrollTo(0, 0);
}
