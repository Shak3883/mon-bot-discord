// views.js
// Toutes les pages HTML du dashboard, sous forme de simples fonctions qui
// renvoient une chaîne de caractères. Pas de moteur de template : un seul
// fichier CSS (public/style.css) et ces fonctions suffisent pour un site de
// cette taille, et ça évite une dépendance en plus.

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function layout({ title, body, user = null }) {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} — Dashboard du bot</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <main>
    ${user ? `<div class="topbar">
      <span>Connecté en tant que <strong>${escapeHtml(user)}</strong></span>
      <form method="post" action="/logout" style="margin:0;padding:0;border:0;background:none;">
        <button type="submit" style="background:none;border:none;color:inherit;text-decoration:underline;cursor:pointer;padding:0;font:inherit;">Se déconnecter</button>
      </form>
    </div>` : ''}
    ${body}
  </main>
</body>
</html>`;
}

function loginPage({ error } = {}) {
  return layout({
    title: 'Connexion',
    body: `
      <div class="login-box">
        <h1>🤖 Dashboard du bot</h1>
        <p>Connecte-toi pour gérer les réglages à distance.</p>
        ${error ? `<p class="success" style="border-color:var(--error);color:var(--error);background:rgba(237,66,69,0.12);">${escapeHtml(error)}</p>` : ''}
        <form method="post" action="/login" style="max-width:320px;margin:0 auto;text-align:left;">
          <label class="field">
            <span>Utilisateur (ce que tu veux)</span>
            <input type="text" name="username" required autofocus>
          </label>
          <label class="field">
            <span>Mot de passe</span>
            <input type="password" name="password" required>
          </label>
          <button type="submit">Se connecter</button>
        </form>
      </div>
    `,
  });
}

function guildsPage({ guilds, user, saved }) {
  const cards = guilds.length
    ? guilds.map((g) => `
      <a class="card" href="/guild/${encodeURIComponent(g.id)}">
        ${g.icon ? `<img src="${escapeHtml(g.icon)}" alt="">` : `<div class="icon-fallback">🤖</div>`}
        <span>${escapeHtml(g.name)}</span>
      </a>
    `).join('')
    : `<p>Le bot n'est présent sur aucun serveur pour l'instant.</p>`;

  return layout({
    title: 'Mes serveurs',
    user,
    body: `
      <h1>Mes serveurs</h1>
      ${saved ? `<p class="success">Réglages enregistrés ✅</p>` : ''}
      <div class="grid">${cards}</div>
    `,
  });
}

// Description de chaque réglage éditable : la clé envoyée à l'API du bot,
// le libellé affiché, et le type de menu déroulant à utiliser.
const FIELDS = [
  { key: 'welcomeChannelId', label: 'Salon de bienvenue', type: 'channels' },
  { key: 'leaveChannelId', label: 'Salon de départ', type: 'channels' },
  { key: 'modLogChannelId', label: 'Salon des logs de modération', type: 'channels' },
  { key: 'honeypotChannelId', label: 'Salon piège (sanctionne quiconque y écrit)', type: 'channels' },
  { key: 'suggestionsChannelId', label: 'Salon des suggestions (/suggestion)', type: 'channels' },
  { key: 'bugsChannelId', label: 'Salon des rapports de bug (/bug)', type: 'channels' },
  { key: 'aiChannelId', label: "Salon où l'IA répond à tous les messages", type: 'channels' },
  { key: 'ticketCategoryId', label: 'Catégorie des tickets', type: 'categories' },
  { key: 'ticketStaffRoleId', label: 'Rôle du staff (voit les tickets)', type: 'roles' },
  { key: 'tempVoiceTriggerId', label: 'Salon vocal "➕ Créer" (vocaux temporaires)', type: 'voiceChannels' },
];

function settingsPage({ guild, settings, options, user, saved }) {
  const fields = FIELDS.map(({ key, label, type }) => {
    const list = options[type] || [];
    const current = settings[key] || '';
    const optionTags = [`<option value="">— Aucun —</option>`]
      .concat(list.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === current ? 'selected' : ''}>${escapeHtml(item.name)}</option>`))
      .join('');
    return `
      <label class="field">
        <span>${escapeHtml(label)}</span>
        <select name="${key}">${optionTags}</select>
      </label>
    `;
  }).join('');

  return layout({
    title: guild.name,
    user,
    body: `
      <a class="back" href="/">← Tous les serveurs</a>
      <h1>${escapeHtml(guild.name)}</h1>
      ${saved ? `<p class="success">Réglages enregistrés ✅</p>` : ''}
      <form method="post" action="/guild/${encodeURIComponent(guild.id)}">
        ${fields}
        <button type="submit">Enregistrer</button>
      </form>
    `,
  });
}

function errorPage({ title = 'Erreur', message, user = null }) {
  return layout({
    title,
    user,
    body: `
      <a class="back" href="/">← Tous les serveurs</a>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(message)}</p>
    `,
  });
}

module.exports = { loginPage, guildsPage, settingsPage, errorPage, escapeHtml };
