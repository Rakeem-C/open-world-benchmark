import {test} from 'node:test';
import assert from 'node:assert/strict';
import {executeRun,type ActivatedRunContract,type Workspace} from '../src/runner/coordinator';
import {tasks,demoConfigurations} from '../src/data/demo';
import {fingerprint as h,type Evidence} from '../src/core/schema';
function fixture(){
  const task={...tasks[0],status:'active' as const},config=demoConfigurations[0];
  const identity={configuration:config,task:{id:task.id,version:task.version,digest:h(task)},environment:task.environment,benchmark:{id:'mock',version:'1',digest:h('mock')},scoringVersion:'1',runnerVersion:'1'};
  const contract:ActivatedRunContract={task,calibration:{status:'validated',taskDigest:h(task),environmentDigest:task.environment.digest,graderDigest:h('grader'),planDigest:h('plan')}};
  const events:string[]=[],destroyed:string[]=[],claimed=new Set<string>();let executed=0,prepared=0;
  const evidence:Evidence={objectives:Object.fromEntries(task.objectives.map(o=>[o.id,1])),guardrails:Object.fromEntries(task.guardrails.map(g=>[g.id,true])),checks:Object.fromEntries(task.requiredChecks.map(c=>[c,true])),mergeGates:Object.fromEntries(task.mergeGates.map(g=>[g,true]))};
  const deps={
    registry:{async resolve(digest:string):Promise<ActivatedRunContract|null>{return digest===h(identity)?contract:null;}},
    journal:{async claim(id:string){if(claimed.has(id))return false;claimed.add(id);return true;},async append(e:{type:string}){events.push(e.type);}},
    harness:{...config.harness,async identity(){return {provider:config.provider,model:config.model,reasoning:config.reasoning,modelVersion:config.modelVersion};},async execute(){executed++;return {path:'out/artifact.json',digest:h('artifact')};}},
    environment:{async prepare(digest:string,purpose:'agent'|'verifier'):Promise<Workspace>{return {id:purpose+'-'+(++prepared),digest,network:'deny',isolated:true,credentialsPresent:false,verifierAccessible:false};},async applyArtifact(){},async destroy(w:Workspace){destroyed.push(w.id);}},
    verifier:{digest:h('grader'),async verify():Promise<unknown>{return evidence;}},
  };
  const input={runId:'test-run',identity,prompt:task.prompt,signal:new AbortController().signal};
  return {deps,input,task,contract,events,destroyed,evidence,executed:()=>executed};
}
test('runner requires trusted activation before any candidate execution',async()=>{const f=fixture();f.deps.registry.resolve=async()=>null;await assert.rejects(executeRun(f.input,f.deps),/not activated/);assert.equal(f.executed(),0);});
test('runner rejects draft task and mismatched prompt before execution',async()=>{for(const kind of ['draft','prompt']){const f=fixture();if(kind==='draft')f.contract.task={...f.task,status:'draft'};else f.input.prompt='substituted';await assert.rejects(executeRun(f.input,f.deps),/binding/);assert.equal(f.executed(),0);}});
test('runner verifies only after both workspaces are destroyed',async()=>{const f=fixture();const append=f.deps.journal.append;f.deps.journal.append=async(e)=>{if(e.type==='verified')assert.equal(f.destroyed.length,2);await append(e);};assert.deepEqual(await executeRun(f.input,f.deps),f.evidence);assert.deepEqual(f.events,['started','verified']);await assert.rejects(executeRun(f.input,f.deps),/already exists/);assert.equal(f.executed(),1);});
test('invalid verifier output is not accepted as verified evidence',async()=>{const f=fixture();f.deps.verifier.verify=async()=>({checks:{}});await assert.rejects(executeRun(f.input,f.deps),AggregateError);assert.ok(!f.events.includes('verified'));assert.equal(f.destroyed.length,2);});
test('cleanup failures do not skip other cleanup or produce verified event',async()=>{const f=fixture();const original=f.deps.environment.destroy;f.deps.environment.destroy=async(w)=>{await original(w);if(w.id.startsWith('agent'))throw new Error('cleanup rejected');};await assert.rejects(executeRun(f.input,f.deps),(error)=>error instanceof AggregateError&&error.errors.some(e=>e.message==='cleanup rejected'));assert.equal(f.destroyed.length,2);assert.ok(!f.events.includes('verified'));});
test('invalid artifact path is rejected before verifier creation',async()=>{const f=fixture();f.deps.harness.execute=async()=>({path:'../escape',digest:h('x')});await assert.rejects(executeRun(f.input,f.deps),AggregateError);assert.equal(f.destroyed.length,1);});
