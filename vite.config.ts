import { defineConfig, type Connect, type Plugin } from 'vite';
import { ADMIN_CSP, CSP } from './csp';

/**
 * Adds the CSP meta tag to the built pages only: the dev server injects
 * inline styles. The admin page gets its own policy (csp.ts ADMIN_CSP); the
 * public page keeps CSP unchanged.
 */
function cspMeta(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) =>
        html.replace(
          '<head>',
          `<head>\n    <meta http-equiv="Content-Security-Policy" content="${ctx.path.endsWith('/admin.html') ? ADMIN_CSP : CSP}" />`,
        ),
    },
  };
}

/** /admin serves admin.html under `vite` and `vite preview`, as netlify.toml's rewrite does in production. */
export const adminRewrite: Connect.NextHandleFunction = (req, _res, next) => {
  const m = /^\/admin\/?(\?.*)?$/.exec(req.url ?? '');
  if (m) req.url = `/admin.html${m[1] ?? ''}`;
  next();
};

function adminRoute(): Plugin {
  return {
    name: 'admin-route',
    configureServer: (server) => void server.middlewares.use(adminRewrite),
    configurePreviewServer: (server) => void server.middlewares.use(adminRewrite),
  };
}

// base is '/' (not './'): replay pages live at /c/<code>, and relative asset
// paths would resolve under /c/.
export default defineConfig({
  base: '/',
  plugins: [adminRoute(), cspMeta()],
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
    rollupOptions: {
      input: { main: 'index.html', admin: 'admin.html' },
    },
  },
});
