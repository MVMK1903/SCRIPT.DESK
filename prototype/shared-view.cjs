'use strict';
// Local prototype only. Explicit tool-scoped projections, never the complete project.
const TOOLS=Object.freeze(['write','story','characters','breakdown','locations','singleLine','plan','shootDay','budget','translation']);
const listKeys=['juniors','extras','props','art','makeup','vehicles','animals','vfx','sfx','spl_sets','spl_props','equipment','technicians','story'];
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const arr=x=>Array.isArray(x)?x:[];
const scalar=x=>typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x))?x:undefined;
const text=x=>typeof x==='string'?x:typeof x==='number'?String(x):'';
const safeKey=k=>!['__proto__','prototype','constructor'].includes(k)&&k.length<=512;
const fields=(x,keys)=>Object.fromEntries(keys.split(' ').filter(Boolean).flatMap(k=>{const v=scalar(obj(x)[k]);return v===undefined?[]:[[k,v]]}));
const strings=x=>arr(x).filter(v=>typeof v==='string').slice(0,5000);
const rows=(x,keys)=>arr(x).filter(v=>v&&typeof v==='object'&&!Array.isArray(v)).map(v=>fields(v,keys));
const map=(x,fn)=>Object.fromEntries(Object.entries(obj(x)).filter(([k])=>safeKey(k)).map(([k,v])=>[k,fn(v)]));
const scalars=x=>Object.fromEntries(Object.entries(obj(x)).filter(([k,v])=>safeKey(k)&&scalar(v)!==undefined));
const image=x=>typeof x==='string'&&x.length<3000000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x)?x:'';
const photos=x=>arr(x).map(image).filter(Boolean);
const photoMeta=x=>rows(x,'id at by sync cap artist scene');
const modes=g=>Object.fromEntries(TOOLS.map(k=>[k,['view','edit'].includes(g?.permissions?.[k])?g.permissions[k]:'none']));
function hash(s){s=String(s||'');let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return (h>>>0).toString(36)+'.'+s.length;}
function pages(s){if(Number(s.pages8)>0)return Number(s.pages8);const t=(s.heading?s.heading+'\n':'')+(s.text||'');return Math.max(1,Math.round(t.split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(l.length/60)),0)/56*8));}
function draft(p){const d=obj(p.draft);return {...fields(d,'fmt tpl at syncedAt'),tp:fields(d.tp,'title author director genre cover contact copyright draft date'),els:arr(d.els).map(e=>({...fields(e,'id t x n note dual rev om'),alt:strings(e?.alt)}))};}
function schedule(p,kind){const s=obj(p.sched);if(!p.sched)return undefined;const out={...fields(s,'start call wrap lunch target latlng brief aiNote'),weekOff:arr(s.weekOff).filter(v=>Number.isInteger(v)&&v>=0&&v<=6),days:arr(s.days).map(d=>({...fields(d,'id type date note call wrap'),items:rows(d?.items,'sid t shots n')}))};if(kind==='shootDay')out.days.forEach((d,i)=>{const original=arr(s.days)[i];d.cs=Object.fromEntries(Object.entries(obj(original?.cs)).filter(([k,v])=>safeKey(k)&&typeof v==='string'&&(/^(shift|crewCall|breakfast|lunchT|location|address|map|hospital|hospAddr|police|weather|instr|crowdNote|req)$/.test(k)||/^dept:/.test(k)||/^c:[^:]+:(pu|mu|on|rm)$/.test(k))));});return out;}
function scene(s,tool,write){const out={...fields(s,'id no'),...(['write','story','characters','breakdown','locations','singleLine','plan','shootDay','translation'].includes(tool)?fields(s,'ie time loc'):{}),};
 if(['story','characters','plan','shootDay','singleLine'].includes(tool))out.pages8=pages(s);
 if(['story','breakdown','singleLine','plan','shootDay'].includes(tool))Object.assign(out,fields(s,'title desc timeline setup status scenic'));
 if(['characters','story','breakdown','singleLine','plan','shootDay'].includes(tool))out.artists=strings(s.artists);
 if(['story','breakdown','singleLine','shootDay'].includes(tool)){for(const k of listKeys)out[k]=strings(s[k]);out.costumes=rows(s.costumes,'a n c');out.fight=s.fight?fields(s.fight,'unit d a f r'):null;out.song=s.song?fields(s.song,'unit d'):null;}
 if(tool==='plan'||tool==='characters')out.juniors=strings(s.juniors);
 if(tool==='breakdown'){out.flags=strings(s.flags);out.notes=text(s.notes);}
 if(tool==='plan')out.shots=arr(s.shots).map(x=>({...fields(x,'id no size angle move lens desc cast notes'),img:image(x?.img)}));
 if(tool==='shootDay')out.gear= s.gear?{...fields(s.gear,'camera lens light notes rule ai support'),support:text(s.gear.support),needs:strings(s.gear.needs)}:undefined;
 if(tool==='write'||(write&&['characters','shootDay','translation','story'].includes(tool)))Object.assign(out,fields(s,'heading text'));
 if(tool==='characters'&&write)out.cues=strings(s.cues);
 if(tool==='write'){out.timeline=text(s.timeline);out.pins=rows(s.pins,'id t col');}
 if(tool==='translation'){
   const tr=obj(s.tr);const original=String(s.text||'');
   if(tr.h===hash(original)&&Array.isArray(tr.t)){
     const t=arr(tr.t).map(v=>text(v));
     if(write){out.tr={...fields(tr,'src tgt h ck free'),t,u:scalars(tr.u),sg:scalars(tr.sg),fx:scalars(tr.fx),fw:scalars(tr.fw)};}
     else { // The original renderer needs a line map; use explicit placeholders, never original lines.
       const redacted=original.split('\n').map(v=>v.trim()?'[Original restricted]':'').join('\n');
       out.text=redacted;out.tr={...fields(tr,'src tgt ck free'),h:hash(redacted),t:original.split('\n').map((v,i)=>v.trim()?text(t[i]):''),u:{},sg:{},fx:{},fw:{}};
     }
   }
 }
 return out;
}
function projectView(p,tool,permission){
 if(!TOOLS.includes(tool)||!['view','edit'].includes(permission[tool]))throw Error('Unauthorized projection');
 const write=permission.write!=='none';
 const out={title:text(p.title)||'Shared screenplay',production:text(p.production),scenes:tool==='budget'?[]:arr(p.scenes).map(s=>scene(obj(s),tool,write)),artists:[],profiles:{}};
 if(['characters','story','breakdown','singleLine','plan','shootDay'].includes(tool))out.artists=arr(p.artists).map(a=>({...fields(a,'id name tier designation actor flag'),aliases:strings(a?.aliases),phone:''}));
 if(tool==='write'){out.front=text(p.front);out.draft=draft(p);out.av={rows:rows(p.av?.rows,'scene video audio dur')};out.ideas=rows(p.ideas,'id t col');}
 if(tool==='characters'){out.profiles=map(p.profiles,v=>fields(v,'description start turns end relationships key'));out.casting=map(p.casting,v=>fields(v,'status short aud look notes'));if(write)out.draft=draft(p);}
 if(tool==='story'){
   if(p.structure)out.structure={...fields(p.structure,'main also why ttype tnotes'),parts:rows(p.structure.parts,'name summary scenes')};
   if(p.devices)out.devices={...fields(p.devices,'summary'),devices:rows(p.devices.devices,'id setup payoff what effect'),checks:rows(p.devices.checks,'id scenes note fix'),items:rows(p.devices.items,'item scenes why')};
   out.beats={...fields(p.beats,'zoom'),cards:rows(p.beats?.cards,'id x y color title body')};
   out.outline={lines:rows(p.outline?.lines,'id kind at name color'),beats:rows(p.outline?.beats,'id kind at name title body text color')};
   const d=obj(p.dir);out.dir={cards:map(d.cards,v=>fields(v,'purpose emotion change beats hrs')),notes:rows(d.notes,'id sid layer text'),tags:map(d.tags,strings),custom:strings(d.custom),mood:photoMeta(d.mood)};if(write)out.draft=draft(p);
   if(p.sched)out.sched={...fields(p.sched,'start call wrap target'),weekOff:arr(p.sched.weekOff).filter(v=>Number.isInteger(v)&&v>=0&&v<=6),days:arr(p.sched.days).map(d=>({...fields(d,'id type date'),items:rows(d?.items,'sid')}))};
 }
 if(tool==='breakdown'){
   out.catalog=arr(p.catalog).map(v=>({...fields(v,'id type name desc notes status'),photos:photos(v?.photos)}));
   const w=obj(p.wd);out.wd={refs:map(w.refs,photoMeta),locks:arr(w.locks).map(v=>({...fields(v,'id artist no desc scenes mkText by at'),refs:photoMeta(v?.refs),mk:photoMeta(v?.mk)})),set:photoMeta(w.set)};
   out.ad={blocks:map(p.ad?.blocks,b=>({...fields(b,'kind'),info:scalars(b?.info),photos:map(b?.photos,photoMeta),extra:rows(b?.extra,'id name g scenes who note'),grp:scalars(b?.grp),hide:strings(b?.hide),pph:map(b?.pph,v=>fields(v,'id at by sync cap'))}))};
 }
 if(tool==='plan'||tool==='shootDay'){out.sched=schedule(p,tool);if(tool==='plan'){out.doodx=map(p.doodx,scalars);out.sbc=scalars(p.sbc);}else{out.csg=fields(p.csg,'credits');out.crew=rows(p.crew,'dept role name');out.ready={g:scalars(p.ready?.g),d:map(p.ready?.d,scalars)};out.gearTarget=text(p.gearTarget);out.gearList=rows(p.gearList,'dept item qty notes');if(p.gearRec)out.gearRec={...fields(p.gearRec,'tg notes ai at'),rows:rows(p.gearRec.rows,'role pick why qty')};}}
 if(tool==='budget'){
   const b=obj(p.budget);if(p.budget)out.budget={...fields(b,'gst tds cont'),cols:rows(b.cols,'id name'),heads:arr(b.heads).map(h=>({...fields(h,'id n gst tds'),items:arr(h.items).map(i=>({...fields(i,'id n u d q r a t'),c:scalars(i?.c)}))}))};
   if(Array.isArray(p.rates))out.rates=rows(p.rates,'id u r v un pg n');
 }
 if(tool==='translation'){out.trans={...fields(p.trans,'src tgt'),gl:write?scalars(p.trans?.gl):{}};if(!write){const t=out.scenes.find(s=>s.tr)?.tr;if(t)Object.assign(out.trans,{src:t.src,tgt:t.tgt});}}
 return out;
}
module.exports={TOOLS,modes,projectView};
