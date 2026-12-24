import {defineConfig} from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {accessDev} from './scripts/access-dev.mjs';
import {readFileSync} from 'node:fs';
const release={version:JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).version as string,build:new Date().toISOString()};
export default defineConfig({
 define:{__JOENOTES_VERSION__:JSON.stringify(release.version),__JOENOTES_BUILD__:JSON.stringify(release.build)},
 base:'./',publicDir:process.env.JOENOTES_PUBLIC_DIR||'public',plugins:[react(),tailwindcss(),accessDev(),{name:'joenotes-release',generateBundle(){this.emitFile({type:'asset',fileName:'release.json',source:JSON.stringify(release)});}}],
 build:{license:{fileName:'third-party-licenses.md'},outDir:process.env.JOENOTES_BUILD_OUTPUT||'dist',rollupOptions:{input:{app:'index.html',notebook:'notebook.html'}}},
 server:{headers:{'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'},watch:{ignored:['**/coverage/**','**/test-results/**','**/verification/**','**/dist/**']}},
 test:{include:['src/**/*.test.ts','tests/**/*.test.ts'],coverage:{provider:'v8',
  include:['src/vault.ts','src/document-schema.ts','src/chart-model.ts','src/ChartGraphic.tsx','src/table-chart.ts','src/note-find.ts','src/ai-history.ts','src/folder-overview.ts','src/note-io.ts','src/cloud/config.ts','src/cloud/codec.ts','src/cloud/sync.ts','src/cloud/transport.ts','src/local-vault.ts','desktop/notebook-validation.cjs','desktop/storage.cjs','desktop/chart-validation.cjs','desktop/ai-service.cjs','desktop/ai-credentials.cjs','desktop/ai-context.cjs','desktop/ai-context-cache.cjs','desktop/ai-history.cjs','desktop/ai-usage.cjs','server/site-access.cjs','server/hosted-ai.cjs'],
  thresholds:{lines:80,statements:80,functions:80,branches:80}
 }}
});
