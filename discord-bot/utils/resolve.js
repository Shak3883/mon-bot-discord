// utils/resolve.js
// Petites fonctions pour retrouver un membre, un rôle ou un salon à partir de ce qu'un
// humain tape dans un champ texte (un ID brut, une mention <@123>, ou juste un nom).
// Utilisé par /gerer-serv, qui ne peut pas utiliser les menus de sélection habituels
// pour un serveur DIFFÉRENT de celui où la commande est lancée (limite de Discord : les
// menus "choisir un rôle/membre/salon" ne proposent que les éléments du serveur courant).

function extractId(input) {
  const match = input.trim().match(/\d{15,25}/);
  return match ? match[0] : null;
}

async function resolveMember(guild, input) {
  const id = extractId(input);
  if (id) {
    const byId = await guild.members.fetch(id).catch(() => null);
    if (byId) return byId;
  }
  const search = input.trim().toLowerCase().replace(/^@/, '');
  const all = await guild.members.fetch().catch(() => null);
  if (!all) return null;
  return (
    all.find((m) => m.user.username.toLowerCase() === search) ||
    all.find((m) => m.displayName.toLowerCase() === search) ||
    all.find((m) => m.user.username.toLowerCase().includes(search)) ||
    null
  );
}

function resolveRole(guild, input) {
  const id = extractId(input);
  if (id) {
    const byId = guild.roles.cache.get(id);
    if (byId) return byId;
  }
  const search = input.trim().toLowerCase();
  return (
    guild.roles.cache.find((r) => r.name.toLowerCase() === search) ||
    guild.roles.cache.find((r) => r.name.toLowerCase().includes(search)) ||
    null
  );
}

function resolveChannel(guild, input) {
  const id = extractId(input);
  if (id) {
    const byId = guild.channels.cache.get(id);
    if (byId) return byId;
  }
  const search = input.trim().toLowerCase().replace(/^#/, '');
  return (
    guild.channels.cache.find((c) => c.name.toLowerCase() === search) ||
    guild.channels.cache.find((c) => c.name.toLowerCase().includes(search)) ||
    null
  );
}

module.exports = { resolveMember, resolveRole, resolveChannel };
