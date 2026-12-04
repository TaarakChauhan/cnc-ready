import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const game = await readFile(new URL('../dist/index.html', import.meta.url));
const port = Number(process.env.PORT || 4173);
createServer((request, response) => {
  if ((request.url || '/').split('?')[0] !== '/') {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(game);
}).listen(port, '127.0.0.1', () => console.log('CNC Ready: http://127.0.0.1:' + port));
