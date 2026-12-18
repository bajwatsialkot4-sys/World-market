import crypto from 'node:crypto';

let cachedApp = null;
let loadPromise = null;
let loadStage = 'init';

const SECRET_PATTERNS = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bre_[A-Za-z0-9_]{8,}\b/g,
  /\bAIza[A-Za-z0-9_-]{10,}\b/g,
  /\bsk-[A-Za-z0-9_-]{10,}\b/g
];

function redactSecrets(raw) {
  let out = String(raw || '').replace(/[\r\n\0]+/g, ' ').trim();
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, '[REDACTED]');
  }
  return out.slice(0, 400);
}

function safePath(req) {
  try {
    const url = typeof req?.url === 'string' ? req.url : '/';
    const qIdx = url.indexOf('?');
    return (qIdx >= 0 ? url.slice(0, qIdx) : url).slice(0, 200);
  } catch {
    return '/';
  }
}

function safeErrorCode(err) {
  const code = typeof err?.code === 'string' ? err.code : typeof err?.name === 'string' ? err.name : 'RUNTIME_ERROR';
  return code.replace(/[^A-Za-z0-9_:-]/g, '').slice(0, 64) || 'RUNTIME_ERROR';
}

function getRequestId(req) {
  const vercelId = req?.headers?.['x-vercel-id'];
  if (typeof vercelId === 'string' && vercelId.trim()) {
    return vercelId.trim().slice(0, 80);
  }
  return crypto.randomBytes(6).toString('hex');
}

function logSafeError(stage, err, req, requestId) {
  console.error(
    JSON.stringify({
      level: 'error',
      scope: 'vercel_api',
      stage,
      code: safeErrorCode(err),
      name: typeof err?.name === 'string' ? err.name : 'Error',
      message: redactSecrets(err?.message || String(err)),
      method: typeof req?.method === 'string' ? req.method : 'UNKNOWN',
      path: safePath(req),
      node: process.version,
      requestId
    })
  );
  if (typeof err?.stack === 'string') {
    console.error(redactSecrets(err.stack.split('\n').slice(0, 8).join(' | ')));
  }
}

function sendJson(res, statusCode, payload) {
  if (res.writableEnded) return;
  try {
    if (!res.headersSent) {
      res.statusCode = statusCode;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
    }
    res.end(JSON.stringify(payload));
  } catch {
    // Response stream already closed
  }
}

async function getApp() {
  if (cachedApp) return cachedApp;
  if (!loadPromise) {
    loadPromise = (async () => {
      loadStage = 'import_server_bundle';
      const mod = await import('./_server.mjs');
      loadStage = 'resolve_export';
      const app = mod?.default || mod?.app;
      if (typeof app !== 'function') {
        const err = new Error('Server bundle did not export an Express application.');
        err.code = 'INVALID_SERVER_EXPORT';
        throw err;
      }
      cachedApp = app;
      loadStage = 'ready';
      return cachedApp;
    })().catch((err) => {
      loadPromise = null;
      throw err;
    });
  }
  return loadPromise;
}

export default async function handler(req, res) {
  const requestId = getRequestId(req);
  let app;
  try {
    app = await getApp();
  } catch (err) {
    logSafeError(loadStage, err, req, requestId);
    sendJson(res, 500, {
      ok: false,
      sent: false,
      status: 'failed',
      error: 'API server failed to initialize.',
      code: safeErrorCode(err),
      stage: loadStage,
      node: process.version,
      requestId
    });
    return;
  }

  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    if (res.writableEnded) {
      done();
      return;
    }

    res.once('finish', done);
    res.once('close', done);
    res.once('error', (err) => {
      logSafeError('response_stream', err, req, requestId);
      done();
    });

    try {
      app(req, res, (err) => {
        if (err) {
          logSafeError('express_next', err, req, requestId);
          sendJson(res, 500, {
            ok: false,
            sent: false,
            status: 'failed',
            error: 'Internal server error.',
            code: safeErrorCode(err),
            stage: 'express_next',
            requestId
          });
        } else if (!res.headersSent && !res.writableEnded) {
          sendJson(res, 404, {
            ok: false,
            sent: false,
            status: 'failed',
            error: 'API endpoint not found.',
            requestId
          });
        }
        done();
      });
    } catch (err) {
      logSafeError('express_sync', err, req, requestId);
      sendJson(res, 500, {
        ok: false,
        sent: false,
        status: 'failed',
        error: 'Internal server error.',
        code: safeErrorCode(err),
        stage: 'express_sync',
        requestId
      });
      done();
    }
  });
}
