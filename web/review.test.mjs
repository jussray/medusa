import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import worker,{createWorker} from './worker.mjs';
const origin='https://medusa.example.invalid',token='a'.repeat(64),hash=createHash('sha256').update(token).digest('hex');
const db={prepare:()=>({bind:(v,now)=>({first:async()=>v===hash&&now<=Date.now()?{customer_id:'cust-1'}:null})})};
const base={ASSETS:{fetch:async()=>new Response('x')},MEDUSA_PUBLIC_ORIGIN:origin,MEDUSA_WORKSPACE_ENABLED:'true',WORKSPACE_DB:db};
const on={...base,MEDUSA_AI_ENABLED:'true',MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED:'true',OPENAI_API_KEY:'fake',OPENAI_MODEL:'m'};
const body=JSON.stringify({provider:'openai',evidence:'Public synthetic note about a trademark filing date.',consent:true});
const post=(env,{cookie=true,o=origin,b=body,ct='application/json',instance=worker}={})=>instance.fetch(new Request(origin+'/api/review',{method:'POST',headers:{origin:o,'content-type':ct,'cf-connecting-ip':'192.0.2.'+Math.floor(Math.random()*250),...(cookie?{cookie:'__Host-medusa_customer='+token}:{})},body:b}),env);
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

const output={summary:'Verify filing date.',evidenceGaps:['No primary reference provided.'],defensiveRecommendations:['Check the published filing record.']};
const fake=()=>new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(output)}]}]}),{headers:{'x-request-id':'r1'}});
const withProvider=async(fn)=>{const spy=globalThis.fetch;const calls=[];globalThis.fetch=async(u,o)=>{calls.push(String(u));return fake()};try{return await fn(calls)}finally{globalThis.fetch=spy}};
const attested=JSON.stringify({provider:'openai',evidence:'Trademark application filed on 2026-03-02 for a word mark.',attestPublic:true,consent:true});
test('attested public evidence cannot reach OpenAI without trusted server reservation, even with provider flags',async()=>{
 await withProvider(async(calls)=>{
   const r=await post(on,{b:attested});
   assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'REVIEW_NOT_CONFIGURED'});assert.equal(calls.length,0);
   const fakeBrowserGrant=JSON.stringify({...JSON.parse(attested),authorizeOpenAi:true,reservationId:'fake',approved:true});
   const denied=await post({...on,authorizeOpenAi:async scope=>({...scope,approved:true,reservationId:'fake-env'})},{b:fakeBrowserGrant});
   assert.equal(denied.status,503);assert.equal(calls.length,0);
 });
});
test('test-only trusted server factory reaches mock provider and returns advisory-only output',async()=>{
 let reserves=0;const calls=[];
 const instance=createWorker({
   authorizeOpenAi:async scope=>{reserves++;assert.equal(scope.workspaceId,'cust-1');assert.equal(scope.model,'m');assert.equal(scope.evidenceClass,'public');assert.equal(scope.evidence,undefined);assert.equal(scope.maxOutputTokens,1200);assert.equal(scope.evidenceSha256,createHash('sha256').update(JSON.parse(attested).evidence).digest('hex'));return {...scope,approved:true,reservationId:'test-only'}},
   reviewRequest:async(u,o)=>{calls.push(String(u));const req=JSON.parse(o.body);assert.equal(req.store,false);assert.equal(req.tools,undefined);assert.equal(req.text.format.strict,true);return fake()}
 });
 const r=await post(on,{b:attested,instance});assert.equal(r.status,200);const j=await r.json();assert.equal(j.authority,'NONE');assert.equal(j.status,'ADVISORY');assert.deepEqual(JSON.parse(j.text),output);assert.deepEqual(calls,['https://api.openai.com/v1/responses']);assert.equal(reserves,1);
 const s=await instance.fetch(new Request(origin+'/api/status'),on);assert.equal((await s.json()).aiRuntime,false);
});
test('Anthropic retains its separate existing direct advisory behavior',async()=>{
 const instance=createWorker({reviewRequest:async(u,o)=>{assert.equal(u,'https://api.anthropic.com/v1/messages');assert.equal(JSON.parse(o.body).tools,undefined);return new Response(JSON.stringify({stop_reason:'end_turn',content:[{type:'text',text:'Check the public filing record.'}]}))}});
 const r=await post({...on,MEDUSA_ANTHROPIC_PUBLIC_EVIDENCE_ALLOWED:'true',ANTHROPIC_API_KEY:'fake',ANTHROPIC_MODEL:'m'},{b:JSON.stringify({...JSON.parse(attested),provider:'anthropic'}),instance});
 assert.equal(r.status,200);assert.equal((await r.json()).authority,'NONE');
});
test('clean evidence without attestation stays local',async()=>{
 await withProvider(async(calls)=>{const r=await post(on,{b:JSON.stringify({provider:'openai',evidence:'Trademark application filed on 2026-03-02 for a word mark.',consent:true})});assert.equal(r.status,403);assert.equal(calls.length,0)});
});
test('attested evidence containing a secret or personal data never leaves',async()=>{
 await withProvider(async(calls)=>{for(const evidence of ['password = hunter22 for the filing portal','Reach me at owner@example.com about the filing','CONFIDENTIAL draft claims']){
  const r=await post(on,{b:JSON.stringify({provider:'openai',evidence,attestPublic:true,consent:true})});assert.equal(r.status,403,evidence)}assert.equal(calls.length,0)});
});
