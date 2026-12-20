import assert from 'node:assert/strict';
import fs from 'node:fs';
import {segment} from '../mosque.js';
import {matchWindow,createMatcher} from '../matcher.js';
const windows=[];
const feed=segment(()=>{},a=>windows.push(a));
function blocks(n,value){
  for(let i=0;i<n;i++)feed(new Float32Array(1600).fill(value));
}
blocks(100,0);
blocks(1,.8);
blocks(30,0);
assert.equal(windows.length,0);
blocks(28,.008);
assert.equal(windows.length,1);
assert.ok(windows[0].at(-1)>.08);
blocks(10,.008);
blocks(4,0);
assert.equal(windows.length,2);
blocks(100,0);
assert.equal(windows.length,2);
blocks(200,.95);
assert.ok(windows.every(x=>x.length<=85*1600 && x.every(v=>Math.abs(v)<.86)));
const find=createMatcher(JSON.parse(fs.readFileSync(new URL('../quran.json',import.meta.url))));
assert.equal(matchWindow(find,'قل هو الله احد الل',null).match?.id,6222);
assert.equal(matchWindow(find,'فباي الاء ربكما تكذبان الل',null).match,undefined);
console.log('Silence, pause, gain, bounded windows and incomplete words passed');
