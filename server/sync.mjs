// Run behind an HTTPS reverse proxy. No public listener or open registration by default.
import { createServer } from 'node:http';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const derive = promisify(scrypt);
const random = () => randomBytes(32).toString('hex');
const digest = (x) => createHash('sha256').update(x).digest('hex');
const MAX = 12 * 1024 * 1024;
export function createSync({ file, origins, invite }) {
  const db = new DatabaseSync(file);
  db.exec(
    'CREATE TABLE IF NOT EXISTS accounts (name TEXT PRIMARY KEY, salt TEXT NOT NULL, verifier BLOB NOT NULL, revision INTEGER NOT NULL DEFAULT 0, backup TEXT)',
  );
  const sessions = new Map(),
    attempts = new Map();
  const maintain = setInterval(() => {
    for (const [k, v] of sessions) if (v.expires < Date.now()) sessions.delete(k);
    for (const [k, v] of attempts) if (v.until < Date.now()) attempts.delete(k);
  }, 60_000).unref();
  const server = createServer(async (req, res) => {
    function send(status, payload = {}) {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(payload));
    }
    const origin = req.headers.origin;
    if (origin && !origins.includes(origin)) return send(403);
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    if (req.url !== '/atlas-sync') return send(404);
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      return send(204);
    }
    if (
      req.method !== 'POST' ||
      !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')
    )
      return send(415);
    try {
      const parts = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX) return send(413);
        parts.push(chunk);
      }
      let data;
      try {
        data = JSON.parse(Buffer.concat(parts).toString());
      } catch {
        return send(400);
      }
      if (!data || typeof data !== 'object') return send(400);
      const { action, name, password } = data;
      if (['register', 'login'].includes(action)) {
        if (
          typeof name !== 'string' ||
          !/^[a-z0-9_-]{3,40}$/.test(name) ||
          typeof password !== 'string' ||
          !/^[a-f0-9]{64}$/.test(password)
        )
          return send(400);
        const ip = req.socket.remoteAddress;
        let bucket = attempts.get(ip);
        if (!bucket || bucket.until <= Date.now()) {
          bucket = { n: 0, until: Date.now() + 60000 };
          attempts.set(ip, bucket);
        }
        if (++bucket.n > 30) return send(429);
        const reg = action === 'register';
        if (
          reg &&
          (!invite ||
            typeof data.invite !== 'string' ||
            !timingSafeEqual(Buffer.from(digest(invite)), Buffer.from(digest(data.invite))))
        )
          return send(403);
        const old = db.prepare('SELECT salt,verifier FROM accounts WHERE name=?').get(name);
        const salt = reg ? random() : old?.salt || random();
        const verifier = await derive(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 });
        if (reg) {
          if (
            !db
              .prepare('INSERT OR IGNORE INTO accounts(name,salt,verifier) VALUES(?,?,?)')
              .run(name, salt, verifier).changes
          )
            return send(409);
        } else if (!old || !timingSafeEqual(verifier, old.verifier)) return send(401);
        const token = random();
        sessions.set(digest(token), { name, expires: Date.now() + 1800000 });
        return send(200, { token });
      }
      const bearer = req.headers.authorization || '';
      const key = digest(bearer.replace(/^Bearer /, ''));
      const user = sessions.get(key);
      if (!bearer.startsWith('Bearer ') || !user || user.expires < Date.now()) return send(401);
      if (action === 'logout') {
        sessions.delete(key);
        return send(200);
      }
      if (action === 'read')
        return send(
          200,
          db.prepare('SELECT revision,backup FROM accounts WHERE name=?').get(user.name),
        );
      if (action !== 'write') return send(400);
      if (
        !Number.isSafeInteger(data.revision) ||
        !(
          data.backup === null ||
          (typeof data.backup === 'string' && /^v1\.[a-zA-Z0-9+/=]{40,}$/.test(data.backup))
        )
      )
        return send(400);
      const changed = db
        .prepare('UPDATE accounts SET backup=?,revision=revision+1 WHERE name=? AND revision=?')
        .run(data.backup, user.name, data.revision);
      if (!changed.changes) return send(409);
      return send(200, { revision: data.revision + 1 });
    } catch {
      if (!res.headersSent) send(500);
    }
  });
  server.on('close', () => {
    clearInterval(maintain);
    sessions.clear();
    db.close();
  });
  return server;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const server = createSync({
    file: process.env.ATLAS_DB || resolve(homedir(), '.atlas-sync.sqlite'),
    invite: process.env.ATLAS_INVITE,
    origins: (
      process.env.ATLAS_ORIGINS || 'https://appassets.androidplatform.net,http://localhost:3000'
    )
      .split(',')
      .map((x) => x.trim()),
  });
  server.listen(Number(process.env.PORT || 3946), '127.0.0.1', () =>
    console.log('Atlas sync on loopback port', server.address().port),
  );
}
