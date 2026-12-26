import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Ask, plan } from './lib/plan.js';
import { TEXT } from './public/text.js';

try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch { /* no .env: use the environment */ }
const KEY = process.env.GRAPHHOPPER_API_KEY;
const FILES = { '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'], '/core.js': ['core.js', 'text/javascript'], '/text.js': ['text.js', 'text/javascript'], '/places.js': ['places.js', 'text/javascript'], '/base.json': ['base.json', 'application/json'], '/vendor/leaflet.js': ['vendor/leaflet.js', 'text/javascript'], '/vendor/leaflet.css': ['vendor/leaflet.css', 'text/css'] };

const json = (res, code, body) => res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/plan') {
    const T = url.searchParams.get('lang') === 'en' ? TEXT.en : TEXT.fi;
    const [from, to] = ['from', 'to'].map((k) => url.searchParams.get(k)?.trim());
    if (!to) return json(res, 400, { error: T.noTo });
    if (!from) return json(res, 400, { error: T.noFrom });
    if (!KEY) return json(res, 503, { error: T.noKey });
    try { return json(res, 200, await plan(from, to, KEY, Date.now(), T)); } catch (e) {
      if (e instanceof Ask) return json(res, 422, { error: e.message });
      console.error(e.message);
      if (/graphhopper.*429/.test(e.message)) return json(res, 503, { error: T.busy });
      if (/changing forecasts/.test(e.message)) return json(res, 503, { error: T.changing });
      return json(res, 502, { error: T.down });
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
