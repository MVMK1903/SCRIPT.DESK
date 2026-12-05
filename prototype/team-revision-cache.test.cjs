'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const E=require('./shared-edit.cjs'),{createCache}=require('./team-revision-cache.cjs');
const a=E.sealProject({id:'p1',space:'o',updated:1,scenes:[]},crypto.randomBytes(32));
const scope={owner:'owner',projectId:'p1',uid:'member1',revision:a.revision,grantVersion:'b'.repeat(64)};
test('cache only accepts exact encrypted revision, clones arrays, scopes to member and grant',()=>{const c=createCache();assert.equal(c.remember(scope,a.chunks),true);assert.deepEqual(c.get(scope),a.chunks);c.get(scope)[0]='modified';assert.deepEqual(c.get(scope),a.chunks);for(const s of [{uid:'member2'},{owner:'other'},{projectId:'p2'},{grantVersion:'a'.repeat(64)},{revision:'a'.repeat(64)}])assert.equal(c.get({...scope,...s}),null);assert.equal(c.remember({...scope,revision:'a'.repeat(64)},a.chunks),false);});
test('expired or backwards-clock base fails closed',()=>{let now=0;const c=createCache({ttl:100,clock:()=>now});c.remember(scope,a.chunks);now=100;assert.equal(c.get(scope),null);c.remember(scope,a.chunks);now=99;assert.equal(c.get(scope),null);});
test('memory and count bounds evict old entries',()=>{const c=createCache({maxEntries:1});c.remember(scope,a.chunks);c.remember({...scope,uid:'member2'},a.chunks);assert.equal(c.get(scope),null);assert.equal(createCache({maxBytes:1}).remember(scope,a.chunks),false);});
