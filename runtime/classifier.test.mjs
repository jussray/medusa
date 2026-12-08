import test from 'node:test';import assert from 'node:assert/strict';import {scan,classify} from './classifier.mjs';
const hits=(t)=>scan(t).findings;
test('detects keys, tokens and credential assignments without echoing them',()=>{
 const text='x '+'sk-'+'a'.repeat(24)+' y';assert.deepEqual(hits(text),['api_key']);assert.ok(!JSON.stringify(scan(text)).includes('aaaa'));
 assert.ok(hits(['-----BEGIN','RSA PRIVATE KEY-----\nabc'].join(' ')).includes('private_key'));
 assert.ok(hits('password = hunter22').includes('credential_assignment'));
 assert.ok(hits(['Authorization:','Bear'+'er','q'.repeat(20)].join(' ')).includes('bearer'));
 assert.ok(hits(['eyJ'+'h'.repeat(10),'eyJ'+'s'.repeat(10),'x'.repeat(12)].join('.')).includes('jwt'));
});
test('detects personal data and internal markers',()=>{
 assert.ok(hits('contact me at a.b@example.com').includes('email'));
 assert.ok(hits('call 415-555-0134').includes('phone'));
 assert.ok(hits('ssn 123-45-6789').includes('ssn'));
 assert.ok(hits('This memo is CONFIDENTIAL').includes('confidentiality_label'));
 assert.ok(hits('host db.corp and 10.1.2.3').includes('private_network'));
});
test('card numbers need a valid Luhn checksum, so order numbers are not false positives',()=>{
 assert.ok(hits('4242 4242 4242 4242').includes('card_number'));
 assert.ok(!hits('order 1234 5678 9012 3456').includes('card_number'));
});
test('browser attestation alone never makes sensitive evidence public',()=>{
 const r=classify({evidence:'password: swordfish99',attestedPublic:true});assert.equal(r.evidenceClass,'restricted');
 assert.equal(classify({evidence:'Contact legal@example.com',attestedPublic:true}).evidenceClass,'restricted');
});
test('clean evidence is public only with explicit boolean attestation',()=>{
 const note='Trademark application filed on 2026-03-02 for a word mark.';
 assert.equal(classify({evidence:note,attestedPublic:true}).evidenceClass,'public');
 for(const v of [false,undefined,'true',1,null]) assert.equal(classify({evidence:note,attestedPublic:v}).evidenceClass,'unclassified');
});
test('non-string evidence fails closed',()=>{assert.equal(classify({evidence:{},attestedPublic:true}).evidenceClass,'restricted');assert.equal(scan(null).clean,false)});
