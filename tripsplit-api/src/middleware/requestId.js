import crypto from 'node:crypto';

const REQUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

export function requestIdMiddleware(req, res, next) {
  const incoming = req.get('X-Request-Id');
  const id = incoming && REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}
