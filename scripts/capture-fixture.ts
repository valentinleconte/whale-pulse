/** Records real BTC trades from Hyperliquid so tests run against the true message shape. */
import { writeFileSync } from 'node:fs';
import { HL_WS_URL } from '../src/config';

const N = Number(process.argv[2] ?? 200);
const out: unknown[] = [];
const ws = new WebSocket(HL_WS_URL);
ws.onopen = () => ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: 'BTC' } }));
ws.onmessage = (m) => {
  const msg = JSON.parse(String(m.data));
  if (msg.channel !== 'trades') return;
  out.push(...msg.data);
  process.stdout.write(`\r${out.length}/${N}`);
  if (out.length >= N) {
    writeFileSync('tests/fixtures/ws-trades.json', JSON.stringify(out.slice(0, N), null, 1));
    console.log('\nsaved tests/fixtures/ws-trades.json');
    ws.close();
    process.exit(0);
  }
};
setTimeout(() => { console.error('timeout'); process.exit(1); }, 120_000);
