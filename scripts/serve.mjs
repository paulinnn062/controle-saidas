// Servidor estático simples para testar no PC e no celular (mesma rede Wi-Fi).
// Uso: npm run serve   (porta padrão 8080; outra porta: npm run serve -- 9000)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join, extname, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(fileURLToPath(new URL('..', import.meta.url)));
const porta = Number(process.argv[2]) || 8080;

const tipos = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8',
};

createServer(async (req, res) => {
  try {
    let caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (caminho.endsWith('/')) caminho += 'index.html';
    const arquivo = normalize(join(raiz, caminho));
    if (!arquivo.startsWith(raiz) || arquivo.includes('node_modules')) {
      res.writeHead(403).end('Proibido');
      return;
    }
    const info = await stat(arquivo);
    if (!info.isFile()) throw new Error('não é arquivo');
    const corpo = await readFile(arquivo);
    res.writeHead(200, {
      'Content-Type': tipos[extname(arquivo)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(corpo);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado');
  }
}).listen(porta, '0.0.0.0', () => {
  console.log(`\nControle de Saídas rodando:`);
  console.log(`  No PC:      http://localhost:${porta}/`);
  for (const lista of Object.values(networkInterfaces())) {
    for (const end of lista || []) {
      if (end.family === 'IPv4' && !end.internal) console.log(`  No celular: http://${end.address}:${porta}/`);
    }
  }
  console.log('\nCtrl+C para parar.');
});
