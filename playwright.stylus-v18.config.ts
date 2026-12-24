import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'stylus-contact-v18.spec.ts',workers:1,
 use:{baseURL:'http://127.0.0.1:5195',viewport:{width:834,height:1194}},
 projects:[{name:'Chrome stylus',use:{browserName:'chromium',channel:'chrome'}},{name:'WebKit stylus',use:{browserName:'webkit'}}],
 webServer:{command:'npm run dev -- --port 5195 --strictPort --configLoader runner',url:'http://127.0.0.1:5195',reuseExistingServer:false,env:{JOENOTES_ACCESS_KEY:'e2e-private-access-key-only',JOENOTES_ACCESS_SIGNING_SECRET:'e2e-cookie-signing-secret-for-tests-only-0000'}},reporter:'list'
});
