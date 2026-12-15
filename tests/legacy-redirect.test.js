import test from 'node:test';
import assert from 'node:assert/strict';
import { createLegacyServer } from '../server/legacy-redirect.js';
import { runtimeConfig } from '../server/config.js';

test('legacy links go to the same path on the replacement site', async t => {
  const origin = 'https://ortaq-sore.onrender.com';
  const { legacyRedirectOrigin } = runtimeConfig({ LEGACY_REDIRECT_ORIGIN: origin });
  const server = createLegacyServer(legacyRedirectOrigin);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const base = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(base + '/?source=bookmark', { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), origin + '/?source=bookmark');
  const deceptivePath = await fetch(base + '//other-host.example/a', { redirect: 'manual' });
  assert.equal(new URL(deceptivePath.headers.get('location')).origin, origin);

  assert.equal((await fetch(base + '/healthz')).status, 200);
  assert.equal((await fetch(base + '/', { method: 'POST', redirect: 'manual' })).status, 405);
  assert.throws(() => runtimeConfig({ LEGACY_REDIRECT_ORIGIN: 'http://example.test/' }), /HTTPS origin/);
});
