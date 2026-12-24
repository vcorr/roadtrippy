import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Ask, plan } from './lib/plan.js';

try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch { /* no .env: use the environment */ }
const KEY = process.env.GRAPHHOPPER_API_KEY;
const FILES = { '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'], '/core.js': ['core.js', 'text/javascript'], '/base.json': ['base.json', 'application/json'], '/vendor/leaflet.js': ['vendor/leaflet.js', 'text/javascript'], '/vendor/leaflet.css': ['vendor/leaflet.css', 'text/css'] };

const json = (res, code, body) => res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/plan') {
    const q = url.searchParams.get('q')?.trim();
    if (!q) return json(res, 400, { error: 'Tell me where you are going.' });
    if (!KEY) return json(res, 503, { error: 'The server has no GRAPHHOPPER_API_KEY yet. See the README.' });
    try { return json(res, 200, await plan(q, KEY)); } catch (e) {
      if (e instanceof Ask) return json(res, 422, { error: e.message });
      console.error(e.message);
      if (/graphhopper.*429/.test(e.message)) return json(res, 503, { error: 'The map service only allows a few searches a minute. Wait a minute and try again.' });
      if (/changing forecasts/.test(e.message)) return json(res, 503, { error: e.message });
      return json(res, 502, { error: 'A map or weather service did not answer. Try again in a moment.' });
    }
  }
  const f = Object.hasOwn(FILES, url.pathname) && FILES[url.pathname];
  if (!f) return res.writeHead(404).end('Not found');
  res.writeHead(200, { 'content-type': `${f[1]}; charset=utf-8`, 'cache-control': 'no-cache' }).end(await readFile(new URL(`public/${f[0]}`, import.meta.url)));
});

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const port = process.env.PORT ?? 8000;
  const host = process.env.HOST ?? '127.0.0.1';
  server.listen(port, host, () => console.log(`RoadTrippy: http://${host}:${port}`));
}
