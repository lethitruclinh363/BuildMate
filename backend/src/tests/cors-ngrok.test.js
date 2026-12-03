const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createApp } = require('../app');
const { initSocket } = require('../sockets');

describe('BUILDMATE CORS Final Hardening & Verification (TC01 - TC09)', () => {
  let server;
  let port;
  let baseUrl;

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    initSocket(server);
    await new Promise((resolve) => server.listen(0, resolve));
    port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  function makeRequest({ path, method = 'GET', headers = {}, body = null }) {
    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(path, baseUrl);
      const reqHeaders = { ...headers };
      if (body && !reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }

      const req = http.request(
        {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port,
          path: parsedUrl.pathname + parsedUrl.search,
          method,
          headers: reqHeaders,
        },
        (res) => {
          let rawData = '';
          res.on('data', (chunk) => {
            rawData += chunk;
          });
          res.on('end', () => {
            let json = null;
            try {
              json = JSON.parse(rawData);
            } catch {
              // Non-JSON response
            }
            resolve({
              statusCode: res.statusCode,
              headers: res.headers,
              body: rawData,
              json,
            });
          });
        }
      );

      req.on('error', reject);
      if (body) {
        req.write(typeof body === 'string' ? body : JSON.stringify(body));
      }
      req.end();
    });
  }

  it('TC01: localhost:5173 is allowed with valid CORS headers', async () => {
    const res = await makeRequest({
      path: '/api/auth/login',
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type,Authorization',
      },
    });

    assert.equal(res.statusCode, 204);
    assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5173');
    assert.equal(res.headers['access-control-allow-credentials'], 'true');
  });

  it('TC02: localhost:5174 is allowed with valid CORS headers', async () => {
    const res = await makeRequest({
      path: '/api/auth/login',
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5174',
        'Access-Control-Request-Method': 'POST',
      },
    });

    assert.equal(res.statusCode, 204);
    assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5174');
    assert.equal(res.headers['access-control-allow-credentials'], 'true');
  });

  it('TC03: localhost:5175 is allowed with valid CORS headers', async () => {
    const res = await makeRequest({
      path: '/api/auth/login',
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5175',
        'Access-Control-Request-Method': 'POST',
      },
    });

    assert.equal(res.statusCode, 204);
    assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5175');
    assert.equal(res.headers['access-control-allow-credentials'], 'true');
  });

  it('TC04: Ngrok HTTPS origin https://juggle-could-lived.ngrok-free.dev is allowed', async () => {
    // Exact match
    const res = await makeRequest({
      path: '/api/auth/login',
      method: 'OPTIONS',
      headers: {
        Origin: 'https://juggle-could-lived.ngrok-free.dev',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(res.statusCode, 204);
    assert.equal(res.headers['access-control-allow-origin'], 'https://juggle-could-lived.ngrok-free.dev');
    assert.equal(res.headers['access-control-allow-credentials'], 'true');

    // Trailing slash normalization
    const resSlash = await makeRequest({
      path: '/api/auth/login',
      method: 'OPTIONS',
      headers: {
        Origin: 'https://juggle-could-lived.ngrok-free.dev/',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(resSlash.statusCode, 204);
    assert.equal(resSlash.headers['access-control-allow-origin'], 'https://juggle-could-lived.ngrok-free.dev/');
  });

  it('TC05: Invalid origin is rejected with HTTP 403 Forbidden (not 500)', async () => {
    const res = await makeRequest({
      path: '/api/auth/login',
      method: 'POST',
      headers: {
        Origin: 'https://unauthorized-evil-domain.com',
      },
      body: {
        email: 'test@buildmate.vn',
        password: 'Password123!',
      },
    });

    // Must be HTTP 403 Forbidden, NEVER HTTP 500 Internal Server Error
    assert.equal(res.statusCode, 403);
    assert.equal(res.headers['access-control-allow-origin'], undefined);
    assert.equal(res.json?.success, false);
    assert.equal(res.json?.message, 'CORS blocked');
  });

  it('TC06: Requests without Origin header are processed normally without CORS block', async () => {
    const res = await makeRequest({
      path: '/api/auth/login',
      method: 'POST',
      body: {}, // Missing credentials triggers 422 validation, proving it reached the controller
    });

    assert.equal(res.statusCode, 422);
    assert.equal(res.headers['access-control-allow-origin'], undefined);
    assert.equal(res.json?.success, false);
    assert.ok(res.json?.errors?.email);
  });

  it('TC07: OPTIONS preflight responds with 204 and allowed headers/methods', async () => {
    const res = await makeRequest({
      path: '/api/auth/login',
      method: 'OPTIONS',
      headers: {
        Origin: 'https://juggle-could-lived.ngrok-free.dev',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type,Authorization,X-Requested-With,ngrok-skip-browser-warning',
      },
    });

    assert.equal(res.statusCode, 204);
    assert.equal(res.headers['access-control-allow-origin'], 'https://juggle-could-lived.ngrok-free.dev');
    assert.ok(res.headers['access-control-allow-methods'].includes('POST'));
    assert.ok(res.headers['access-control-allow-headers'].includes('Content-Type'));
    assert.ok(res.headers['access-control-allow-headers'].includes('Authorization'));
    assert.notEqual(res.headers['access-control-allow-origin'], '*');
  });

  it('TC08: POST /api/auth/login from Ngrok origin passes CORS and reaches login handler', async () => {
    const res = await makeRequest({
      path: '/api/auth/login',
      method: 'POST',
      headers: {
        Origin: 'https://juggle-could-lived.ngrok-free.dev',
      },
      body: {
        email: 'authpg.customer.3428046@example.com',
        password: 'AuthPg2b',
      },
    });

    // In environment with DB connection, this returns 200 Login successful
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['access-control-allow-origin'], 'https://juggle-could-lived.ngrok-free.dev');
    assert.equal(res.headers['access-control-allow-credentials'], 'true');
    assert.equal(res.json?.success, true);
    assert.equal(res.json?.message, 'Login successful');
    assert.ok(res.json?.data?.token);
  });

  it('TC09: Socket.IO handshake accepts Ngrok origin and rejects unauthorized origin', async () => {
    // 9a: Valid Ngrok Origin
    const resAllowed = await makeRequest({
      path: '/socket.io/?EIO=4&transport=polling',
      method: 'GET',
      headers: {
        Origin: 'https://juggle-could-lived.ngrok-free.dev',
      },
    });

    assert.equal(resAllowed.headers['access-control-allow-origin'], 'https://juggle-could-lived.ngrok-free.dev');
    assert.equal(resAllowed.headers['access-control-allow-credentials'], 'true');
    assert.notEqual(resAllowed.json?.message, 'CORS blocked');

    // 9b: Unauthorized Origin rejected by Socket.IO CORS
    const resRejected = await makeRequest({
      path: '/socket.io/?EIO=4&transport=polling',
      method: 'GET',
      headers: {
        Origin: 'https://unauthorized-evil-domain.com',
      },
    });

    assert.notEqual(resRejected.headers['access-control-allow-origin'], 'https://unauthorized-evil-domain.com');
  });
});
