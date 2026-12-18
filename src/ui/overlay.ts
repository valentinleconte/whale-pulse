export interface Choice {
  mode: 'live' | 'replay';
  date: string;
  speed: number;
  start: 'day' | 'peak';
}

export interface ReplayIndexEntry { date: string; orders: number; movers: number; incomplete: number }

/** Reads ?mode=live|replay&date=YYYY-MM-DD&speed=10|60&start=day|peak (defaults: live, newest day, 60×, day). */
export function readParams(search: string, days: ReplayIndexEntry[]): Choice {
  const p = new URLSearchParams(search);
  const date = days.some((d) => d.date === p.get('date')) ? p.get('date')! : (days[0]?.date ?? '');
  const speed = p.get('speed') === '10' ? 10 : 60;
  const mode = p.get('mode') === 'replay' && date ? 'replay' : 'live';
  return { mode, date, speed, start: p.get('start') === 'peak' ? 'peak' : 'day' };
}

/** Full-screen start screen. Sound can only start after a click (browser rule). */
export function showOverlay(el: HTMLElement, days: ReplayIndexEntry[], initial: Choice, onStart: (c: Choice) => void): void {
  const opt = (v: string, label: string, sel: boolean) => `<option value="${v}"${sel ? ' selected' : ''}>${label}</option>`;
  el.innerHTML = `
    <div class="card">
      <h1>whale-pulse</h1>
      <p>The BTC orders of Hyperliquid's top traders that move the market, as sound and light.<br/>
      The heartbeat is the money they trade. Green rings are buys, red are sells, white flashes are liquidations.</p>
      <div class="row">
        <select id="mode">${opt('live', 'Live', initial.mode === 'live')}${opt('replay', 'Replay a past day', initial.mode === 'replay')}</select>
        <select id="date">${days.map((d) => opt(d.date, `${d.date} · ${d.movers} big orders`, d.date === initial.date)).join('')}</select>
        <select id="speed">${opt('10', '10×', initial.speed === 10)}${opt('60', '60×', initial.speed === 60)}</select>
        <select id="start">${opt('peak', 'from the busiest moment', initial.start === 'peak')}${opt('day', 'from the start of the day', initial.start === 'day')}</select>
      </div>
      <button id="go">Click to listen</button>
      <small>Descriptive only — not a trading signal, not advice.</small>
    </div>`;
  const $ = <T extends HTMLElement>(id: string) => el.querySelector<T>(`#${id}`)!;
  const sync = () => {
    const replay = $<HTMLSelectElement>('mode').value === 'replay';
    $('date').style.display = replay ? '' : 'none';
    $('speed').style.display = replay ? '' : 'none';
    $('start').style.display = replay ? '' : 'none';
  };
  if (!days.length) $<HTMLSelectElement>('mode').disabled = true;
  $('mode').addEventListener('change', sync);
  sync();
  $('go').addEventListener('click', () => {
    const c: Choice = {
      mode: $<HTMLSelectElement>('mode').value as Choice['mode'],
      date: $<HTMLSelectElement>('date').value,
      speed: Number($<HTMLSelectElement>('speed').value),
      start: $<HTMLSelectElement>('start').value as Choice['start'],
    };
    const q = c.mode === 'live' ? '?mode=live' : `?mode=replay&date=${c.date}&speed=${c.speed}&start=${c.start}`;
    history.replaceState(null, '', q);
    el.style.display = 'none';
    onStart(c);
  });
}

/** Says plainly what didn't load, with one button to get out of it. */
export function showError(el: HTMLElement, message: string, action: string, onAction: () => void): void {
  el.innerHTML = '<div class="card" role="alert"><h1>whale-pulse</h1><p></p><button></button></div>';
  el.querySelector('p')!.textContent = message;
  const b = el.querySelector('button')!;
  b.textContent = action;
  b.addEventListener('click', onAction);
  el.style.display = '';
}
