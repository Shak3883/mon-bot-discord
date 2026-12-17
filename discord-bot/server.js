// server.js — garde le bot "en vie" sur Render ET affiche le dashboard web.
// Un seul service, aucune dépendance en plus.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const { getSettings, updateSettings } = require('./utils/settingsStore');
const { loginPage, guildsPage, settingsPage, errorPage } = require('./dashboard-views');

const PASSWORD = process.env.DASHBOARD_PASSWORD || '';
const CSS = fs.readFileSync(path.join(__dirname, 'dashboard.css'));
const SECRET = crypto.randomBytes(32); // on est déconnecté à chaque redémarrage
const WEEK = 7 * 24 * 60 * 60 * 1000;
let failures = [];

const hmac = (v) => crypto.createHmac('sha256', SECRET).update(v).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(hmac(a)), Buffer.from(hmac(b)));

function loggedUser(req) {
  const match = /(?:^|;\s*)session=([^;]+)/.exec(req.headers.cookie || '');
  if (!match) return null;
  const [user, expires, sign] = match[1].split('.');
  if (!sign || !same(sign, hmac(`${user}.${expires}`)) || Date.now() > Number(expires)) return null;
  return Buffer.from(user, 'base64url').toString();
}

function readForm(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 10000) req.destroy();
    });
    req.on('end', () => resolve(new URLSearchParams(body)));
    req.on('error', reject);
  });
}

// Salons et rôles proposés dans les menus (0 = texte, 5 = annonces, 2 = vocal, 4 = catégorie).
function optionsFor(guild) {
  const channels = (...types) => [...guild.channels.cache.values()]
    .filter((c) => types.includes(c.type))
    .sort((a, b) => a.rawPosition - b.rawPosition)
    .map((c) => ({ id: c.id, name: c.name }));
  return {
    channels: channels(0, 5),
    voiceChannels: channels(2),
    categories: channels(4),
    roles: [...guild.roles.cache.values()]
      .filter((r) => r.id !== guild.id && !r.managed)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({ id: r.id, name: r.name })),
  };
}

const FIELDS = {
  welcomeChannelId: 'channels', leaveChannelId: 'channels', modLogChannelId: 'channels',
  honeypotChannelId: 'channels', suggestionsChannelId: 'channels', bugsChannelId: 'channels',
  aiChannelId: 'channels', ticketCategoryId: 'categories', ticketStaffRoleId: 'roles',
  tempVoiceTriggerId: 'voiceChannels',
};

async function handle(req, res, client) {
  const url = new URL(req.url, 'http://localhost');
  const send = (html, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' });
    res.end(html);
  };
  const redirect = (to, cookie) => {
    const headers = { Location: to };
    if (cookie !== undefined) {
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      headers['Set-Cookie'] = `session=${cookie}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${cookie ? WEEK / 1000 : 0}${secure}`;
    }
    res.writeHead(303, headers);
    res.end();
  };

  if (url.pathname === '/style.css') {
    res.writeHead(200, { 'Content-Type': 'text/css' });
    return res.end(CSS);
  }

  if (req.method === 'POST' && url.pathname === '/login') {
    const form = await readForm(req);
    failures = failures.filter((t) => Date.now() - t < 10 * 60 * 1000);
    if (failures.length >= 10) return send(loginPage({ error: 'Trop d’essais, attends 10 minutes.' }), 429);
    if (!PASSWORD || !same(form.get('password') || '', PASSWORD)) {
      failures.push(Date.now());
      return send(loginPage({ error: PASSWORD ? 'Mot de passe incorrect.' : 'Ajoute DASHBOARD_PASSWORD sur Render.' }));
    }
    const data = `${Buffer.from((form.get('username') || 'admin').slice(0, 30)).toString('base64url')}.${Date.now() + WEEK}`;
    return redirect('/', `${data}.${hmac(data)}`);
  }

  const user = loggedUser(req);
  if (!user) return send(loginPage({}));
  if (req.method === 'POST' && url.pathname === '/logout') return redirect('/', '');
  if (!client.isReady()) return send(errorPage({ title: 'Le bot démarre', message: 'Attends une minute puis recharge la page.', user }));

  const guilds = [...client.guilds.cache.values()].map((g) => ({ id: g.id, name: g.name, icon: g.iconURL() }));
  if (url.pathname === '/' || url.pathname === '/login') {
    return send(guildsPage({ guilds, user }));
  }

  const id = /^\/guild\/(\d+)$/.exec(url.pathname)?.[1];
  const guild = id && client.guilds.cache.get(id);
  if (!guild) return send(errorPage({ title: 'Page introuvable', message: 'Cette page n’existe pas.', user }), 404);
  const options = optionsFor(guild);

  if (req.method === 'POST') {
    const form = await readForm(req);
    const patch = {};
    for (const [key, type] of Object.entries(FIELDS)) {
      if (!form.has(key)) continue;
      const value = form.get(key);
      if (value === '') patch[key] = null;
      else if (options[type].some((o) => o.id === value)) patch[key] = value;
    }
    updateSettings(id, patch);
    return redirect(`/guild/${id}?m=${encodeURIComponent(url.searchParams.get('m') || '')}&saved=1`);
  }

  const stats = [['Membres', guild.memberCount || 0], ['Salons', guild.channels.cache.size], ['Rôles', guild.roles.cache.size]];
  return send(settingsPage({ guild: { id, name: guild.name }, guilds, stats, module: url.searchParams.get('m'), settings: getSettings(id), options, user, saved: url.searchParams.has('saved') }));
}

function startKeepAliveServer(client) {
  const server = http.createServer((req, res) => {
    handle(req, res, client).catch((err) => {
      console.error('[dashboard]', err);
      if (!res.headersSent) res.writeHead(500);
      res.end('Erreur du dashboard');
    });
  });
  server.listen(config.port, () => console.log(`🌐 Dashboard démarré sur le port ${config.port}`));
  return server;
}

module.exports = { startKeepAliveServer };
