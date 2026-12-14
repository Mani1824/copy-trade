const http = require('http');
const fs = require('fs');
const path = require('path');
require('./lib/env').loadEnv();
const { buildLive } = require('./lib/coingecko');
const { buildSample } = require('./lib/sample');

const PORT = process.env.PORT || 3000;
const KEY = process.env.COINGECKO_API_KEY;
const SNAPSHOT = path.join(__dirname, 'data', 'snapshot.json');
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
let cache = null;

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'content-type': type });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function getData(url) {
  if (url.searchParams.get('mode') === 'sample') return buildSample();
  if (KEY && KEY !== 'your_key_here') {
    const fresh = cache && Date.now() - cache.t < 10 * 60 * 1000 && !url.searchParams.get('refresh');
    if (!fresh) {
      try { cache = { t: Date.now(), data: await buildLive(KEY) }; }
      catch (e) {
        const fallback = fs.existsSync(SNAPSHOT) ? JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')) : buildSample();
        fallback.error = 'Live data failed: ' + e.message;
        return fallback;
      }
    }
    return cache.data;
  }
  if (fs.existsSync(SNAPSHOT)) { const s = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')); s.mode = 'snapshot'; return s; }
  return buildSample();
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/data') {
    try { return send(res, 200, await getData(url)); }
    catch (e) { return send(res, 500, { error: e.message }); }
  }
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = path.join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'Not found', 'text/plain');
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
}).listen(PORT, () => {
  const mode = KEY && KEY !== 'your_key_here' ? 'live CoinGecko data' : fs.existsSync(SNAPSHOT) ? 'saved snapshot' : 'sample data (no API key found)';
  console.log(`Copy-trade replay running at http://localhost:${PORT}  [${mode}]`);
});
