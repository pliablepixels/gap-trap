// HTTP server: routing, error handling, request logging.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { HttpError, sendError } from './http.js';
import { log } from './logger.js';
import { createRoutes } from './routes.js';
import { createStore } from './store.js';

export function createServer({ store = createStore() } = {}) {
  const routes = createRoutes(store);

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const started = Date.now();
    try {
      const matching = routes.filter((route) => route.pattern.test(url.pathname));
      if (matching.length === 0) return sendError(res, 404, 'not found');
      const route = matching.find((r) => r.method === req.method);
      if (!route) return sendError(res, 405, 'method not allowed');
      const params = url.pathname.match(route.pattern).groups ?? {};
      await route.handler(req, res, url, params);
    } catch (error) {
      if (error instanceof HttpError) return sendError(res, error.status, error.message, error.details);
      log.error('request failed', { method: req.method, path: url.pathname, error: error.message });
      sendError(res, 500, 'internal error');
    } finally {
      log.debug('request', { method: req.method, path: url.pathname, status: res.statusCode, ms: Date.now() - started });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3000);
  createServer().listen(port, () => log.info('listening', { port }));
}
