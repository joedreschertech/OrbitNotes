import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'pencil-render-v16.spec.ts',workers:1,fullyParallel:false,
 use:{baseURL:'http://127.0.0.1:5193',viewport:{width:834,height:1194},deviceScaleFactor:2,hasTouch:true},
 projects:[{name:'Chrome retina',use:{browserName:'chromium',channel:'chrome'}},{name:'WebKit retina',use:{browserName:'webkit'}}],
 webServer:{command:'npm run dev -- --port 5193 --strictPort --configLoader runner',url:'http://127.0.0.1:5193',reuseExistingServer:false,env:{JOENOTES_ACCESS_KEY:'e2e-private-access-key-only',JOENOTES_ACCESS_SIGNING_SECRET:'e2e-cookie-signing-secret-for-tests-only-0000'}},reporter:'list'
});
