import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'notebook-chrome-v16.spec.ts',workers:1,
 use:{baseURL:'http://127.0.0.1:5194',channel:'chrome',viewport:{width:834,height:1194}},
 webServer:{command:'npm run dev -- --port 5194 --strictPort',url:'http://127.0.0.1:5194',reuseExistingServer:false,env:{JOENOTES_ACCESS_KEY:'e2e-private-access-key-only',JOENOTES_ACCESS_SIGNING_SECRET:'e2e-cookie-signing-secret-for-tests-only-0000'}},reporter:'list'
});
