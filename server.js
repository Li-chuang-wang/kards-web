'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const ROOT = __dirname;
const args = process.argv.slice(2);
const AUTO_SHUTDOWN = args.includes('--auto-shutdown') || process.env.AUTO_SHUTDOWN === '1';
const portArg = args.find(a => /^\d+$/.test(a));
const PORT = parseInt(portArg || process.env.PORT || '8765', 10);

const aliveClients = new Set();
let hasHadClient = false;
let shutdownTimer = null;

function scheduleShutdownCheck() {
  if (!AUTO_SHUTDOWN) return;
  if (shutdownTimer) { clearTimeout(shutdownTimer); shutdownTimer = null; }
  if (aliveClients.size === 0 && hasHadClient) {
    shutdownTimer = setTimeout(() => {
      if (aliveClients.size === 0) {
        console.log('\n[KARDS] 所有网页已关闭，联机服务端自动退出。');
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 1000);
      }
    }, 5000);
  }
}

const CARDS = JSON.parse(fs.readFileSync(path.join(ROOT, 'game_cards.json'), 'utf8'));
const DECKS = JSON.parse(fs.readFileSync(path.join(ROOT, 'game_decks.json'), 'utf8'));
const ZH = JSON.parse(fs.readFileSync(path.join(ROOT, 'zh.json'), 'utf8'));
const KARDS = require(path.join(ROOT, 'engine_full.js'));
const ENG = KARDS({ cards: CARDS, decks: DECKS, zh: ZH });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.ico': 'image/x-icon'
};

function getLanIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 4; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c;
}

function genToken() {
  return crypto.randomBytes(12).toString('hex');
}

// Rooms map: code -> { code, status: 'waiting'|'playing', createdAt, updatedAt, players: [p0, p1], st, clients: [res0, res1] }
const rooms = new Map();

function sanitizeStateFor(st, viewerSide) {
  if (!st) return null;
  const opp = 1 - viewerSide;
  const clonePlayer = (p, idx) => {
    const isMe = idx === viewerSide;
    return {
      nation: p.nation,
      name: p.name,
      credits: p.credits,
      creditMax: p.creditMax,
      hq: { hp: p.hq.hp, max: p.hq.max },
      bondN: p.bondN,
      fatigueN: p.fatigueN,
      skipNextGrowth: p.skipNextGrowth,
      ordersThisTurn: p.ordersThisTurn,
      deck: isMe ? p.deck.slice() : new Array(p.deck.length).fill(null),
      disc: p.disc.slice(),
      hand: isMe ? p.hand.map(h => Object.assign({}, h)) : p.hand.map(() => ({ hidden: true })),
      counters: isMe ? p.counters.map(c => Object.assign({}, c)) : p.counters.map(() => ({ hidden: true })),
      sup: p.sup.map(u => {
        if (!u) return null;
        if (!isMe && u.faceDown) {
          return { uid: u.uid, owner: u.owner, line: u.line, slot: u.slot, faceDown: true, dead: u.dead, kw: {}, passives: [], printed: { atk: 0, hp: 0, op: 1 }, atk: 0, hp: 1, maxHp: 1, op: 1, opMod: 0, pinnedT: 0, turnsOnField: u.turnsOnField };
        }
        return Object.assign({}, u, { kw: Object.assign({}, u.kw), printed: Object.assign({}, u.printed), passives: u.passives.slice() });
      })
    };
  };
  return {
    turnNo: st.turnNo,
    active: st.active,
    over: st.over ? Object.assign({}, st.over) : null,
    difficulty: st.difficulty,
    log: st.log.slice(-80),
    front: st.front.map(u => {
      if (u.owner === opp && u.faceDown) {
        return { uid: u.uid, owner: u.owner, line: u.line, slot: u.slot, faceDown: true, dead: u.dead, kw: {}, passives: [], printed: { atk: 0, hp: 0, op: 1 }, atk: 0, hp: 1, maxHp: 1, op: 1, opMod: 0, pinnedT: 0, turnsOnField: u.turnsOnField };
      }
      return Object.assign({}, u, { kw: Object.assign({}, u.kw), printed: Object.assign({}, u.printed), passives: u.passives.slice() });
    }),
    players: [clonePlayer(st.players[0], 0), clonePlayer(st.players[1], 1)]
  };
}

function sendSSE(res, eventName, payload) {
  if (!res || res.writableEnded) return;
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  } catch (e) {}
}

function roomSummary(r) {
  return {
    code: r.code,
    status: r.status,
    hostName: r.players[0] ? r.players[0].name : '',
    hostNation: r.players[0] ? r.players[0].nation : '',
    guestName: r.players[1] ? r.players[1].name : '',
    guestNation: r.players[1] ? r.players[1].nation : '',
    playersCount: (r.players[0] ? 1 : 0) + (r.players[1] ? 1 : 0),
    createdAt: r.createdAt
  };
}

function broadcastState(room, events) {
  room.updatedAt = Date.now();
  const evList = events || [];
  [0, 1].forEach(side => {
    const res = room.clients[side];
    if (!res) return;
    // Mask private counter/draw card names for opponent in events
    const safeEvs = evList.map(ev => {
      if ((ev.kind === 'draw' || ev.kind === 'counterSet') && ev.side !== side) {
        return Object.assign({}, ev, { card: null });
      }
      return ev;
    });
    sendSSE(res, 'state', {
      room: roomSummary(room),
      st: sanitizeStateFor(room.st, side),
      events: safeEvs,
      online: [!!room.clients[0], !!room.clients[1]]
    });
  });
}

function broadcastPresence(room) {
  [0, 1].forEach(side => {
    if (room.clients[side]) {
      sendSSE(room.clients[side], 'presence', {
        room: roomSummary(room),
        online: [!!room.clients[0], !!room.clients[1]]
      });
    }
  });
}

function startRoomGame(room) {
  const p0 = room.players[0], p1 = room.players[1];
  const first = Math.random() < 0.5 ? 0 : 1;
  room.st = ENG.newGame({
    seed: (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0,
    first,
    a: { nation: p0.nation, deck: p0.deck, name: p0.name },
    b: { nation: p1.nation, deck: p1.deck, name: p1.name }
  });
  room.status = 'playing';
  const evs = ENG.flushEvents(room.st);
  broadcastState(room, evs);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 64 * 1024) { reject(new Error('Body too large')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function jsonRes(res, status, obj) {
  const data = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(data);
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  try { rel = decodeURIComponent(rel); } catch (e) {}
  const full = path.normalize(path.join(ROOT, rel));
  if (!full.startsWith(ROOT)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
    });
    fs.createReadStream(full).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  try {
    if (pathname === '/api/alive' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(': alive\n\n');
      hasHadClient = true;
      aliveClients.add(res);
      if (shutdownTimer) { clearTimeout(shutdownTimer); shutdownTimer = null; }
      const hb = setInterval(() => {
        if (!res.writableEnded) res.write(': hb\n\n');
      }, 15000);
      req.on('close', () => {
        clearInterval(hb);
        aliveClients.delete(res);
        scheduleShutdownCheck();
      });
      return;
    }

    if (pathname === '/api/bye' && req.method === 'POST') {
      res.writeHead(204);
      res.end();
      scheduleShutdownCheck();
      return;
    }

    if (pathname === '/healthz' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      return;
    }

    if (pathname === '/api/info' && req.method === 'GET') {
      const extUrl = process.env.RENDER_EXTERNAL_URL || '';
      const host = req.headers.host || '';
      const proto = req.headers['x-forwarded-proto'] || 'http';
      const isPublic = !!extUrl || (host && !/^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host));
      const ips = getLanIPs();
      const urls = extUrl ? [extUrl.replace(/\/$/, '')] : (isPublic ? [`${proto}://${host}`] : ips.map(ip => `http://${ip}:${PORT}`));
      const list = [];
      rooms.forEach(r => list.push(roomSummary(r)));
      return jsonRes(res, 200, { ok: true, port: PORT, ips, urls, isPublic, autoShutdown: AUTO_SHUTDOWN, rooms: list });
    }

    if (pathname === '/api/rooms' && req.method === 'GET') {
      const list = [];
      rooms.forEach(r => {
        if (r.status === 'waiting' || r.status === 'playing') list.push(roomSummary(r));
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      return jsonRes(res, 200, { ok: true, rooms: list });
    }

    if (pathname === '/api/room/create' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const nation = typeof body.nation === 'string' && Object.hasOwn(DECKS, body.nation) ? body.nation : 'Germany';
      const deck = body.deck === undefined ? DECKS[nation] : body.deck;
      if (!ENG.validDeck(nation, deck)) return jsonRes(res, 400, { ok: false, err: '请选择 38 张本阵营卡牌' });
      const name = String(body.name || '指挥官1号').trim().slice(0, 16) || '指挥官1号';
      let code = genCode();
      while (rooms.has(code)) code = genCode();
      const token = genToken();
      const room = {
        code,
        status: 'waiting',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        players: [{ nation, name, token, deck }, null],
        st: null,
        clients: [null, null]
      };
      rooms.set(code, room);
      return jsonRes(res, 200, { ok: true, code, side: 0, token, room: roomSummary(room) });
    }

    if (pathname === '/api/room/join' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return jsonRes(res, 404, { ok: false, err: '房间不存在或已解散' });
      if (room.players[1]) return jsonRes(res, 409, { ok: false, err: '该房间人数已满' });
      const nation = typeof body.nation === 'string' && Object.hasOwn(DECKS, body.nation) ? body.nation : 'Soviet Union';
      const deck = body.deck === undefined ? DECKS[nation] : body.deck;
      if (!ENG.validDeck(nation, deck)) return jsonRes(res, 400, { ok: false, err: '请选择 38 张本阵营卡牌' });
      const name = String(body.name || '指挥官2号').trim().slice(0, 16) || '指挥官2号';
      const token = genToken();
      room.players[1] = { nation, name, token, deck };
      startRoomGame(room);
      return jsonRes(res, 200, {
        ok: true,
        code,
        side: 1,
        token,
        room: roomSummary(room),
        st: sanitizeStateFor(room.st, 1)
      });
    }

    if (pathname === '/api/stream' && req.method === 'GET') {
      const code = String(urlObj.searchParams.get('code') || '').trim().toUpperCase();
      const token = String(urlObj.searchParams.get('token') || '');
      const room = rooms.get(code);
      if (!room) { res.writeHead(404); res.end('Room not found'); return; }
      const side = room.players.findIndex(p => p && p.token === token);
      if (side < 0) { res.writeHead(403); res.end('Invalid token'); return; }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(': connected\n\n');
      room.clients[side] = res;

      sendSSE(res, 'state', {
        room: roomSummary(room),
        st: sanitizeStateFor(room.st, side),
        events: [],
        online: [!!room.clients[0], !!room.clients[1]]
      });
      broadcastPresence(room);

      const hb = setInterval(() => {
        if (!res.writableEnded) res.write(': ping\n\n');
      }, 15000);

      req.on('close', () => {
        clearInterval(hb);
        if (room.clients[side] === res) {
          room.clients[side] = null;
          broadcastPresence(room);
        }
      });
      return;
    }

    if (pathname === '/api/room/action' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      const token = String(body.token || '');
      const room = rooms.get(code);
      if (!room) return jsonRes(res, 404, { ok: false, err: '房间不存在' });
      const side = room.players.findIndex(p => p && p.token === token);
      if (side < 0) return jsonRes(res, 403, { ok: false, err: '身份校验失败' });

      const act = body.action;
      if (act === 'leave') {
        if (room.clients[side]) { try { room.clients[side].end(); } catch (e) {} room.clients[side] = null; }
        const other = 1 - side;
        if (room.clients[other]) {
          sendSSE(room.clients[other], 'opponentLeft', { msg: '对手已离开房间' });
        }
        if (room.status === 'waiting' || !room.clients[other]) {
          rooms.delete(code);
        }
        return jsonRes(res, 200, { ok: true });
      }

      if (act === 'emote') {
        const text = String(body.text || '').trim().slice(0, 40);
        if (text) {
          [0, 1].forEach(s => {
            if (room.clients[s]) sendSSE(room.clients[s], 'emote', { side, name: room.players[side].name, text });
          });
        }
        return jsonRes(res, 200, { ok: true });
      }

      if (act === 'rematch') {
        if (!room.players[0] || !room.players[1]) return jsonRes(res, 400, { ok: false, err: '需要双方玩家都在房间内' });
        startRoomGame(room);
        return jsonRes(res, 200, { ok: true });
      }

      if (!room.st || room.status !== 'playing') {
        return jsonRes(res, 400, { ok: false, err: '对局尚未开始' });
      }

      if (act === 'surrender') {
        if (!room.st.over) {
          room.st.over = { winner: 1 - side, reason: 'surrender' };
          ENG._log(room.st, room.players[side].name + ' 宣布投降');
          broadcastState(room, [{ kind: 'gameOver', winner: 1 - side }]);
        }
        return jsonRes(res, 200, { ok: true });
      }

      if (room.st.over) return jsonRes(res, 400, { ok: false, err: '对局已结束' });
      if (room.st.active !== side) return jsonRes(res, 400, { ok: false, err: '当前不是你的回合' });

      let r = { ok: false, err: '未知操作' };
      if (act === 'playCard') {
        r = ENG.playCard(room.st, side, body.handIdx, body.opt || {});
      } else if (act === 'moveUnit') {
        r = ENG.moveUnit(room.st, side, body.uid);
      } else if (act === 'attack') {
        r = ENG.attack(room.st, side, body.uid, body.target);
      } else if (act === 'endTurn') {
        ENG.endTurn(room.st);
        r = { ok: true };
      }

      if (!r || !r.ok) {
        return jsonRes(res, 200, { ok: false, err: (r && r.err) || '无法执行该行动' });
      }

      const evs = ENG.flushEvents(room.st);
      broadcastState(room, evs);
      return jsonRes(res, 200, { ok: true });
    }

    // Serve static files
    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveStatic(req, res, pathname);
    }

    res.writeHead(405);
    res.end('Method Not Allowed');
  } catch (e) {
    jsonRes(res, 500, { ok: false, err: e.message || 'Server error' });
  }
});

// Cleanup idle rooms every 10 minutes
setInterval(() => {
  const now = Date.now();
  rooms.forEach((r, code) => {
    if (!r.clients[0] && !r.clients[1] && now - r.updatedAt > 60 * 60 * 1000) {
      rooms.delete(code);
    }
  });
}, 10 * 60 * 1000);

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanIPs();
  console.log('\n==================================================');
  console.log('  ★ KARDS 局域网联机服务器已启动！');
  console.log('==================================================');
  console.log(`  本机访问:   http://localhost:${PORT}`);
  if (ips.length) {
    ips.forEach(ip => console.log(`  局域网访问: http://${ip}:${PORT}`));
  } else {
    console.log(`  局域网访问: http://<本机局域网IP>:${PORT}`);
  }
  console.log('  同一 Wi-Fi / 局域网内的电脑或平板直接打开上述网址即可联机！');
  console.log('==================================================\n');
});
