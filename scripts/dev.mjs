import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import session from '../api/session.js';
import insights from '../api/insights.js';
const root = path.resolve(import.meta.dirname, '../public');
const port = Number(process.env.PORT || 3000);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
http.createServer(async (req, res) => {
  res.status = code => { res.statusCode = code; return res; };
  res.json = object => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(object)); };
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 4096) { res.statusCode = 413; res.end(); return; } }
      req.body = body;
      if (url.pathname === '/api/session') return await session(req, res);
      if (url.pathname === '/api/insights') return await insights(req, res);
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }
    const filename = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    if (!filename.startsWith(root + path.sep)) { res.statusCode = 403; res.end(); return; }
    const content = await fs.readFile(filename);
    res.setHeader('Content-Type', types[path.extname(filename)] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(content);
  } catch { if (!res.headersSent) res.statusCode = 404; res.end('Não encontrado.'); }
}).listen(port, '0.0.0.0', () => process.stdout.write(`Dashboard em http://localhost:${port}\n`));
