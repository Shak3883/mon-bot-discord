// server.js
// Un hébergeur web gratuit (ex: Render) attend que l'app écoute sur un port HTTP
// pour la considérer "en vie". Un bot Discord n'en a normalement pas besoin,
// donc on ouvre un mini serveur qui répond juste "OK" — ça sert aussi de point
// à "pinguer" régulièrement (voir le README) pour empêcher le service de s'endormir.

const http = require('http');
const config = require('./config');

function startKeepAliveServer() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Le bot est en ligne ✅');
  });

  server.listen(config.port, () => {
    console.log(`🌐 Mini serveur web démarré sur le port ${config.port} (pour l'hébergement)`);
  });
}

module.exports = { startKeepAliveServer };
