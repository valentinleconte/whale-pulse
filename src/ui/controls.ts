export interface ControlHandlers {
  canPause: boolean;
  onPause(paused: boolean): void;
  onVolume(v: number): void; // 0..1
  onMute(muted: boolean): void;
  onMenu(): void;
}

/**
 * Small bar, bottom-centre, that fades out when the mouse is still.
 * Keys: Space = pause (replay), M = mute, ↑/↓ = volume, Esc = menu.
 */
export function showControls(el: HTMLElement, h: ControlHandlers): void {
  let paused = false;
  let muted = false;
  let volume = 0.8;
  el.innerHTML = `
    ${h.canPause ? '<button id="c-pause" title="Pause (Space)">❚❚</button>' : ''}
    <button id="c-mute" title="Mute (M)">🔊</button>
    <input id="c-vol" type="range" min="0" max="1" step="0.05" value="${volume}" title="Volume (↑/↓)" aria-label="Volume" />
    <button id="c-menu" title="Menu (Esc)">Menu</button>`;
  const $ = <T extends HTMLElement>(id: string) => el.querySelector<T>(`#${id}`);
  const setPause = (p: boolean) => {
    if (!h.canPause) return;
    paused = p;
    $('c-pause')!.textContent = p ? '▶' : '❚❚';
    h.onPause(p);
  };
  const setMute = (m: boolean) => {
    muted = m;
    $('c-mute')!.textContent = m ? '🔇' : '🔊';
    h.onMute(m);
  };
  const setVolume = (v: number) => {
    volume = Math.min(1, Math.max(0, v));
    $<HTMLInputElement>('c-vol')!.value = String(volume);
    h.onVolume(volume);
    if (muted && volume > 0) setMute(false);
  };
  $('c-pause')?.addEventListener('click', () => setPause(!paused));
  $('c-mute')!.addEventListener('click', () => setMute(!muted));
  $<HTMLInputElement>('c-vol')!.addEventListener('input', (e) => setVolume(Number((e.target as HTMLInputElement).value)));
  $('c-menu')!.addEventListener('click', h.onMenu);
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement && e.key.startsWith('Arrow')) return; // the slider moves itself
    if (e.code === 'Space') { e.preventDefault(); setPause(!paused); }
    else if (e.key === 'm' || e.key === 'M') setMute(!muted);
    else if (e.key === 'ArrowUp') setVolume(volume + 0.1);
    else if (e.key === 'ArrowDown') setVolume(volume - 0.1);
    else if (e.key === 'Escape') h.onMenu();
  });

  // fade out after 2.5 s without mouse movement
  let idle: ReturnType<typeof setTimeout>;
  const wake = () => {
    el.classList.remove('idle');
    clearTimeout(idle);
    idle = setTimeout(() => el.classList.add('idle'), 2500);
  };
  addEventListener('mousemove', wake);
  addEventListener('pointerdown', wake); // touch screens have no mouse to move
  addEventListener('keydown', wake);
  el.style.display = '';
  wake();
}
