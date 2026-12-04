const {chromium}=require('playwright');const assert=require('assert');
(async()=>{const b=await chromium.launch();const pg=await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
const errs=[];pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file://'+process.env.F);await pg.waitForTimeout(1000);
await pg.evaluate(()=>{document.querySelectorAll('#galock').forEach(x=>x.remove());P=sampleProject();P.sample=false;
 [1,2].forEach(i=>P.scenes[i].song={unit:'',d:'Title song'});P.scenes[4].song={unit:'',d:'Duet'};assignUnits();wrFromProject();saveLocal();go('slo')});
await pg.waitForTimeout(600);
const units=()=>pg.evaluate(()=>P.scenes.map(s=>s.song?s.song.unit:null));
assert.deepStrictEqual((await units()).slice(0,5),[null,'SONG-1','SONG-1',null,'SONG-2'],'start');
assert.strictEqual(await pg.locator('.sg-off').count(),2,'a button on each band');
await pg.locator('.sg-off').first().click();await pg.waitForTimeout(400);
assert.deepStrictEqual((await units()).slice(0,5),[null,null,null,null,'SONG-1'],'first song removed, next renumbered');
assert.strictEqual(await pg.locator('.sg-off').count(),1,'one band left');
// the other documents read the same data
await pg.evaluate(()=>go('breakdown'));await pg.waitForTimeout(400);
assert.strictEqual(await pg.evaluate(()=>P.scenes.filter(s=>s.song).length),1,'one song scene left');
// undo restores it
await pg.evaluate(()=>go('slo'));await pg.waitForTimeout(300);await pg.evaluate(()=>document.getElementById('bUndo').click());await pg.waitForTimeout(400);
assert.deepStrictEqual((await units()).slice(0,5),[null,'SONG-1','SONG-1',null,'SONG-2'],'undo');
// clearing the description removes the song too
await pg.evaluate(()=>{setSceneField(P.scenes[4],'sd','');});
assert.strictEqual(await pg.evaluate(()=>P.scenes[4].song),null,'cleared description removes the song');
assert.deepStrictEqual((await units()).slice(0,5),[null,'SONG-1','SONG-1',null,null],'rest kept');
assert.deepStrictEqual(errs,[],'no page errors');
console.log('ok song not-a-song');await b.close()})().catch(e=>{console.error(e.message);process.exit(1)});
