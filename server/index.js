'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DEMO_OPEN_DELAY_SEC = Number(process.env.DEMO_OPEN_DELAY_SEC ?? 15);
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'state.json');
const WEB_DIR = path.join(__dirname, '..', 'web');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function createDemoState(now = Date.now()) {
  const opensAt = now + Math.max(0, DEMO_OPEN_DELAY_SEC) * 1000;
  return {
    rounds: {
      demo: {
        id: 'demo',
        shopName: 'Time2F Demo Shop',
        title: 'รอบเปิดทดลอง การ์ด & ของสะสมแฟนด้อม',
        note: 'กรอกชื่อเฟซบุ๊กก่อนกด F ครั้งแรก รอเปิดพร้อมกันทุกเครื่อง',
        opensAt,
        items: [
          {
            id: 'a01',
            code: 'A01',
            name: 'การ์ดโฮโลแกรม รุ่นพิเศษ (Limited)',
            price: 350,
            stock: 1,
            color: '#fef3c7',
            accent: '#b45309',
            label: 'LIMITED',
            claims: [],
          },
          {
            id: 'a02',
            code: 'A02',
            name: 'พวงกุญแจอะคริลิก คอลเลกชันหน้าหนาว',
            price: 190,
            stock: 3,
            color: '#e0f2fe',
            accent: '#0369a1',
            label: 'NEW',
            claims: [],
          },
          {
            id: 'b01',
            code: 'B01',
            name: 'สติกเกอร์เซ็ต 5 แผ่น กันน้ำ',
            price: 120,
            stock: 5,
            color: '#dcfce7',
            accent: '#15803d',
            label: 'SET 5',
            claims: [],
          },
          {
            id: 'b02',
            code: 'B02',
            name: 'โปสการ์ดพร้อมซองใส (ไซส์ 4×6 นิ้ว)',
            price: 90,
            stock: 2,
            color: '#f3e8ff',
            accent: '#7e22ce',
            label: '4×6',
            claims: [],
          },
        ],
      },
    },
  };
}

function loadState() {
  if (process.env.DISABLE_PERSISTENCE === '1') {
    return createDemoState();
  }
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.rounds && Object.keys(parsed.rounds).length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[time2f] Could not load persisted state, starting fresh:', err.message);
  }
  return createDemoState();
}

function saveState(state) {
  if (process.env.DISABLE_PERSISTENCE === '1') return;
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('[time2f] Failed to persist state:', err.message);
  }
}

const state = loadState();
// Map<roundId, Set<http.ServerResponse>>
const sseClients = new Map();

function sanitizeBuyerName(name) {
  if (typeof name !== 'string') return '';
  return name.trim().replace(/\s+/g, ' ').slice(0, 60);
}

function sanitizeBuyerToken(token) {
  if (typeof token !== 'string') return '';
  const trimmed = token.trim();
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(trimmed)) return '';
  return trimmed;
}

function computeItemSnapshot(item, buyerToken) {
  const wonCount = item.claims.filter((c) => c.status === 'won').length;
  const waitlistCount = item.claims.filter((c) => c.status === 'waitlist').length;
  const remaining = Math.max(0, item.stock - wonCount);
  const myClaimRaw = buyerToken
    ? item.claims.find((c) => c.buyerToken === buyerToken) || null
    : null;

  return {
    id: item.id,
    code: item.code,
    name: item.name,
    price: item.price,
    stock: item.stock,
    remaining,
    wonCount,
    waitlistCount,
    soldOut: remaining === 0,
    color: item.color || '#f1f5f9',
    accent: item.accent || '#334155',
    label: item.label || item.code,
    myClaim: myClaimRaw
      ? {
          id: myClaimRaw.id,
          status: myClaimRaw.status,
          position: myClaimRaw.position,
          waitlistPosition: myClaimRaw.waitlistPosition,
          buyerName: myClaimRaw.buyerName,
          createdAt: myClaimRaw.createdAt,
        }
      : null,
  };
}

function computeRoundSnapshot(round, buyerToken, now = Date.now()) {
  const items = round.items.map((item) => computeItemSnapshot(item, buyerToken));
  return {
    id: round.id,
    shopName: round.shopName,
    title: round.title,
    note: round.note || '',
    opensAt: round.opensAt,
    serverNow: now,
    isOpen: now >= round.opensAt,
    items,
  };
}

function computePublicBroadcast(round, now = Date.now()) {
  return {
    type: 'round_update',
    roundId: round.id,
    serverNow: now,
    opensAt: round.opensAt,
    isOpen: now >= round.opensAt,
    items: round.items.map((item) => {
      const snap = computeItemSnapshot(item, '');
      delete snap.myClaim;
      return snap;
    }),
  };
}

function broadcastRoundUpdate(round) {
  const clients = sseClients.get(round.id);
  if (!clients || clients.size === 0) return;
  const payload = `data: ${JSON.stringify(computePublicBroadcast(round))}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=60',
    });
    res.end(content);
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    // Health check
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, serverNow: Date.now() });
    }

    // Runtime config (local mode uses SSE; Vercel mode uses Supabase Realtime)
    if (req.method === 'GET' && pathname === '/api/config') {
      return sendJson(res, 200, { mode: 'local' });
    }

    // GET /api/rounds/:roundId
    const roundMatch = pathname.match(/^\/api\/rounds\/([a-zA-Z0-9_-]+)$/);
    if (req.method === 'GET' && roundMatch) {
      const roundId = roundMatch[1];
      const round = state.rounds[roundId];
      if (!round) {
        return sendJson(res, 404, { error: 'ROUND_NOT_FOUND', message: 'ไม่พบรอบขายนี้' });
      }
      const buyerToken = sanitizeBuyerToken(reqUrl.searchParams.get('buyerToken') || '');
      return sendJson(res, 200, computeRoundSnapshot(round, buyerToken));
    }

    // GET /api/rounds/:roundId/events (Server-Sent Events for real-time updates)
    const eventsMatch = pathname.match(/^\/api\/rounds\/([a-zA-Z0-9_-]+)\/events$/);
    if (req.method === 'GET' && eventsMatch) {
      const roundId = eventsMatch[1];
      const round = state.rounds[roundId];
      if (!round) {
        return sendJson(res, 404, { error: 'ROUND_NOT_FOUND' });
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`data: ${JSON.stringify(computePublicBroadcast(round))}\n\n`);

      if (!sseClients.has(roundId)) {
        sseClients.set(roundId, new Set());
      }
      const clients = sseClients.get(roundId);
      clients.add(res);

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          clients.delete(res);
        }
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        clients.delete(res);
      });
      return;
    }

    // POST /api/rounds/:roundId/items/:itemId/claim
    // Atomic on single-threaded Node.js event loop (no await between read and write).
    const claimMatch = pathname.match(
      /^\/api\/rounds\/([a-zA-Z0-9_-]+)\/items\/([a-zA-Z0-9_-]+)\/claim$/
    );
    if (req.method === 'POST' && claimMatch) {
      const [, roundId, itemId] = claimMatch;
      const round = state.rounds[roundId];
      if (!round) {
        return sendJson(res, 404, { error: 'ROUND_NOT_FOUND', message: 'ไม่พบรอบขายนี้' });
      }
      const item = round.items.find((it) => it.id === itemId);
      if (!item) {
        return sendJson(res, 404, { error: 'ITEM_NOT_FOUND', message: 'ไม่พบสินค้านี้' });
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const status = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
        return sendJson(res, status, { error: err.message, message: 'ข้อมูลที่ส่งมาไม่ถูกต้อง' });
      }

      const buyerName = sanitizeBuyerName(body.buyerName);
      const buyerToken = sanitizeBuyerToken(body.buyerToken);

      if (!buyerName) {
        return sendJson(res, 400, {
          error: 'BUYER_NAME_REQUIRED',
          message: 'กรุณากรอกชื่อที่ใช้ในเฟซบุ๊กก่อนกด F',
        });
      }
      if (!buyerToken) {
        return sendJson(res, 400, {
          error: 'BUYER_TOKEN_INVALID',
          message: 'ไม่พบรหัสเครื่อง กรุณารีเฟรชหน้าแล้วลองใหม่',
        });
      }

      // Server clock is the sole authority for opening time.
      const now = Date.now();
      if (now < round.opensAt) {
        return sendJson(res, 409, {
          error: 'ROUND_NOT_OPEN',
          message: 'ยังไม่ถึงเวลาเปิดรอบขาย',
          serverNow: now,
          opensAt: round.opensAt,
        });
      }

      // Critical section (synchronous — guarantees strict atomic ordering).
      const existing = item.claims.find((c) => c.buyerToken === buyerToken);
      if (existing) {
        return sendJson(res, 200, {
          duplicate: true,
          claim: {
            id: existing.id,
            status: existing.status,
            position: existing.position,
            waitlistPosition: existing.waitlistPosition,
            buyerName: existing.buyerName,
            createdAt: existing.createdAt,
          },
          item: computeItemSnapshot(item, buyerToken),
          serverNow: now,
        });
      }

      const position = item.claims.length + 1;
      const isWon = position <= item.stock;
      const claim = {
        id: crypto.randomUUID(),
        buyerToken,
        buyerName,
        status: isWon ? 'won' : 'waitlist',
        position,
        waitlistPosition: isWon ? null : position - item.stock,
        createdAt: now,
      };
      item.claims.push(claim);
      saveState(state);
      broadcastRoundUpdate(round);

      return sendJson(res, 200, {
        duplicate: false,
        claim: {
          id: claim.id,
          status: claim.status,
          position: claim.position,
          waitlistPosition: claim.waitlistPosition,
          buyerName: claim.buyerName,
          createdAt: claim.createdAt,
        },
        item: computeItemSnapshot(item, buyerToken),
        serverNow: now,
      });
    }

    // Redirect root to demo round page
    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(302, { Location: '/r/demo' });
      res.end();
      return;
    }

    // Buyer round page route: /r/:roundId
    if (req.method === 'GET' && /^\/r\/[a-zA-Z0-9_-]+\/?$/.test(pathname)) {
      return serveStaticFile(res, path.join(WEB_DIR, 'index.html'));
    }

    // Serve static web assets safely from WEB_DIR
    if (req.method === 'GET') {
      const normalized = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(WEB_DIR, normalized);
      if (filePath.startsWith(WEB_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        return serveStaticFile(res, filePath);
      }
    }

    sendJson(res, 404, { error: 'NOT_FOUND' });
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    const demoRound = state.rounds.demo;
    const opensInSec = demoRound ? Math.round((demoRound.opensAt - Date.now()) / 1000) : 0;
    console.log(`[time2f] Server running at http://localhost:${PORT}/r/demo`);
    if (demoRound) {
      console.log(`[time2f] Demo round opens at ${new Date(demoRound.opensAt).toISOString()} (${opensInSec}s)`);
    }
  });
}

module.exports = { createServer, state, createDemoState };
