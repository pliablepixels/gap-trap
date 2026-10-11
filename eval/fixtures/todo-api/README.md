# todo-api

A small JSON API for todos, built on `node:http` with no runtime
dependencies. Data lives in memory and is lost on restart.

```
npm install
npm start          # listens on PORT, default 3000
npm test
```

## Endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/todos` | Paged: `?page=1&pageSize=10`. Filter with `?done=true` or `?done=false`. |
| POST | `/todos` | Body `{ "title": "...", "done": false }`. `done` is optional. |
| GET | `/todos/:id` | |
| PATCH | `/todos/:id` | Body with `title` and/or `done`. |
| DELETE | `/todos/:id` | 204 on success. |

Errors come back as `{ "error": "...", "details": [...] }` with a 4xx or
5xx status. Logs are JSON lines on stderr; set `LOG_LEVEL=debug` to see
every request.
