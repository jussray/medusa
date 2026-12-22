import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveIdentity, review } from './runtime.mjs';
const advisory={summary:'review',evidenceGaps:['Missing evidence'],defensiveRecommendations:['Review the control']};
const mockApproval={authorizeOpenAi:async scope=>({...scope,approved:true,reservationId:'synthetic-one-shot'})};
const openAiFixture=()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(advisory)}]}]});
const identity={iss:'https://accounts.google.com',aud:'google-app',sub:'fixture-owner',email:'owner@example.invalid',email_verified:true};
const config={founderId:'owner',founderEmails:['owner@example.invalid'],founderLinks:[{iss:identity.iss,clientId:identity.aud,sub:identity.sub}],clients:{founder:{'https://accounts.google.com':'google-app','https://auth.openai.com':'openai-app'},customer:{'https://accounts.google.com':'google-customer','https://auth.openai.com':'openai-customer'}}};
test('only pre-enrolled verified identity in private lane is founder',()=>{
 assert.equal(resolveIdentity(identity,config,'founder').role,'founder');
 assert.equal(resolveIdentity({...identity,aud:'google-customer'},config,'customer').role,'customer');
});
test('email alone, wrong client and unverified email cannot grant founder',()=>{
 for(const c of [{...identity,sub:'different'},{...identity,aud:'wrong'},{...identity,email_verified:false}]) assert.equal(resolveIdentity(c,config,'founder'),null);
});
test('linked OpenAI subject maps to same founder',()=>{
 const claims={...identity,iss:'https://auth.openai.com',aud:['openai-app'],sub:'openai-owner'};
 const cfg={...config,founderLinks:[...config.founderLinks,{iss:claims.iss,clientId:'openai-app',sub:claims.sub}]};
 assert.equal(resolveIdentity(claims,cfg,'founder').id,'owner');
});
test('runtime disabled by default and no provider calls',async()=>{
 let called=0;const f=async()=>{called++;throw Error('unexpected');};
 await assert.rejects(review({session:{id:'customer',role:'customer'},provider:'openai',evidence:'fictional',consent:true}, {}, f)); assert.equal(called,0);
});
test('explicit consent and tenant scope required before sending',async()=>{
 const env={MEDUSA_AI_ENABLED:'true',OPENAI_API_KEY:'fake',OPENAI_MODEL:'test-model'};
 const session={id:'customer',role:'customer',workspaceId:'a'};
 for(const opts of [{consent:false,workspaceId:'a'},{consent:true,workspaceId:'b'}]) await assert.rejects(review({session,provider:'openai',evidence:'fictional',...opts},env,()=>{throw Error('network forbidden');}));
});
test('provider adapters use fixed endpoints, no tools and advisory output',async()=>{
 const env={MEDUSA_AI_ENABLED:'true',MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED:'true',MEDUSA_ANTHROPIC_PUBLIC_EVIDENCE_ALLOWED:'true',OPENAI_API_KEY:'fake',OPENAI_MODEL:'test-model',ANTHROPIC_API_KEY:'fake',ANTHROPIC_MODEL:'test-model'};
 for(const provider of ['openai','anthropic']){
  const f=async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(url,provider==='openai'?'https://api.openai.com/v1/responses':'https://api.anthropic.com/v1/messages');assert.equal(b.tools,undefined);if(provider==='openai'){assert.equal(b.store,false);assert.equal(b.text.format.strict,true);assert.equal(b.text.format.type,'json_schema');assert.equal(b.max_output_tokens,1200);assert.equal(opts.redirect,'error');assert.equal(opts.signal instanceof AbortSignal,true);}return new Response(JSON.stringify(provider==='openai'?openAiFixture():{content:[{type:'text',text:'review'}]}),{status:200,headers:{'content-type':'application/json'}});};
  const r=await review({session:{id:'customer',role:'customer',workspaceId:'a'},provider,workspaceId:'a',evidence:'fictional',evidenceClass:'synthetic',consent:true},env,f,mockApproval);assert.equal(r.authority,'NONE');assert.equal(r.status,'ADVISORY');assert.equal(r.text,provider==='openai'?JSON.stringify(advisory):'review');
 }
});
test('provider failure is not a successful review',async()=>{
 await assert.rejects(review({session:{id:'customer',role:'customer',workspaceId:'a'},provider:'openai',workspaceId:'a',evidence:'fictional',evidenceClass:'synthetic',consent:true},{MEDUSA_AI_ENABLED:'true',MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED:'true',OPENAI_API_KEY:'fake',OPENAI_MODEL:'test-model'},async()=>new Response('',{status:429}),mockApproval),/PROVIDER_HTTP_429/);
});

test('IP egress rejects missing or nonpublic classification and unapproved providers before any request',async()=>{
 const session={id:'owner',role:'founder',workspaceId:'private'};
 const base={session,provider:'openai',workspaceId:'private',evidence:'fictional sample',consent:true};
 const env={MEDUSA_AI_ENABLED:'true',MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED:'true',OPENAI_API_KEY:'fake',OPENAI_MODEL:'test-model'};
 let calls=0;const transport=async()=>{calls++;return new Response(JSON.stringify(openAiFixture()))};
 for(const evidenceClass of [undefined,'internal','confidential','restricted','PUBLIC']) await assert.rejects(review({...base,evidenceClass},env,transport),/IP_EGRESS_DENIED/);
 await assert.rejects(review({...base,evidenceClass:'public'},{...env,MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED:'false'},transport),/IP_EGRESS_DENIED/);
 await assert.rejects(review({...base,evidenceClass:'public',provider:'anthropic'},{...env,ANTHROPIC_API_KEY:'fake',ANTHROPIC_MODEL:'test-model'},transport),/IP_EGRESS_DENIED/);
 assert.equal(calls,0);
 const allowed=await review({...base,evidenceClass:'public'},env,transport,mockApproval);assert.equal(allowed.authority,'NONE');assert.equal(calls,1);
});

const authorizedInput={session:{id:'owner',role:'founder',workspaceId:'fixture'},workspaceId:'fixture',provider:'openai',evidence:'Synthetic control evidence.',evidenceClass:'synthetic',consent:true};
const openAiEnv={MEDUSA_AI_ENABLED:'true',MEDUSA_OPENAI_PUBLIC_EVIDENCE_ALLOWED:'true',OPENAI_API_KEY:'fake',OPENAI_MODEL:'test-model'};
const fixtureResponse=(data=openAiFixture())=>new Response(JSON.stringify(data));
test('OpenAI needs a server-owned exact reservation before any provider request',async()=>{
 let calls=0;const transport=async()=>{calls++;return fixtureResponse()};
 const rejected=[undefined,{authorizeOpenAi:()=>null},{authorizeOpenAi:()=>{throw Error('budget exhausted')}},{authorizeOpenAi:scope=>({...scope,approved:true,reservationId:'x',workspaceId:'other'})},{authorizeOpenAi:scope=>({...scope,approved:true,reservationId:'x',evidenceSha256:'wrong'})},{authorizeOpenAi:scope=>({...scope,approved:true,reservationId:'x',maxOutputTokens:99999})}];
 for(const d of rejected)await assert.rejects(review(authorizedInput,openAiEnv,transport,d),/OPENAI_AUTHORIZATION_REQUIRED/);
 assert.equal(calls,0);
 const receipt=await review(authorizedInput,openAiEnv,transport,{authorizeOpenAi:scope=>{
  assert.equal(scope.workspaceId,'fixture');
  assert.match(scope.evidenceSha256,/^[0-9a-f]{64}$/);
  assert.equal(scope.maxOutputTokens,1200);
  assert.equal(scope.model,'test-model');
  assert.equal(scope.evidence,undefined);
  return {...scope,reservationId:'fixture-reservation',approved:true};
 }});
 assert.equal(receipt.authority,'NONE');assert.equal(calls,1);
});
test('obvious credentials, emails, logs, oversized evidence and invalid model fail before reservation or transport',async()=>{
 let calls=0, reservations=0;const transport=()=>{calls++;throw Error('not permitted')};
 const d={authorizeOpenAi:scope=>{reservations++;return {...scope,approved:true,reservationId:'fixture'}}};
 for(const evidence of ['api_key: fake-value','someone@example.invalid','ERROR synthetic raw log','x'.repeat(16001)])await assert.rejects(review({...authorizedInput,evidence},openAiEnv,transport,d));
 await assert.rejects(review(authorizedInput,{...openAiEnv,OPENAI_MODEL:''},transport,d),/PROVIDER_NOT_CONFIGURED/);
 assert.equal(calls,0);assert.equal(reservations,0);
});
test('OpenAI rejects refusal, incomplete output, tool calls, invalid schema and oversized provider response',async()=>{
 const invalid=[
 {status:'incomplete',output:[]},
 {status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'Unable'}]}]},
 {status:'completed',output:[{type:'function_call',name:'not_allowed'}]},
 {status:'completed',output:[{type:'message',content:[{type:'output_text',text:'not JSON'}]}]},
 {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...advisory,executionAuthorized:true})}]}]},
 {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...advisory,summary:'x'.repeat(2001)})}]}]},
 ];
 for(const data of invalid)await assert.rejects(review(authorizedInput,openAiEnv,()=>fixtureResponse(data),mockApproval));
 await assert.rejects(review(authorizedInput,openAiEnv,()=>new Response('x'.repeat(128001)),mockApproval),/PROVIDER_RESPONSE_TOO_LARGE/);
 await assert.rejects(review(authorizedInput,openAiEnv,()=>{throw Error('raw error')},mockApproval),/PROVIDER_REQUEST_FAILED/);
});
