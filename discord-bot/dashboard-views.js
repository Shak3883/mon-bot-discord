// C0dBot Dashboard — interface uniquement. Les routes et la logique du bot restent inchangées.
function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const MODULES = [
  { id: 'apercu', group: '', icon: '⌂', title: 'Vue d’ensemble', text: 'Les informations principales de ton serveur.', fields: [] },
  { id: 'accueil', group: 'Accueil des membres', icon: '✦', title: 'Arrivées et départs', text: 'Choisis où C0dBot annonce les arrivées et les départs.', fields: [['welcomeChannelId', 'Salon de bienvenue', 'channels'], ['leaveChannelId', 'Salon de départ', 'channels']] },
  { id: 'securite', group: 'Sécurité', icon: '⛨', title: 'Modération', text: 'Configure les salons de suivi et de protection.', fields: [['modLogChannelId', 'Logs de modération', 'channels'], ['honeypotChannelId', 'Salon piège', 'channels']] },
  { id: 'tickets', group: 'Sécurité', icon: '▤', title: 'Tickets', text: 'Définis la catégorie des tickets et le rôle du staff.', fields: [['ticketCategoryId', 'Catégorie des tickets', 'categories'], ['ticketStaffRoleId', 'Rôle du staff', 'roles']] },
  { id: 'communaute', group: 'Engagement', icon: '◇', title: 'Suggestions et bugs', text: 'Configure les salons utilisés par les commandes dédiées.', fields: [['suggestionsChannelId', 'Salon des suggestions', 'channels'], ['bugsChannelId', 'Salon des bugs', 'channels']] },
  { id: 'vocaux', group: 'Engagement', icon: '◖', title: 'Vocaux temporaires', text: 'Les membres rejoignent ce salon pour créer leur vocal.', fields: [['tempVoiceTriggerId', 'Salon vocal de création', 'voiceChannels']] },
  { id: 'ia', group: 'Intelligence', icon: '✧', title: 'Intelligence artificielle', text: 'Choisis le salon dans lequel l’IA répond.', fields: [['aiChannelId', 'Salon de l’IA', 'channels']] },
];

const icon = (g) => g.icon
  ? `<img src="${escapeHtml(g.icon)}" alt="" loading="lazy">`
  : `<span class="guild-fallback">${escapeHtml((g.name || '??').slice(0, 2).toUpperCase())}</span>`;

function layout({ title, body, user, guilds = [], current = '', menu = '' }) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#202126"><title>${escapeHtml(title)} — C0dBot</title>
<link rel="stylesheet" href="/style.css"></head><body>
<header class="topbar"><a href="/" class="brand"><span class="brand-mark">C</span><span>C0D<span class="brand-accent">BOT</span><small>CONTROL CENTER</small></span></a>
<div class="topbar-right"><span class="top-status"><i></i> Panneau de contrôle</span>${user ? `<div class="user-chip"><span class="user-avatar">${escapeHtml(user.slice(0, 1).toUpperCase())}</span><span>${escapeHtml(user)}</span><form method="post" action="/logout"><button class="logout" type="submit">Déconnexion</button></form></div>` : ''}</div></header>
<div class="app-shell">${guilds.length ? `<nav class="server-rail" aria-label="Serveurs">${guilds.map((g) => `<a href="/guild/${g.id}" title="${escapeHtml(g.name)}" aria-label="${escapeHtml(g.name)}" class="server-icon ${g.id === current ? 'selected' : ''}">${icon(g)}</a>`).join('')}</nav>` : ''}
${menu}<main class="main-content">${body}<footer class="footer"><span>C0dBot Dashboard</span><span>Gère ton serveur, simplement.</span></footer></main></div></body></html>`;
}

function loginPage({ error } = {}) {
  return layout({ title: 'Connexion', body: `<section class="login-wrap"><div class="login-symbol">C</div><p class="eyebrow">ESPACE ADMINISTRATEUR</p><h1>Content de te revoir.</h1><p class="muted">Connecte-toi pour gérer ton serveur Discord.</p>${error ? `<p class="notice notice-error">${escapeHtml(error)}</p>` : ''}
<form method="post" action="/login" class="surface login-form"><label>Nom d’utilisateur<input type="text" name="username" placeholder="Ton pseudo" required autofocus autocomplete="username"></label><label>Mot de passe<input type="password" name="password" placeholder="Ton mot de passe" required autocomplete="current-password"></label><button class="primary-button" type="submit">Accéder au dashboard <span>→</span></button></form><p class="login-foot">Connexion privée · C0dBot</p></section>` });
}

function guildsPage({ guilds, user }) {
  return layout({ title: 'Mes serveurs', user, guilds, body: `<div class="page-heading"><div><p class="eyebrow">ESPACE DE GESTION</p><h1>Mes serveurs</h1><p class="muted">Sélectionne un serveur pour accéder à ses paramètres.</p></div><span class="count-pill">${guilds.length} serveur${guilds.length > 1 ? 's' : ''}</span></div><div class="server-grid">${guilds.map((g) => `<a class="surface server-card" href="/guild/${g.id}"><span class="server-card-icon">${icon(g)}</span><span class="server-card-info"><strong>${escapeHtml(g.name)}</strong><small>Ouvrir les paramètres</small></span><span class="card-arrow">↗</span></a>`).join('') || '<div class="surface empty-state">Aucun serveur accessible pour le moment.</div>'}</div>` });
}

function settingsPage({ guild, guilds, module, stats, settings, options, user, saved }) {
  const active = MODULES.find((m) => m.id === module) || MODULES[0];
  let group = '';
  const menu = `<aside class="module-sidebar"><div class="guild-heading"><span class="guild-heading-icon">${icon(guild)}</span><span><strong>${escapeHtml(guild.name)}</strong><small>PARAMÈTRES DU SERVEUR</small></span></div><div class="sidebar-divider"></div><nav class="module-nav">${MODULES.map((m) => {
    const head = m.group !== group ? `<p class="nav-group">${m.group || 'GÉNÉRAL'}</p>` : '';
    group = m.group;
    return `${head}<a href="/guild/${guild.id}?m=${m.id}" class="module-link ${m === active ? 'active' : ''}"><span class="module-icon">${m.icon}</span><span>${m.title}</span>${m === active ? '<i class="active-dot"></i>' : ''}</a>`;
  }).join('')}</nav><div class="sidebar-bottom"><span class="online-dot"></span> C0dBot est connecté</div></aside>`;

  const fields = active.fields.map(([key, label, type]) => `<label class="setting-field"><span>${escapeHtml(label)}</span><select name="${key}"><option value="">— Aucun —</option>${(options[type] || []).map((o) => `<option value="${o.id}" ${o.id === settings[key] ? 'selected' : ''}>${escapeHtml(o.name)}</option>`).join('')}</select></label>`).join('');
  const content = active.fields.length
    ? `<section class="surface settings-card"><div class="card-heading"><div><h2>Configuration</h2><p>Modifie les paramètres ci-dessous puis enregistre.</p></div><span class="card-heading-icon">⚙</span></div><form method="post" action="/guild/${guild.id}?m=${active.id}" class="settings-form">${fields}<div class="form-actions"><span class="form-hint">Les changements sont appliqués à ce serveur.</span><button class="primary-button" type="submit">Enregistrer les modifications <span>→</span></button></div></form></section>`
    : `<div class="stats-grid">${stats.map(([label, value], i) => `<div class="surface stat-card"><span class="stat-icon">${['♙', '▦', '♧'][i] || '•'}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(label)}</small></div>`).join('')}</div><section class="surface welcome-card"><span class="welcome-mark">✦</span><div><h2>Bienvenue sur ton espace C0dBot</h2><p>Utilise le menu à gauche pour configurer les différents modules de ton serveur.</p></div></section>`;

  return layout({ title: guild.name, user, guilds, current: guild.id, menu,
    body: `<div class="breadcrumbs"><span>Serveurs</span><b>/</b><span>${escapeHtml(guild.name)}</span><b>/</b><strong>${escapeHtml(active.title)}</strong></div><div class="page-heading"><div><p class="eyebrow">${active.group ? escapeHtml(active.group.toUpperCase()) : 'CENTRE DE CONTRÔLE'}</p><h1>${escapeHtml(active.title)}</h1><p class="muted">${escapeHtml(active.text)}</p></div><span class="module-badge">${active.icon}</span></div>${saved ? '<p class="notice notice-success"><span>✓</span> Réglages enregistrés avec succès.</p>' : ''}${content}` });
}

function errorPage({ title = 'Erreur', message, user }) {
  return layout({ title, user, body: `<section class="surface error-card"><span class="error-mark">!</span><h1>${escapeHtml(title)}</h1><p class="muted">${escapeHtml(message)}</p><a class="primary-button inline-button" href="/">Retour au dashboard →</a></section>` });
}

module.exports = { loginPage, guildsPage, settingsPage, errorPage, escapeHtml };
