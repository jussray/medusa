import {validReleaseSha} from './release-sha.mjs';
import {auth,googleConfigured} from './auth.mjs';
import {workspace,session} from './workspace.mjs';
import {pages,searchable,renderPublic,discovery} from './discovery.mjs';
import {review} from '../runtime/runtime.mjs';
import {classify} from '../runtime/classifier.mjs';
const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','permissions-policy':'camera=(), microphone=(), geolocation=()','strict-transport-security':'max-age=31536000; includeSubDomains','cross-origin-opener-policy':'same-origin','cross-origin-resource-policy':'same-origin'};
const privateHeaders={...headers,'x-robots-tag':'noindex, nofollow, noarchive','vary':'Cookie'};
const json=(value,status=200)=>Response.json(value,{status,headers:privateHeaders});
function hardenedResponse(r,extra={}){const h=new Headers(r.headers);for(const name of ['strict-transport-security','cross-origin-opener-policy','cross-origin-resource-policy'])h.set(name,headers[name]);for(const [name,value] of Object.entries(extra))h.set(name,value);return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h})}
const maxBody=49152;
async function readBody(request){
 const declared=request.headers.get('content-length');if(declared!==null&&Number(declared)>maxBody)throw 413;
 if(!request.body)throw 400;
 const reader=request.body.getReader();let bytes=0;const decoder=new TextDecoder('utf-8',{fatal:true});let text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>maxBody){await reader.cancel();throw 413}text+=decoder.decode(value,{stream:true})}text+=decoder.decode();return JSON.parse(text)}catch(e){throw e===413?413:400}finally{reader.releaseLock()}
}
async function integrity(request,save=false){
 if(request.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'ORIGIN_REQUIRED'},403);
 if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'JSON_REQUIRED'},415);
 let data;try{data=await readBody(request)}catch(e){return json({error:e===413?'BODY_TOO_LARGE':'INVALID_JSON'},e===413?413:400)}
 const {source,expected,quote,consent}=data??{};const encoder=new TextEncoder();
 if((save&&data?.saveConsent!==true)||consent!==true||typeof source!=='string'||!source.trim()||encoder.encode(source).length>16384||typeof expected!=='string'||!/^[a-fA-F0-9]{64}$/.test(expected)||typeof quote!=='string'||quote.trim().length<12||encoder.encode(quote).length>1024)return json({error:'INVALID_INPUT'},400);
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(source))),b=>b.toString(16).padStart(2,'0')).join('');
 const hashMatch=sha256===expected.toLowerCase(),quoteMatch=source.includes(quote);
 return json({schema:'medusa.integrity.v1',status:hashMatch&&quoteMatch?'MATCH':'MISMATCH',sha256,hashMatch,quoteMatch,authority:'NONE',independentTruthVerified:false,checkedAt:new Date().toISOString()});
}
const limits=new Map(),windowMs=60000,maxHits=30;
function limited(request,path){
 if(!(path==='/api/integrity'||path==='/api/review'||path.startsWith('/api/workspace')||path.startsWith('/auth/')))return false;
 const ip=request.headers.get('cf-connecting-ip')||'unknown',key=ip+'|'+(path.startsWith('/auth/')?'auth':'api'),now=Date.now();
 if(limits.size>5000)for(const [k,v] of limits)if(v.reset<=now)limits.delete(k);
 const e=limits.get(key);if(!e||e.reset<=now){limits.set(key,{count:1,reset:now+windowMs});return false}
 e.count++;return e.count>maxHits;
}
async function advisoryReview(request,env,{authorizeOpenAi,reviewRequest}){
 if(request.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'ORIGIN_REQUIRED'},403);
 if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return json({error:'JSON_REQUIRED'},415);
 if(env?.MEDUSA_AI_ENABLED!=='true')return json({error:'REVIEW_NOT_ENABLED'},503);
 let account;try{account=env?.MEDUSA_WORKSPACE_ENABLED==='true'&&env.WORKSPACE_DB?await session(request,env.WORKSPACE_DB):null}catch{account=null}
 if(!account?.customer_id)return json({error:'CUSTOMER_SESSION_REQUIRED'},401);
 let data;try{data=await readBody(request)}catch(e){return json({error:e===413?'BODY_TOO_LARGE':'INVALID_JSON'},e===413?413:400)}
 try{
  // The server classifies. The browser may only attest (boolean) that evidence is public. Any sensitive marker demotes it to restricted.
  const {evidenceClass}=classify({evidence:data?.evidence,attestedPublic:data?.attestPublic===true});
  const result=await review({session:{id:account.customer_id,role:'customer',workspaceId:account.customer_id},provider:data?.provider,workspaceId:account.customer_id,evidence:data?.evidence,evidenceClass,consent:data?.consent===true},env,reviewRequest,{authorizeOpenAi});
  return json({status:result.status,authority:'NONE',text:result.text});
 }catch(e){const code=String(e?.message);if(code==='OPENAI_AUTHORIZATION_REQUIRED')return json({error:'REVIEW_NOT_CONFIGURED'},503);return json({error:code==='IP_EGRESS_DENIED'?'IP_EGRESS_DENIED':'REVIEW_NOT_COMPLETED'},code==='IP_EGRESS_DENIED'?403:400)}
}
const publicOrigin='https://medusa-public-review.mcgill-raylene.workers.dev';
const csp="default-src 'none'; script-src 'self' 'sha256-q3hfs2fI689rFKVRlx3rn74b6EqF9FlntT4F7Qr6VxI=' 'sha256-R9SrlQ+yvp8J6Kv3L+YUDy5N0An6J/S/akMbbOBq14s='; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
async function authorized(request,env){try{return env?.MEDUSA_WORKSPACE_ENABLED==='true'&&env.WORKSPACE_DB&&Boolean((await session(request,env.WORKSPACE_DB))?.customer_id)}catch{return false}}
function redirect(location,status=302){return new Response(null,{status,headers:{...privateHeaders,location}})}
function pageResponse(body,request,privatePage=false,type='text/html; charset=utf-8'){
 return new Response(request.method==='HEAD'?null:body,{headers:{...(privatePage?privateHeaders:headers),'content-type':type,'content-security-policy':csp}});
}
async function assetText(env,request,path){if(!env?.ASSETS)throw Error('ASSETS_NOT_CONFIGURED');const url=new URL(request.url);url.pathname=path;url.search='';const response=await env.ASSETS.fetch(new Request(url));if(!response.ok)throw Error('ASSET_NOT_AVAILABLE');return response.text()}
// Only trusted server construction may supply these dependencies. Never derive them from request or env.
export function createWorker({authorizeOpenAi,reviewRequest}={}){return {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname,origin=env?.MEDUSA_PUBLIC_ORIGIN||publicOrigin;
 if(limited(request,path))return new Response(JSON.stringify({error:'RATE_LIMITED'}),{status:429,headers:{...privateHeaders,'content-type':'application/json','retry-after':'60'}});
 if(['/auth/google/start','/auth/google/callback','/auth/customer/logout'].includes(path)){const r=await auth(request,env);return hardenedResponse(r,{'x-robots-tag':privateHeaders['x-robots-tag']})}
 if(path==='/api/review')return advisoryReview(request,env,{authorizeOpenAi,reviewRequest});
 if(path==='/api/integrity'){if(!await authorized(request,env))return json({error:'CUSTOMER_SESSION_REQUIRED'},401);return integrity(request)}
 if(path==='/api/workspace'||path==='/api/workspace/receipts'){const r=await workspace(request,env,integrity);return hardenedResponse(r,{'x-robots-tag':privateHeaders['x-robots-tag'],vary:'Cookie'})}
 if(path==='/api/status'&&request.method==='GET'){const active=await authorized(request,env);return json({integrity:!!active,customerAuth:!!active,googleConfigured:googleConfigured(url,env),aiRuntime:false,operationalActions:false,releaseSha:validReleaseSha(env.MEDUSA_RELEASE_SHA)?env.MEDUSA_RELEASE_SHA:null})}
 if(!['GET','HEAD'].includes(request.method))return json({error:'METHOD_NOT_ALLOWED'},405);
 if(path==='/')return new Response(null,{status:301,headers:{...headers,location:'/brand'}});
 const manifest=discovery(path,origin);if(manifest)return pageResponse(manifest[1],request,false,manifest[0]);
 try{
  if(path==='/app'||path==='/app.js'){
   if(!await authorized(request,env))return path==='/app'?redirect('/auth/sign-in'):json({error:'CUSTOMER_SESSION_REQUIRED'},401);
   return pageResponse(await assetText(env,request,path==='/app'?'/index.html':'/app.js'),request,true,path==='/app'?'text/html; charset=utf-8':'text/javascript; charset=utf-8');
  }
  if(path==='/public-ui.js')return pageResponse(await assetText(env,request,path),request,false,'text/javascript; charset=utf-8');
  if(Object.hasOwn(pages,path))return pageResponse(renderPublic(await assetText(env,request,'/marketing.html'),path,origin,googleConfigured(url,env)),request,!searchable.includes(path));
  return json({error:'NOT_FOUND'},404);
 }catch{return json({error:'ASSET_UNAVAILABLE'},503)}
}};}
// No production OpenAI reservation adapter exists in this source. Default fails closed.
export default createWorker();
