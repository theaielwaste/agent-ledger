import { createServer, type IncomingMessage, ServerResponse } from 'node:http';

interface Snapshot { port: number; html: string; csp: string }
interface Listener { port: number; close(): Promise<void> }

export function startServer({ port, html, csp }: Snapshot): Promise<Listener> {
  const page = Buffer.from(html);
  let bound = 0;
  function respond(req: IncomingMessage, res: ServerResponse) {
    const remote = req.socket.remoteAddress;
    if (remote !== '127.0.0.1' && remote !== '::ffff:127.0.0.1') return req.socket.destroy();
    const hosts = req.headersDistinct.host ?? [];
    const host = hosts[0]?.toLowerCase();
    const path = req.url?.split('?', 1)[0];
    let status = 200;
    if (hosts.length !== 1 || (host !== '127.0.0.1:' + bound && host !== 'localhost:' + bound)) status = 403;
    else if (req.method !== 'GET' && req.method !== 'HEAD') status = 405;
    else if (path !== '/' && path !== '/index.html') status = 404;
    const ok = status === 200;
    const body = ok ? page : Buffer.from(String(status) + '\n');
    if (status === 405) res.setHeader('Allow', 'GET, HEAD');
    res.writeHead(status, {
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': (ok ? csp : "default-src 'none'") + "; frame-ancestors 'none'",
      'Content-Type': (ok ? 'text/html' : 'text/plain') + '; charset=utf-8',
      'Content-Length': body.length, Connection: 'close',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  // Check Host ourselves so missing and duplicate values receive the same refusal.
  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 5000, requestTimeout: 10000,
    connectionsCheckingInterval: 1000, requireHostHeader: false }, respond);
  server.maxConnections = 32;
  server.on('checkContinue', respond);
  server.on('checkExpectation', respond);
  // CONNECT bypasses the ordinary request event. Apply the same Host and method checks.
  server.on('connect', req => {
    const response = new ServerResponse(req);
    response.assignSocket(req.socket);
    response.once('finish', () => req.socket.end());
    respond(req, response);
  });
  server.on('clientError', (_, socket) => socket.destroy());
  function close() {
    return new Promise<void>(resolve => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string' || addr.address !== '127.0.0.1') {
        void close().then(() => reject(Object.assign(new Error('Invalid binding'), { code: 'EADDRNOTAVAIL' })));
        return;
      }
      bound = addr.port;
      resolve({ port: bound, close });
    });
  });
}
