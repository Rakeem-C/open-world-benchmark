import {createHash} from 'node:crypto';
import {constants, type Stats} from 'node:fs';
import {lstat,open,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {z} from 'zod';
import {fingerprint} from '../core/schema';

const sha=z.string().regex(/^[a-f0-9]{64}$/);
const protectedPath=/(^|\/)(?:\.git(?:hub)?|\.data|\.vercel|\.env[^/]*|\.npmrc|\.yarnrc[^/]*|AGENTS\.md|CLAUDE\.md|hidden|evaluator|node_modules)(?:\/|$)|\.(?:pem|key|p12|pfx)$/i;
export function safeCandidatePath(path:string):string {
  if(!path||path.length>1024||/[\\:\x00-\x1f\x7f]/.test(path)||path.startsWith('/')||path.split('/').some(x=>!x||x==='.'||x==='..'||/[. ]$/.test(x)||/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(x))||protectedPath.test(path))throw new Error('Unsafe candidate path');
  return path;
}
const path=z.string().refine(p=>{try{safeCandidatePath(p);return true}catch{return false}},'Unsafe candidate path');
const fileSchema=z.object({path,digest:sha}).strict();
export const artifactSchema=z.object({
  baseEnvironmentDigest:sha,
  changes:z.array(z.discriminatedUnion('operation',[
    z.object({operation:z.literal('write'),path,contentBase64:z.string(),digest:sha}).strict(),
    z.object({operation:z.literal('delete'),path}).strict(),
  ])).max(1000),
}).strict();
export interface CandidateFile {path:string;content:Buffer}
export const defaultLimits={maxFiles:10000,maxFileBytes:8*1024*1024,maxTotalBytes:128*1024*1024};
type Limits=typeof defaultLimits;
function checkLimits({maxFiles,maxFileBytes,maxTotalBytes}:Limits){
  if([maxFiles,maxFileBytes,maxTotalBytes].some(n=>!Number.isSafeInteger(n)||n<0))
    throw new Error('Invalid candidate limits');
}
function validateFiles(files:CandidateFile[],limits:Limits){
  checkLimits(limits);
  if(files.length>limits.maxFiles)throw new Error('Too many candidate files');
  const seen=new Set<string>();let total=0;
  for(const file of files){safeCandidatePath(file.path);const key=file.path.toLowerCase();if(seen.has(key))throw new Error('Duplicate or case-colliding candidate path');seen.add(key);total+=file.content.length;if(file.content.length>limits.maxFileBytes||total>limits.maxTotalBytes)throw new Error('Candidate exceeds byte limits');}
}
export function fileDigest(content:Uint8Array){return createHash('sha256').update(content).digest('hex');}
export function snapshotDigest(files:CandidateFile[]){return fingerprint(files.map(f=>({path:f.path,digest:fileDigest(f.content)})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0));}
async function readSingleLink(filename:string, expected:Stats):Promise<Buffer> {
  if(expected.nlink!==1)throw new Error('Candidate hard link rejected');
  const handle=await open(filename,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const verify=async()=>{
      const current=await handle.stat();
      if(!current.isFile()||current.nlink!==1||current.dev!==expected.dev||
        current.ino!==expected.ino||current.size!==expected.size)
        throw new Error('Candidate changed during verification');
    };
    await verify();
    // Never let growth between stat and read allocate beyond the reserved budget.
    const content=Buffer.alloc(expected.size);
    for(let offset=0;offset<content.length;){
      const {bytesRead}=await handle.read(content,offset,content.length-offset,offset);
      if(!bytesRead)throw new Error('Candidate changed during verification');
      offset+=bytesRead;
    }
    await verify();
    return content;
  } finally {
    await handle.close();
  }
}
/** Reads bytes only; never imports, evaluates or executes candidate code. */
export async function loadSnapshot(rootPath:string,rawManifest:unknown,expectedDigest:string,limits:Limits=defaultLimits):Promise<CandidateFile[]> {
  checkLimits(limits);
  if(Array.isArray(rawManifest)&&rawManifest.length>limits.maxFiles)throw new Error('Too many candidate files');
  const manifest=z.array(fileSchema).max(limits.maxFiles).parse(rawManifest);
  if(!sha.safeParse(expectedDigest).success||fingerprint(manifest)!==expectedDigest)throw new Error('Snapshot manifest digest mismatch');
  // snapshotDigest sorts by path. Check canonical order once, then match the
  // actual bytes directly against that authenticated inventory in any walk order.
  const pending=new Map<string,string>();
  const seen=new Set<string>();
  for(const [index,file] of manifest.entries()){
    const key=file.path.toLowerCase();
    if(seen.has(key))throw new Error('Duplicate or case-colliding candidate path');
    if(index && manifest[index-1].path>=file.path)throw new Error('Noncanonical snapshot inventory');
    seen.add(key);
    pending.set(file.path,file.digest);
  }
  const root=resolve(rootPath);
  if(!(await lstat(root)).isDirectory())throw new Error('Snapshot root must be a regular directory');
  const files:CandidateFile[]=[];
  let remaining=limits.maxTotalBytes;
  async function walk(directory:string,prefix:string){
    for(const entry of await readdir(directory,{withFileTypes:true})){
      const absolute=join(directory,entry.name),rel=safeCandidatePath(prefix+entry.name);
      const stat=await lstat(absolute);if(stat.isSymbolicLink())throw new Error('Candidate symlink rejected');
      if(stat.isDirectory())await walk(absolute,rel+'/');else if(stat.isFile()){
        const digest=pending.get(rel);
        if(!digest)throw new Error('Candidate file contents or inventory mismatch');
        if(stat.size>limits.maxFileBytes)throw new Error('Candidate file too large');
        if(!Number.isSafeInteger(stat.size)||stat.size<0||stat.size>remaining)
          throw new Error('Candidate exceeds byte limits');
        remaining-=stat.size;
        const content=await readSingleLink(absolute,stat);
        if(fileDigest(content)!==digest)throw new Error('Candidate file contents or inventory mismatch');
        pending.delete(rel);
        files.push({path:rel,content});
      }else throw new Error('Non-regular candidate file');
    }
  }
  await walk(root,'');
  if(pending.size)throw new Error('Candidate file contents or inventory mismatch');
  return files;
}
/** Validate the entire artifact before a caller creates a VM or uploads bytes. */
export function applyCandidateArtifact(baseline:CandidateFile[],rawArtifact:unknown,expectedArtifactDigest:string,allowedPaths:readonly string[],limits:Limits=defaultLimits):CandidateFile[]{
  validateFiles(baseline,limits);
  const artifact=artifactSchema.parse(rawArtifact);
  if(fingerprint(artifact)!==expectedArtifactDigest)throw new Error('Artifact digest mismatch');
  if(snapshotDigest(baseline)!==artifact.baseEnvironmentDigest)throw new Error('Artifact baseline mismatch');
  for(const allowed of allowedPaths)safeCandidatePath(allowed.endsWith('/')?allowed.slice(0,-1):allowed);
  const files=new Map(baseline.map(f=>[f.path,Buffer.from(f.content)]));const touched=new Set<string>();
  for(const change of artifact.changes){
    const key=change.path.toLowerCase();if(touched.has(key))throw new Error('Duplicate artifact operation');touched.add(key);
    if(!allowedPaths.some(a=>a.endsWith('/')?change.path.startsWith(a):change.path===a))throw new Error('Artifact outside task allowlist');
    if(/(^|\/)(?:package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|tsconfig\.json)$/i.test(change.path))throw new Error('Artifact changes trusted dependency or compiler configuration');
    if(change.operation==='delete'){if(!files.delete(change.path))throw new Error('Artifact deletes unknown file');continue;}
    if(change.contentBase64.length>Math.ceil(limits.maxFileBytes/3)*4)throw new Error('Artifact file too large');
    const bytes=Buffer.from(change.contentBase64,'base64');if(bytes.toString('base64')!==change.contentBase64||fileDigest(bytes)!==change.digest)throw new Error('Artifact bytes mismatch');files.set(change.path,bytes);
  }
  const result=[...files].map(([path,content])=>({path,content}));validateFiles(result,limits);return result;
}
