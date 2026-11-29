const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
process.env.NODE_ENV = 'test';
const { inviteCode, developmentOwnerAllowed } = require('../dist/modules/ownerInvites/router');
const { env } = require('../dist/config/env');

test('owner codes require exactly six ASCII letters/digits', () => {
  assert.equal(inviteCode(' devown '), 'DEVOWN');
  for (const code of [null, 123456, 'AAAAA', 'AAAAAAA', '개발자코드', 'DEV OW'])
    assert.throws(() => inviteCode(code), { status: 400 });
});

test('developer login requires explicit development, loopback binding and the real socket address', async () => {
  const saved = { ...env }, flag = process.env.DEV_OWNER_ACCESS;
  const local = { socket: { remoteAddress: '127.0.0.1' } };
  try {
    env.nodeEnv = 'development'; env.host = '127.0.0.1';
    delete process.env.DEV_OWNER_ACCESS;
    assert.equal(developmentOwnerAllowed(local), false);
    process.env.DEV_OWNER_ACCESS = 'true';
    assert.equal(developmentOwnerAllowed(local), true);
    assert.equal(developmentOwnerAllowed({ socket: { remoteAddress: '10.0.0.1' } }), false);
    env.host = '0.0.0.0'; assert.equal(developmentOwnerAllowed(local), false);
    env.host = '127.0.0.1'; env.nodeEnv = 'production';
    assert.equal(developmentOwnerAllowed(local), false);
    const { app } = require('../dist/app');
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/auth/dev/owner`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '127.0.0.1' }, body: JSON.stringify({ code: 'DEVOWN' }),
      });
      assert.equal(response.status, 404);
    } finally { await new Promise(resolve => server.close(resolve)); }
  } finally {
    Object.assign(env, saved);
    if (flag === undefined) delete process.env.DEV_OWNER_ACCESS; else process.env.DEV_OWNER_ACCESS = flag;
  }
});
