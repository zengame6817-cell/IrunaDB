const test=require('node:test'),assert=require('node:assert/strict');
const {isStale}=require('../js/calendar-model.js');
test('daily update gets six hours of grace after the scheduled interval',()=>{
 const stamp='2026-12-18T07:00:00Z',start=Date.parse(stamp);
 for(const hours of [6,12,24,30])assert.equal(isStale(stamp,start+hours*3600000),false);
 assert(isStale(stamp,start+30*3600000+1));
});
