// Run with: npm run test:unit (bundles server-status.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const { statusRows, statusAdvice } = require('../.tmp/server-status.bundle.js');

const up = { ok: true, status: 200, ms: 12, body: { version: '1.2.1' } };
const gone = { ok: false, status: 0, ms: 8000, body: null };
const healthy = {
  online: true,
  resource: up,
  agent: up,
  library: { bibles: 13, commentaries: 5, dictionaries: 5 },
  dependencies: {
    ollama: { reachable: true, embeddingModel: 'mxbai-embed-large', modelInstalled: true },
    index: { state: 'ready', chunks: 12345, pendingModules: 0 },
  },
  chat: 'connected',
};
const row = (checks, id) => statusRows(checks).find((r) => r.id === id);
const HOST = 'pc.tail00e197.ts.net';

// all well: every row ok, nothing to do
{
  assert.ok(statusRows(healthy).every((r) => r.state === 'ok'));
  assert.equal(statusAdvice(healthy, HOST), null);
  assert.equal(row(healthy, 'resource').detail, 'Version 1.2.1 · 12 ms');
  assert.equal(row(healthy, 'index').detail, '12,345 passages');
}

// the phone can't reach the PC: say so, and mention Tailscale only when that's the route
{
  const checks = { ...healthy, resource: gone, agent: gone, library: null, dependencies: null, chat: 'disconnected' };
  assert.equal(row(checks, 'resource').state, 'down');
  assert.equal(row(checks, 'resource').detail, 'No answer');
  assert.equal(row(checks, 'chat'), undefined);
  assert.match(statusAdvice(checks, HOST), /Tailscale is connected/);
  assert.match(statusAdvice(checks, '192.168.1.5'), /same network/);
  assert.match(statusAdvice({ ...checks, online: false }, HOST), /no network connection/);
}

// one server down, or answering with an error
{
  const checks = { ...healthy, agent: { ok: false, status: 503, ms: 20, body: null }, dependencies: null };
  assert.equal(row(checks, 'agent').detail, 'Error 503');
  assert.match(statusAdvice(checks, HOST), /study server/);
}

// an older study server has no dependency check: those rows are simply left out
{
  const checks = { ...healthy, dependencies: null };
  assert.equal(row(checks, 'ollama'), undefined);
  assert.equal(statusAdvice(checks, HOST), null);
}

// Ollama stopped, model missing, index not loaded yet
{
  const deps = (ollama, index) => ({ ...healthy, dependencies: { ollama, index } });
  const stopped = deps(
    { reachable: false, embeddingModel: 'm', modelInstalled: false },
    { state: 'notLoaded', chunks: 0, pendingModules: 0 },
  );
  assert.equal(row(stopped, 'ollama').state, 'down');
  assert.equal(row(stopped, 'index').state, 'ok');
  assert.match(statusAdvice(stopped, HOST), /Ollama/);

  const missing = deps(
    { reachable: true, embeddingModel: 'm', modelInstalled: false },
    { state: 'failed', chunks: 0, pendingModules: 0 },
  );
  assert.equal(row(missing, 'ollama').detail, 'Model m is missing');
  assert.equal(row(missing, 'index').state, 'down');
}

console.log('server status: all assertions passed');
