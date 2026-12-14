import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import { expect, it, vi } from 'vitest';
import { startServer } from '../../src/serve/server.js';

vi.mock('node:http', () => ({ createServer: vi.fn() }));

function fakeServer(failure?: Error) {
  const server = Object.assign(new EventEmitter(), {
    maxConnections: 0,
    listen(port: number, host: string, ready: () => void) {
      expect([host, port]).toEqual(['127.0.0.1', 8787]);
      if (failure) server.emit('error', failure);
      else ready();
    },
    address: () => ({ address: '127.0.0.1', port: 8787 }),
    close: (done: () => void) => done(),
    closeAllConnections: vi.fn(),
  });
  vi.mocked(createServer).mockReturnValueOnce(server as unknown as ReturnType<typeof createServer>);
  return server;
}

const snapshot = { port: 8787, html: '', csp: '' };
it('checks timeouts every second and handles repeated errors after binding', async () => {
  const server = fakeServer();
  const listener = await startServer(snapshot);
  expect(createServer).toHaveBeenCalledWith(expect.objectContaining({
    connectionsCheckingInterval: 1000, headersTimeout: 5000, requestTimeout: 10000,
  }), expect.any(Function));
  expect(server.maxConnections).toBe(32);
  expect(() => {
    server.emit('error', new Error('first'));
    server.emit('error', new Error('second'));
  }).not.toThrow();
  await listener.close();
});

it('rejects with the original error before binding', async () => {
  const failure = new Error('bind failed');
  fakeServer(failure);
  await expect(startServer(snapshot)).rejects.toBe(failure);
});
