// SERVER ONLY. Conservative evidence classifier. It can only demote evidence, never prove it is public.
// A 'public' result needs BOTH a customer attestation AND a clean scan. Anything else stays local.
const markers = [
  ['private_key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['api_key', /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b|\bgh[pousr]_[A-Za-z0-9]{20,}\b|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{30,}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['jwt', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/],
  ['bearer', /\bbearer\s+[A-Za-z0-9._~+/=-]{16,}/i],
  ['credential_assignment', /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|client[_-]?secret)\b\s*[:=]\s*\S{4,}/i],
  ['email', /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i],
  ['phone', /(?<!\d)(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/],
  ['ssn', /\b\d{3}-\d{2}-\d{4}\b/],
  ['card_number', /\b(?:\d[ -]?){13,19}\b/],
  ['confidentiality_label', /\b(?:confidential|internal use only|restricted|proprietary|trade secret|do not distribute|under nda|privileged)\b/i],
  ['private_network', /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b|\b[a-z0-9-]+\.(?:internal|corp|local|lan)\b/i],
];
function luhn(digits){let sum=0,flip=false;for(let i=digits.length-1;i>=0;i--){let d=digits.charCodeAt(i)-48;if(flip){d*=2;if(d>9)d-=9}sum+=d;flip=!flip}return sum%10===0}
export function scan(text){
  if(typeof text!=='string') return {clean:false,findings:['invalid_input']};
  const findings=[];
  for(const [name,re] of markers){
    const match=text.match(re);
    if(!match) continue;
    if(name==='card_number'){const digits=match[0].replace(/\D/g,'');if(digits.length<13||digits.length>19||!luhn(digits)) continue}
    findings.push(name);
  }
  return {clean:findings.length===0,findings};
}
// attestation must be the literal boolean true from an authenticated customer; it narrows nothing on its own.
export function classify({evidence,attestedPublic}){
  const result=scan(evidence);
  if(!result.clean) return {evidenceClass:'restricted',findings:result.findings};
  if(attestedPublic!==true) return {evidenceClass:'unclassified',findings:[]};
  return {evidenceClass:'public',findings:[]};
}
