import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBackendEndpoints } from './backendEndpoints.js';

const local = { protocol: 'http:', hostname: 'localhost' };

test('browser endpoint defaults and explicit configuration are preserved', () => {
  assert.deepEqual(resolveBackendEndpoints({}, local), { http: 'http://localhost:2567', ws: 'ws://localhost:2567' });
  assert.deepEqual(resolveBackendEndpoints({}, { protocol: 'https:', hostname: 'game.example' }),
    { http: 'https://game.example:2567', ws: 'wss://game.example:2567' });
  assert.deepEqual(resolveBackendEndpoints({ VITE_BACKEND_HTTP_URL: 'https://api.example', VITE_BACKEND_WS_URL: 'wss://api.example' }, local),
    { http: 'https://api.example', ws: 'wss://api.example' });
});

test('Android uses explicit secure endpoints, not the WebView origin', () => {
  assert.deepEqual(resolveBackendEndpoints({
    VITE_BACKEND_HTTP_URL: 'https://api.example/', VITE_BACKEND_WS_URL: 'wss://api.example/'
  }, local, true), { http: 'https://api.example', ws: 'wss://api.example' });
  assert.deepEqual(resolveBackendEndpoints({
    VITE_BACKEND_HTTP_URL: 'https:api.example', VITE_BACKEND_WS_URL: 'wss:/api.example'
  }, local, true), { http: 'https://api.example', ws: 'wss://api.example' });
});

test('Android rejects missing, malformed, loopback and cleartext endpoints', () => {
  for (const http of [undefined, '', '/api', 'not-a-url', 'http://api.example', 'https://localhost',
    'https://sub.localhost', 'https://127.1.2.3', 'https://0.0.0.0', 'https://[::1]', 'https://[::ffff:127.0.0.1]',
    'https://user:password@api.example', 'https://api.example?token=1']) {
    assert.throws(() => resolveBackendEndpoints({ VITE_BACKEND_HTTP_URL: http, VITE_BACKEND_WS_URL: 'wss://api.example' }, local, true));
  }
  for (const ws of [undefined, '', 'https://api.example', 'ws://api.example', 'wss://127.0.0.1']) {
    assert.throws(() => resolveBackendEndpoints({ VITE_BACKEND_HTTP_URL: 'https://api.example', VITE_BACKEND_WS_URL: ws }, local, true));
  }
});
