import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'tablet-gestures.spec.ts',workers:1,fullyParallel:false,globalSetup:'./tests/access-setup.ts',
 use:{storageState:'test-results/access-session.json',baseURL:'http://127.0.0.1:5181',headless:true,viewport:{width:834,height:1000},hasTouch:true,isMobile:true},
 projects:[{name:'Chrome tablet',use:{browserName:'chromium',channel:'chrome'}},{name:'WebKit tablet',use:{browserName:'webkit'}}],
 webServer:{command:'npm run dev -- --port 5181 --strictPort --configLoader runner',url:'http://127.0.0.1:5181',reuseExistingServer:false,env:{JOENOTES_ACCESS_KEY:'e2e-private-access-key-only',JOENOTES_ACCESS_SIGNING_SECRET:'e2e-cookie-signing-secret-for-tests-only-0000'}},reporter:'list',
});
