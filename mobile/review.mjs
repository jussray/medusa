// Manual review checklist, not automated adversarial reasoning or authorization.
export const classes=Object.freeze(['Premise','Assumptions','Failure modes','Misuse','Authority','Evidence','Reversibility','Durability','Second-order effects','Cheaper path']);
const filled=v=>typeof v==='string'&&v.trim().length>0&&v.length<=4000;
export function reviewStatus(input){
 const missing=[];
 for(const key of ['target','decider','scope'])if(!filled(input?.[key]))missing.push(key);
 const stakes=input?.stakes;
 if(!['routine','consequential','irreversible'].includes(stakes))missing.push('stakes');
 if(!classes.every(c=>filled(input?.findings?.[c])))missing.push('ten-class review');
 if(stakes!=='routine'){
  for(const key of ['adversaryReview','stone','reversal','rebuttal','finalCut'])if(!filled(input?.[key]))missing.push(key);
 }
 if(stakes==='irreversible'&&!filled(input?.custody))missing.push('custody');
 return {status:missing.length?'INCOMPLETE':'READY_FOR_MANUAL_REVIEW',missing,authority:'none',evidenceStatus:'not_independently_verified'};
}
