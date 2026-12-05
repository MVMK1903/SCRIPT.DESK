'use strict';
// In-memory ciphertext-only cache of previously authorized reads. No keys,
// plaintext, or client-supplied snapshots. Missing/expired bases fail closed.
const {revisionOf}=require('./shared-edit.cjs');
const id=x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function createCache({ttl=120000,maxBytes=32*1024*1024,maxEntries=128,clock=Date.now}={}){
 const entries=new Map();let bytes=0;
 function key(s){if(!s||![s.owner,s.projectId,s.uid].every(id)||![s.revision,s.grantVersion].every(hash))return null;return JSON.stringify([s.owner,s.projectId,s.uid,s.revision,s.grantVersion]);}
 function remove(k){const e=entries.get(k);if(e){bytes-=e.bytes;entries.delete(k);}}
 function sweep(now){for(const [k,e] of entries)if(now<e.at||now-e.at>=ttl)remove(k);}
 return Object.freeze({
   remember(scope,chunks){const k=key(scope),now=clock();sweep(now);if(!k)return false;try{if(revisionOf(chunks)!==scope.revision)return false;}catch{return false;}const size=chunks.reduce((n,c)=>n+Buffer.byteLength(c,'utf8'),0);if(size>maxBytes)return false;remove(k);while(entries.size&&(entries.size>=maxEntries||bytes+size>maxBytes))remove(entries.keys().next().value);if(maxEntries<1)return false;entries.set(k,{at:now,bytes:size,chunks:[...chunks]});bytes+=size;return true;},
   get(scope){const k=key(scope),now=clock();sweep(now);const e=k&&entries.get(k);return e?[...e.chunks]:null;}
 });
}
module.exports={createCache,cache:createCache()};
