'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {resolveAppPath,appResponseHeaders}=require('./app-protocol.cjs');
test('app protocol only serves files within public app root',()=>{
 assert.equal(resolveAppPath('joenotes://app/assets/app.js','/app/dist'),'/app/dist/assets/app.js');
 for(const url of ['joenotes://other/index.html','https://app/index.html','joenotes://app/%2e%2e%2fsecret','joenotes://app/%00','joenotes://app//etc/passwd'])assert.equal(resolveAppPath(url,'/app/dist'),null);
});
test('app resources enforce isolation and scope dynamic evaluation to Calc',()=>{
 const root=appResponseHeaders('/app/dist/index.html');assert.equal(root['Cross-Origin-Opener-Policy'],'same-origin');assert.equal(root['Cross-Origin-Embedder-Policy'],'require-corp');
 assert.equal(root['Content-Type'],'text/html; charset=utf-8');
 assert.equal(appResponseHeaders('/app/dist/joecells/vendor/soffice.wasm')['Content-Type'],'application/wasm');
 assert.ok(!root['Content-Security-Policy']);
 assert.match(appResponseHeaders('/app/dist/joecells/index.html')['Content-Security-Policy'],/wasm-unsafe-eval/);
});
