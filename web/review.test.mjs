import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import worker from './worker.mjs';
const origin='https://medusa.example.invalid',token='a'.repeat(64),hash=createHash('sha256').update(token).digest('hex');
const db={prepare:()=>({bind:(v,now)=>({first:async()=>v===hash&&now<=Date.now()?{customer_id:'cust-1'}:null})})};
const base={ASSETS:{fetch:async()=>new Response('x')},MEDUSA_PUBLIC_ORIGIN:origin,MEDUSA_WORKSPACE_ENABLED:'true',WORKSPACE_DB:db};
const on={...base,MEDUSA_AI_ENABLED:'true',MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED:'true',OPENAI_API_KEY:'fake',OPENAI_MODEL:'m'};
const body=JSON.stringify({provider:'openai',evidence:'Public synthetic note about a trademark filing date.',consent:true});
const post=(env,{cookie=true,o=origin,b=body,ct='application/json'}={})=>worker.fetch(new Request(origin+'/api/review',{method:'POST',headers:{origin:o,'content-type':ct,'cf-connecting-ip':'192.0.2.'+Math.floor(Math.random()*250),...(cookie?{cookie:'__Host-medusa_customer='+token}:{})},body:b}),env);
test('review is off by default',async()=>{assert.equal((await post(base)).status,503)});
test('review needs a customer session, same origin and JSON',async()=>{
 assert.equal((await post(on,{cookie:false})).status,401);
 assert.equal((await post(on,{o:'https://evil.example'})).status,403);
 assert.equal((await post(on,{ct:'text/plain'})).status,415);
 assert.equal((await post(on,{b:'{'})).status,400);
});
test('a browser-supplied evidenceClass field is ignored and unattested evidence is denied before any provider call',async()=>{
 const spy=globalThis.fetch;let called=false;globalThis.fetch=async()=>{called=true;return new Response('{}')};
 try{const r=await post(on,{b:JSON.stringify({provider:'openai',evidence:'x public',evidenceClass:'public',consent:true})});assert.equal(r.status,403);assert.equal((await r.json()).error,'IP_EGRESS_DENIED');assert.equal(called,false)}finally{globalThis.fetch=spy}
});
test('missing consent is refused and errors are generic',async()=>{const r=await post(on,{b:JSON.stringify({provider:'openai',evidence:'note',consent:false})});assert.equal(r.status,400);assert.deepEqual(await r.json(),{error:'REVIEW_NOT_COMPLETED'})});
test('status never claims AI is active',async()=>{const r=await worker.fetch(new Request(origin+'/api/status'),on);assert.equal((await r.json()).aiRuntime,false)});

const fake=(text)=>async()=>new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]}),{headers:{'x-request-id':'r1'}});
const withProvider=async(fn)=>{const spy=globalThis.fetch;const calls=[];globalThis.fetch=async(u,o)=>{calls.push(String(u));return fake('Advisory: verify filing date.')()};try{return await fn(calls)}finally{globalThis.fetch=spy}};
test('clean evidence with attestation reaches the provider and returns advisory-only output',async()=>{
 await withProvider(async(calls)=>{const r=await post(on,{b:JSON.stringify({provider:'openai',evidence:'Trademark application filed on 2026-03-02 for a word mark.',attestPublic:true,consent:true})});
  assert.equal(r.status,200);const j=await r.json();assert.equal(j.authority,'NONE');assert.equal(j.status,'ADVISORY');assert.deepEqual(calls,['https://api.openai.com/v1/responses'])});
});
test('clean evidence without attestation stays local',async()=>{
 await withProvider(async(calls)=>{const r=await post(on,{b:JSON.stringify({provider:'openai',evidence:'Trademark application filed on 2026-03-02 for a word mark.',consent:true})});assert.equal(r.status,403);assert.equal(calls.length,0)});
});
test('attested evidence containing a secret or personal data never leaves',async()=>{
 await withProvider(async(calls)=>{for(const evidence of ['password = hunter22 for the filing portal','Reach me at owner@example.com about the filing','CONFIDENTIAL draft claims']){
  const r=await post(on,{b:JSON.stringify({provider:'openai',evidence,attestPublic:true,consent:true})});assert.equal(r.status,403,evidence)}assert.equal(calls.length,0)});
});
