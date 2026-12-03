import test from 'node:test';
import assert from 'node:assert/strict';
import {classes,reviewStatus} from '../review.mjs';
const routine={target:'Example plan v1',scope:'Synthetic fixture',decider:'Owner',stakes:'routine',findings:Object.fromEntries(classes.map(c=>[c,'Unverified example']))};
test('empty input cannot produce a complete review',()=>assert.equal(reviewStatus({}).status,'INCOMPLETE'));
test('routine review requires all ten classes and never grants authority',()=>{assert.equal(classes.length,10);const result=reviewStatus(routine);assert.equal(result.status,'READY_FOR_MANUAL_REVIEW');assert.equal(result.authority,'none');assert.equal(result.evidenceStatus,'not_independently_verified');assert.equal(reviewStatus({...routine,findings:{}}).status,'INCOMPLETE');});
test('consequential review requires remaining passes and reversal evidence',()=>{const c={...routine,stakes:'consequential'};assert.ok(reviewStatus(c).missing.includes('reversal'));assert.equal(reviewStatus({...c,adversaryReview:'manual',stone:'unknown',reversal:'named evidence',rebuttal:'manual',finalCut:'manual'}).status,'READY_FOR_MANUAL_REVIEW');});
test('irreversible review additionally requires custody',()=>{const c={...routine,stakes:'irreversible',adversaryReview:'manual',stone:'unknown',reversal:'named evidence',rebuttal:'manual',finalCut:'manual'};assert.ok(reviewStatus(c).missing.includes('custody'));assert.equal(reviewStatus({...c,custody:'owner only'}).authority,'none');});
test('oversized or whitespace fields fail closed',()=>{assert.equal(reviewStatus({...routine,target:' '.repeat(10)}).status,'INCOMPLETE');assert.equal(reviewStatus({...routine,target:'x'.repeat(4001)}).status,'INCOMPLETE');});
