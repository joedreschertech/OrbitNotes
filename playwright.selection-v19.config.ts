import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'selection-canvas-v19.spec.ts',workers:1,
 use:{baseURL:'http://127.0.0.1:5196',viewport:{width:834,height:1194}},
 projects:[{name:'Chrome selection',use:{browserName:'chromium',channel:'chrome'}},{name:'WebKit selection',use:{browserName:'webkit'}}],
 webServer:{command:'npm run dev -- --port 5196 --strictPort --configLoader runner',url:'http://127.0.0.1:5196',reuseExistingServer:false,env:{JOENOTES_ACCESS_KEY:'e2e-private-access-key-only',JOENOTES_ACCESS_SIGNING_SECRET:'e2e-cookie-signing-secret-for-tests-only-0000'}},reporter:'list'
});
