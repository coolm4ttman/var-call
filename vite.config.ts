import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Serve the Vercel functions in api/ from the dev server, so `npm run dev` is the whole app */
function api(): Plugin {
  return {
    name: 'api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const name = req.url?.match(/^\/api\/([a-z]+)/)?.[1];
        if (!name) return next();
        try { (await server.ssrLoadModule(`/api/${name}.ts`)).default(req, res); }
        catch (e) { res.statusCode = 500; res.end(String(e)); }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  /* Give the functions the server-side keys from .env.local. Only VITE_ ones ever reach the browser. */
  const env = loadEnv(mode, process.cwd(), '');
  for (const k of Object.keys(env)) if (k.startsWith('CLICKHOUSE_')) process.env[k] ??= env[k];
  return { plugins: [api()], test: { include: ['tests/unit/**/*.test.ts', 'tests/clickhouse/**/*.test.ts'] } };
});
