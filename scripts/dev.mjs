import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { parseArgs } from 'node:util';
import './build.mjs';

const { default: worker } = await import('../dist/server/index.js');
const { values } = parseArgs({ options: {
  host: { type: 'string' }, port: { type: 'string' }, strictPort: { type: 'boolean' },
} });
const port = Number(values.port ?? process.env.PORT ?? 3000);
const host = values.host ?? '127.0.0.1';
createServer(async (incoming, outgoing) => {
  try {
    const response = await worker.fetch(new Request(new URL(incoming.url, 'http://localhost'), {
      method: incoming.method, headers: incoming.headers,
    }));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    outgoing.writeHead(500);
    outgoing.end();
  }
}).listen(port, host, () => console.log('Consulta CNAE na porta ' + port));
