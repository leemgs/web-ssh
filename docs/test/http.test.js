'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');

test('serves the application and health endpoint', async (context) => {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  context.after(() => new Promise(resolve => server.close(resolve)));

  const { port } = server.address();
  const health = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const home = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(home.status, 200);
  const markup = await home.text();
  assert.match(markup, /ORBIT <b>\(Web SSH\)<\/b>/);
  assert.match(markup, /새 SSH 연결/);
  assert.match(markup, /id="host"[^>]+value="leemgs\.mooo\.com"/);
  assert.match(markup, /data-host="leemgs\.mooo\.com"/);
  assert.match(markup, /data-host="myoci\.mooo\.com"/);
  assert.match(markup, /data-host="myoci-arm\.mooo\.com"/);
  assert.match(markup, /id="username"[^>]+value="ubuntu"/);

  const app = await fetch(`http://127.0.0.1:${port}/app.js`);
  assert.equal(app.status, 200);
  assert.match(await app.text(), /wss:\/\/leemgs\.mooo\.com\/ssh/);

  // assets needed by the access gate and the vendored terminal must be served
  for (const asset of ['/assets/site.js', '/config/access.json', '/vendor/xterm.js', '/vendor/xterm.css', '/vendor/addon-fit.js', '/styles.css', '/index.html']) {
    const response = await fetch(`http://127.0.0.1:${port}${asset}`);
    assert.equal(response.status, 200, asset);
  }
  const access = await (await fetch(`http://127.0.0.1:${port}/config/access.json`)).json();
  assert.ok(Array.isArray(access.digests) && access.digests.length > 0);

  // security headers
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('x-frame-options'), 'DENY');
  assert.equal(home.headers.get('referrer-policy'), 'no-referrer');

  // the page loads its terminal library from the local vendor copy
  assert.match(markup, /src="\.\/vendor\/xterm\.js"/);
  assert.match(markup, /src="\.\/assets\/site\.js"/);
  assert.doesNotMatch(markup, /cdn\.jsdelivr\.net/);

  // files outside the whitelist are not served
  const secret = await fetch(`http://127.0.0.1:${port}/server.js`);
  assert.notEqual(secret.status, 200);
});
