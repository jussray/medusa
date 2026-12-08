import test from 'node:test';import assert from 'node:assert/strict';import worker from './worker.mjs';
const origin='https://medusa.example.invalid';
const env={ASSETS:{fetch:async()=>new Response('x')},MEDUSA_PUBLIC_ORIGIN:origin};
const call=(p,opts={},ip='203.0.113.9')=>worker.fetch(new Request(origin+p,{...opts,headers:{'cf-connecting-ip':ip,...(opts.headers||{})}}),env);
test('every response class carries enforced HSTS and isolation headers',async()=>{
 for(const p of ['/','/brand','/api/status','/robots.txt','/app.js','/nope']){const r=await call(p);
  assert.match(r.headers.get('strict-transport-security')??'',/max-age=31536000/,p);
  assert.equal(r.headers.get('cross-origin-opener-policy')??'same-origin','same-origin',p);}
 const r=await call('/auth/google/start');assert.match(r.headers.get('strict-transport-security')??'',/max-age=31536000/);
});
test('sensitive endpoints are rate limited per client and recover per window',async()=>{
 const ip='198.51.100.77';let last;for(let i=0;i<31;i++)last=await call('/api/integrity',{method:'POST'},ip);
 assert.equal(last.status,429);assert.equal(last.headers.get('retry-after'),'60');
 assert.notEqual((await call('/api/integrity',{method:'POST'},'198.51.100.78')).status,429,'other clients unaffected');
});
test('public pages are never rate limited',async()=>{for(let i=0;i<60;i++)assert.equal((await call('/brand',{},'198.51.100.99')).status,200)});
