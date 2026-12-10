import { defineConfig, type Plugin } from 'vite';
import { CSP } from './csp';

/** Adds the CSP meta tag to the built page only: the dev server injects inline styles. */
function cspMeta(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) =>
        html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
    },
  };
}

// base is '/' (not './'): replay pages live at /c/<code>, and relative asset
// paths would resolve under /c/.
export default defineConfig({
  base: '/',
  plugins: [cspMeta()],
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
  },
});
