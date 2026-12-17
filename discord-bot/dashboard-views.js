// dashboard-views.js — les pages HTML du dashboard.
function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const MODULES = [
  { id: 'apercu', group: '', icon: '🏠', title: 'Aperçu', text: 'Les infos de ton serveur.', fields: [] },
  { id: 'accueil', group: 'Membres', icon: '👋', title: 'Arrivées et départs', text: 'Où le bot annonce les arrivées et les départs.',
    fields: [['welcomeChannelId', 'Salon de bienvenue', 'channels'], ['leaveChannelId', 'Salon de départ', 'channels']] },
  { id: 'securite', group: 'Sécurité', icon: '🛡️', title: 'Modération', text: 'Logs et protection anti-raid.',
    fields: [['modLogChannelId', 'Logs de modération', 'channels'], ['honeypotChannelId', 'Salon piège (sanctionne quiconque y écrit)', 'channels']] },
  { id: 'tickets', group: 'Sécurité', icon: '🎫', title: 'Tickets', text: 'Où créer les tickets et qui les voit.',
    fields: [['ticketCategoryId', 'Catégorie des tickets', 'categories'], ['ticketStaffRoleId', 'Rôle du staff', 'roles']] },
  { id: 'communaute', group: 'Communauté', icon: '💡', title: 'Suggestions et bugs', text: 'Les salons de /suggestion et /bug.',
    fields: [['suggestionsChannelId', 'Salon des suggestions', 'channels'], ['bugsChannelId', 'Salon des bugs', 'channels']] },
  { id: 'vocaux', group: 'Communauté', icon: '🔊', title: 'Vocaux temporaires', text: 'Rejoindre ce salon crée un vocal privé.',
    fields: [['tempVoiceTriggerId', 'Salon vocal « Créer »', 'voiceChannels']] },
  { id: 'ia', group: 'Intelligence', icon: '🤖', title: 'IA', text: 'Le salon où l’IA répond à tous les messages.',
    fields: [['aiChannelId', 'Salon de l’IA', 'channels']] },
];

const icon = (g) => (g.icon ? `<img src="${escapeHtml(g.icon)}" alt="">` : `<b>${escapeHtml(g.name.slice(0, 2))}</b>`);

function layout({ title, body, user, guilds = [], current = '', menu = '' }) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — Dashboard</title><link rel="stylesheet" href="/style.css"></head><body>
<header><a href="/" class="brand">⚡ Panneau du bot</a>${user ? `<form method="post" action="/logout"><span>${escapeHtml(user)}</span><button class="link">Se déconnecter</button></form>` : ''}</header>
<div class="shell">${guilds.length ? `<nav class="rail">${guilds.map((g) => `<a href="/guild/${g.id}" title="${escapeHtml(g.name)}" class="${g.id === current ? 'on' : ''}">${icon(g)}</a>`).join('')}</nav>` : ''}
${menu}<main>${body}</main></div></body></html>`;
}

function loginPage({ error } = {}) {
  return layout({ title: 'Connexion', body: `<div class="login"><h1>Connexion</h1>
${error ? `<p class="note bad">${escapeHtml(error)}</p>` : ''}
<form method="post" action="/login" class="panel">
<label>Pseudo<input type="text" name="username" required autofocus></label>
<label>Mot de passe<input type="password" name="password" required></label>
<button class="save">Se connecter</button></form></div>` });
}

function guildsPage({ guilds, user }) {
  return layout({ title: 'Mes serveurs', user, guilds, body: `<h1>Mes serveurs</h1><div class="grid">${
    guilds.map((g) => `<a class="panel card" href="/guild/${g.id}">${icon(g)}<span>${escapeHtml(g.name)}</span></a>`).join('') || '<p>Aucun serveur.</p>'}</div>` });
}

function settingsPage({ guild, guilds, module, stats, settings, options, user, saved }) {
  const active = MODULES.find((m) => m.id === module) || MODULES[0];
  let group = '';
  const menu = `<aside><strong>${escapeHtml(guild.name)}</strong>${MODULES.map((m) => {
    const head = m.group !== group ? `<small>${m.group}</small>` : '';
    group = m.group;
    return `${head}<a href="/guild/${guild.id}?m=${m.id}" class="${m === active ? 'on' : ''}">${m.icon} ${m.title}</a>`;
  }).join('')}</aside>`;

  const fields = active.fields.map(([key, label, type]) => `<label>${label}<select name="${key}"><option value="">— Aucun —</option>${
    options[type].map((o) => `<option value="${o.id}" ${o.id === settings[key] ? 'selected' : ''}>${escapeHtml(o.name)}</option>`).join('')}</select></label>`).join('');

  const content = active.fields.length
    ? `<form method="post" action="/guild/${guild.id}?m=${active.id}" class="panel">${fields}<button class="save">Enregistrer</button></form>`
    : `<div class="grid">${stats.map(([label, value]) => `<div class="panel stat"><b>${value}</b>${label}</div>`).join('')}</div>`;

  return layout({ title: guild.name, user, guilds, current: guild.id, menu,
    body: `<h1>${active.title}</h1><p class="muted">${active.text}</p>${saved ? '<p class="note">Réglages enregistrés ✅</p>' : ''}${content}` });
}

function errorPage({ title = 'Erreur', message, user }) {
  return layout({ title, user, body: `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><a href="/">Retour</a>` });
}

module.exports = { loginPage, guildsPage, settingsPage, errorPage, escapeHtml };
