import {createHash} from 'node:crypto';
import {lstat,readFile,readdir} from 'node:fs/promises';
import {join,relative,resolve} from 'node:path';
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
function validateFiles(files:CandidateFile[],limits:Limits){
  if(files.length>limits.maxFiles)throw new Error('Too many candidate files');
  const seen=new Set<string>();let total=0;
  for(const file of files){safeCandidatePath(file.path);const key=file.path.toLowerCase();if(seen.has(key))throw new Error('Duplicate or case-colliding candidate path');seen.add(key);total+=file.content.length;if(file.content.length>limits.maxFileBytes||total>limits.maxTotalBytes)throw new Error('Candidate exceeds byte limits');}
}
export function fileDigest(content:Uint8Array){return createHash('sha256').update(content).digest('hex');}
export function snapshotDigest(files:CandidateFile[]){return fingerprint(files.map(f=>({path:f.path,digest:fileDigest(f.content)})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0));}
/** Reads bytes only; never imports, evaluates or executes candidate code. */
export async function loadSnapshot(rootPath:string,rawManifest:unknown,expectedDigest:string,limits:Limits=defaultLimits):Promise<CandidateFile[]> {
  const manifest=z.array(fileSchema).max(limits.maxFiles).parse(rawManifest);
  if(!sha.safeParse(expectedDigest).success||fingerprint(manifest)!==expectedDigest)throw new Error('Snapshot manifest digest mismatch');
  const root=resolve(rootPath);if(!(await lstat(root)).isDirectory()||(await lstat(root)).isSymbolicLink())throw new Error('Snapshot root must be a regular directory');
  const files:CandidateFile[]=[];
  async function walk(directory:string){
    for(const entry of await readdir(directory,{withFileTypes:true})){
      const absolute=join(directory,entry.name),rel=relative(root,absolute).replaceAll('\\','/');safeCandidatePath(rel);
      const stat=await lstat(absolute);if(stat.isSymbolicLink())throw new Error('Candidate symlink rejected');
      if(stat.isDirectory())await walk(absolute);else if(stat.isFile()){
        if(stat.size>limits.maxFileBytes)throw new Error('Candidate file too large');
        files.push({path:rel,content:await readFile(absolute)});validateFiles(files,limits);
      }else throw new Error('Non-regular candidate file');
    }
  }
  await walk(root);validateFiles(files,limits);
  if(snapshotDigest(files)!==expectedDigest)throw new Error('Candidate file contents or inventory mismatch');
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
