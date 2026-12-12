import {test} from 'node:test';import assert from 'node:assert/strict';
import {applyCandidateArtifact,defaultLimits,fileDigest,loadSnapshot,safeCandidatePath,snapshotDigest} from '../src/runner/artifacts';
import {link,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {TestContext} from 'node:test';
import {fingerprint} from '../src/core/schema';
const base=[{path:'src/main.ts',content:Buffer.from('baseline')}];
function artifact(path='src/main.ts'){const bytes=Buffer.from('fixed');return {baseEnvironmentDigest:snapshotDigest(base),changes:[{operation:'write' as const,path,contentBase64:bytes.toString('base64'),digest:fileDigest(bytes)}]};}
test('artifact applies only verified bytes and leaves original baseline untouched',()=>{const a=artifact();const result=applyCandidateArtifact(base,a,fingerprint(a),['src/']);assert.equal(result[0].content.toString(),'fixed');assert.equal(base[0].content.toString(),'baseline');});
test('candidate paths reject traversal, credential paths, windows aliases and evaluator files',()=>{for(const p of ['../x','/x','C:/x','a\\x','a//b','a/./b','.env.local','x/.npmrc','hidden/test.ts','a/CON.txt','x.','x\u0000'])assert.throws(()=>safeCandidatePath(p),p);});
test('artifact binding rejects digest mismatch, wrong base, out-of-scope and changed dependencies',()=>{for(const p of ['other/main.ts','src/package.json']){const a=artifact(p);assert.throws(()=>applyCandidateArtifact(base,a,fingerprint(a),['src/']));}const a=artifact();assert.throws(()=>applyCandidateArtifact(base,a,'0'.repeat(64),['src/']));const wrong={...a,baseEnvironmentDigest:'0'.repeat(64)};assert.throws(()=>applyCandidateArtifact(base,wrong,fingerprint(wrong),['src/']));});
test('artifact rejects duplicate operations and noncanonical bytes',()=>{const a=artifact();const dup={...a,changes:[...a.changes,...a.changes]};assert.throws(()=>applyCandidateArtifact(base,dup,fingerprint(dup),['src/']));a.changes[0].contentBase64+='!';assert.throws(()=>applyCandidateArtifact(base,a,fingerprint(a),['src/']));});

async function fixture(t:TestContext) {
  const prefix=join(process.cwd(),'.snapshot-test-');
  const parent=await mkdtemp(prefix);
  t.after(async()=>{
    assert.ok(parent.startsWith(prefix)&&parent.length===prefix.length+6);
    await rm(parent,{recursive:true,force:true});
  });
  const root=join(parent,'candidate');
  await mkdir(join(root,'a'),{recursive:true});
  // The directory a sorts before a.txt, while a/b sorts after a.txt.
  const files=[
    {path:'a.txt',content:Buffer.from([0,255,1])},
    {path:'a/b',content:Buffer.from('ok')},
    {path:'empty',content:Buffer.alloc(0)},
  ];
  for(const f of files)await writeFile(join(root,f.path),f.content);
  const manifest=files.map(f=>({path:f.path,digest:fileDigest(f.content)}));
  const digest=snapshotDigest(files);
  return {parent,root,files,manifest,digest};
}

test('snapshot matches the canonical digest regardless of traversal order, including empty and binary files',async t=>{
  const {root,files,manifest,digest}=await fixture(t);
  const loaded=await loadSnapshot(root,manifest,digest,{maxFiles:3,maxFileBytes:3,maxTotalBytes:5});
  assert.equal(snapshotDigest(loaded),digest);
  assert.deepEqual(loaded.sort((a,b)=>a.path<b.path?-1:1),files);
  const reversed=manifest.slice().reverse();
  await assert.rejects(loadSnapshot(root,reversed,fingerprint(reversed)),/Noncanonical/);
  await assert.rejects(loadSnapshot(root,manifest,'f'.repeat(64)),/manifest digest/);
});

test('snapshot rejects extra, missing, changed or case-colliding inventory',async t=>{
  const {root,manifest,digest}=await fixture(t);
  const missing=manifest.slice(1);
  await assert.rejects(loadSnapshot(root,missing,fingerprint(missing)),/inventory mismatch/);
  const extra=[...manifest,{...manifest[0],path:'z'}];
  await assert.rejects(loadSnapshot(root,extra,fingerprint(extra)),/inventory mismatch/);
  const collision=[{...manifest[0],path:'A.txt'},...manifest];
  await assert.rejects(loadSnapshot(root,collision,fingerprint(collision)),/case-colliding/);
  await writeFile(join(root,'a/b'),'no');
  await assert.rejects(loadSnapshot(root,manifest,digest),/contents or inventory mismatch/);
});

test('snapshot rejects an external hard link even with matching content and manifest',async t=>{
  const {root,parent,manifest,digest}=await fixture(t);
  await link(join(root,'a/b'),join(parent,'outside'));
  await assert.rejects(loadSnapshot(root,manifest,digest),/hard link/);
});

test('snapshot enforces total, per-file and count limits and rejects unusable budgets',async t=>{
  const {root,manifest,digest}=await fixture(t);
  const load=(overrides:Partial<typeof defaultLimits>)=>
    loadSnapshot(root,manifest,digest,{...defaultLimits,...overrides});
  await assert.rejects(load({maxFiles:2}),/Too many/);
  await assert.rejects(load({maxFileBytes:2}),/too large/);
  await assert.rejects(load({maxTotalBytes:4}),/byte limits/);
  for(const n of [NaN,Infinity,-1,0.5,Number.MAX_SAFE_INTEGER+1])
    await assert.rejects(load({maxTotalBytes:n}),/Invalid candidate limits/);
});

test('a growing inventory is checked once per file, not once per prefix',async t=>{
  const {root,manifest}=await fixture(t);
  for(let i=0;i<64;i++){
    const path='f'+i.toString().padStart(2,'0');
    const bytes=Buffer.from(path);
    await writeFile(join(root,path),bytes);
    manifest.push({path,digest:fileDigest(bytes)});
  }
  // Count budget accesses instead of using machine-dependent wall-clock time.
  let checks=0;
  const limits={...defaultLimits,get maxFileBytes(){checks++;return defaultLimits.maxFileBytes;}};
  const loaded=await loadSnapshot(root,manifest,fingerprint(manifest),limits);
  assert.equal(loaded.length,manifest.length);
  assert.ok(checks<=manifest.length*3);
});
