import { connect } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { startServer } from '../../src/serve/server.js';
import { cspOf, renderHtml } from '../../src/index.js';
import { small } from '../report/sample.js';

const html = renderHtml(small), csp = cspOf(html);
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { server = await startServer({ port: 0, html, csp }); });
afterAll(async () => { await server?.close(); });

function request(method: string, path: string, hosts: string[]) {
  return new Promise<string>((resolve, reject) => {
    const socket = connect(server.port, '127.0.0.1');
    socket.setTimeout(3000, () => socket.destroy(new Error('timeout')));
    socket.on('error', reject);
    let raw = '';
    socket.setEncoding('utf8');
    socket.on('data', data => { raw += data; });
    socket.on('end', () => resolve(raw));
    const headers = hosts.map(h => 'Host: ' + h + ':' + server.port);
    socket.write([method + ' ' + path + ' HTTP/1.1', ...headers, 'Connection: close', '', ''].join('\r\n'));
  });
}

it.each([
  ['GET', '/', ['127.0.0.1'], 200], ['HEAD', '/index.html', ['localhost'], 200],
  ['GET', '/?v=1', ['LOCALHOST'], 200], ['GET', '/', [], 403],
  ['GET', '/', ['localhost', 'localhost'], 403], ['POST', '/bad', ['other'], 403],
  ['CONNECT', 'localhost:80', ['localhost'], 405],
  ['OPTIONS', '/', ['localhost'], 405], ['POST', '/', ['localhost'], 405],
  ['GET', '/..', ['localhost'], 404], ['GET', 'http://localhost/', ['localhost'], 404],
] as const)('%s %s with %j yields %d', async (method, path, hosts, status) => {
  const raw = await request(method, path, [...hosts]);
  const [head, ...body] = raw.split('\r\n\r\n');
  expect(head).toContain('HTTP/1.1 ' + status);
  expect(head).not.toMatch(/access-control-/i);
  for (const line of ['Cache-Control: no-store', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: no-referrer',
    'Cross-Origin-Resource-Policy: same-origin', 'Content-Security-Policy: ' +
      (status === 200 ? csp : "default-src 'none'") + "; frame-ancestors 'none'"]) expect(head).toContain(line);
  if (status === 405) expect(head).toContain('Allow: GET, HEAD');
  if (status === 200) {
    expect(head).toContain('Content-Length: ' + Buffer.byteLength(html));
    expect(body.join('\r\n\r\n')).toBe(method === 'HEAD' ? '' : html);
  } else expect(body.join('')).not.toContain('agent-ledger');
});

it('releases a bound port', async () => {
  const first = await startServer({ port: 0, html, csp });
  await first.close();
  const next = await startServer({ port: first.port, html, csp });
  await next.close();
});
