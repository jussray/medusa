import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {installAsset,installPage,manifest} from './install.mjs';
const origin='https://medusa.example.invalid';
const env={MEDUSA_PUBLIC_ORIGIN:origin};
const call=(path,method='GET')=>worker.fetch(new Request(origin+path,{method}),env);
test('installation entry is public, online-only and starts at brand',async()=>{
 const response=await call('/manifest.webmanifest');
 assert.equal(response.status,200);
 assert.match(response.headers.get('content-type'),/application\/manifest\+json/);
 assert.equal(response.headers.get('cache-control'),'no-store');
 assert.match(response.headers.get('content-security-policy'),/manifest-src 'self'/);
 const m=await response.json();
 assert.equal(m.start_url,'/brand');
 assert.equal(m.display,'standalone');
 assert.equal(m.scope,'/');
 assert.deepEqual(m.icons.map(i=>i.sizes),['192x192','512x512']);
 for(const i of m.icons){const r=await call(i.src);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/image\/svg\+xml/);assert.match(await r.text(),new RegExp('width="'+i.sizes.split('x')[0]+'"'))}
});
test('manifest link does not alter body content',()=>assert.equal(installPage('<head></head><body>canon</body>'),'<head><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#100c19"></head><body>canon</body>'));
test('installation grants no customer access',async()=>{
 assert.equal((await call('/app')).status,302);
 assert.equal((await call('/app.js')).status,401);
 assert.equal((await call('/api/integrity','POST')).status,401);
 assert.equal((await call('/manifest.webmanifest','POST')).status,405);
 assert.equal((await call('/manifest.webmanifest','HEAD')).body,null);
 assert.equal(installAsset('/app'),null);
 assert.equal(installAsset('/service-worker.js'),null);
 assert.equal(manifest.icons.length,2);
});
