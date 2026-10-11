// Response writing and request body parsing. Handlers never touch
// res.writeHead or JSON.parse themselves.
import { MAX_BODY_BYTES } from './config.js';

/** Thrown anywhere in a handler; the server turns it into an error response. */
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

export function sendNoContent(res) {
  res.writeHead(204);
  res.end();
}

export function sendError(res, status, message, details) {
  sendJson(res, status, details ? { error: message, details } : { error: message });
}

/** Read and parse a JSON request body, refusing anything over `limit` bytes. */
export async function readJsonBody(req, limit = MAX_BODY_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'request body too large');
    chunks.push(chunk);
  }
  if (size === 0) throw new HttpError(400, 'request body required');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'request body is not valid JSON');
  }
}
