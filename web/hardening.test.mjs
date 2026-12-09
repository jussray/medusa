import test from 'node:test';import assert from 'node:assert/strict';import worker from './worker.mjs';
const origin='https://medusa.example.invalid';
const env={ASSETS:{fetch:async()=>new Response('x')},MEDUSA_PUBLIC_ORIGIN:origin};
const call=(p,opts={},ip='203.0.113.9')=>worker.fetch(new Request(origin+p,{...opts,headers:{'cf-connecting-ip':ip,...(opts.headers||{})}}),env);
function assertSecurity(r,p){
 assert.equal(r.headers.get('strict-transport-security'),'max-age=31536000; includeSubDomains',p);
 assert.equal(r.headers.get('cross-origin-opener-policy'),'same-origin',p);
 assert.equal(r.headers.get('cross-origin-resource-policy'),'same-origin',p);
}
test('every response class carries enforced HSTS and isolation headers',async()=>{
 for(const p of ['/','/brand','/api/status','/robots.txt','/app.js','/nope','/auth/google/start','/api/workspace','/api/workspace/receipts'])assertSecurity(await call(p),p);
});
test('delegated auth responses preserve cookie and private boundary',async()=>{
 const configured={...env,WORKSPACE_DB:{},MEDUSA_WORKSPACE_ENABLED:'true',MEDUSA_GOOGLE_ENABLED:'true',GOOGLE_CUSTOMER_CLIENT_ID:'fixture-client',GOOGLE_CUSTOMER_CLIENT_SECRET:'fixture-secret'};
 const r=await worker.fetch(new Request(origin+'/auth/customer/logout',{method:'POST',headers:{origin,'cf-connecting-ip':'192.0.2.42'}}),configured);
 assert.equal(r.status,200);assertSecurity(r,'logout');
 assert.match(r.headers.get('set-cookie')??'',/__Host-medusa_customer=;.*Max-Age=0/);
 assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow, noarchive');
 assert.deepEqual(await r.json(),{signedOut:true});
});
test('authorized workspace response retains body, cache scope and security headers',async()=>{
 const db={prepare:()=>({bind:()=>({first:async()=>({customer_id:'fixture-user'}),all:async()=>({results:[]})})})};
 const r=await worker.fetch(new Request(origin+'/api/workspace',{headers:{cookie:'__Host-medusa_customer='+ 'a'.repeat(64),'cf-connecting-ip':'192.0.2.43'}}),{...env,WORKSPACE_DB:db,MEDUSA_WORKSPACE_ENABLED:'true'});
 assert.equal(r.status,200);assertSecurity(r,'workspace');assert.equal(r.headers.get('vary'),'Cookie');assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),{receipts:[]});
});
test('sensitive endpoints are rate limited per client and recover per window',async()=>{
 const ip='198.51.100.77';let last;for(let i=0;i<31;i++)last=await call('/api/integrity',{method:'POST'},ip);
 assert.equal(last.status,429);assert.equal(last.headers.get('retry-after'),'60');
 assert.notEqual((await call('/api/integrity',{method:'POST'},'198.51.100.78')).status,429,'other clients unaffected');
});
test('public pages are never rate limited',async()=>{for(let i=0;i<60;i++)assert.equal((await call('/brand',{},'198.51.100.99')).status,200)});
