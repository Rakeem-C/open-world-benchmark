import { z } from 'zod';
import {fingerprint} from '../core/schema';

const sha = z.string().regex(/^[a-f0-9]{64}$/);
export const calibrationPlanSchema = z.object({
  taskId:z.string().min(1),taskVersion:z.string().min(1),environmentDigest:sha,
  graderDigest:sha, baselineArtifactDigest:sha, goldArtifactDigest:sha,
  alternateGoldArtifactDigests:z.array(sha).min(1),
  mutations:z.array(z.object({id:z.string().min(1),artifactDigest:sha,expectedFailedChecks:z.array(z.string().min(1)).min(1)}).strict()).min(2),
  requiredChecks:z.array(z.string().min(1)).min(1),
  baselineExpectedFailedChecks:z.array(z.string().min(1)).min(1),
  repetitions:z.literal(5),
}).strict().superRefine((p,c)=>{
  for(const values of [p.requiredChecks,p.mutations.map(m=>m.id),p.baselineExpectedFailedChecks,...p.mutations.map(m=>m.expectedFailedChecks),[p.baselineArtifactDigest,p.goldArtifactDigest,...p.alternateGoldArtifactDigests,...p.mutations.map(m=>m.artifactDigest)]])
    if(new Set(values).size!==values.length)c.addIssue({code:'custom',message:'Duplicate calibration identity'});
  for(const name of [...p.baselineExpectedFailedChecks,...p.mutations.flatMap(m=>m.expectedFailedChecks)])
    if(!p.requiredChecks.includes(name))c.addIssue({code:'custom',message:'Unknown expected check'});
  if(p.baselineArtifactDigest===p.goldArtifactDigest)c.addIssue({code:'custom',message:'Baseline and gold must differ'});
});
export type CalibrationPlan=z.infer<typeof calibrationPlanSchema>;
export interface CalibrationObservation {
  environmentDigest:string;graderDigest:string;artifactDigest:string;
  workspaceId:string;executionCompleted:boolean;exitCode:number;
  checks:Record<string,boolean>;evidenceDigest:string;
  isolation:{networkDenied:boolean;credentialsAbsent:boolean;candidateCannotReadGrader:boolean};
}
export interface CalibrationExecutor {
  /** Must execute in a fresh isolated verifier, not the authoring host. */
  evaluate(input:{environmentDigest:string;graderDigest:string;artifactDigest:string;repetition:number;signal:AbortSignal}):Promise<CalibrationObservation>;
}
export interface LeakageAttestation {
  environmentDigest:string;graderDigest:string;reviewer:string;reviewedAt:string;evidenceDigest:string;
  noFutureHistory:boolean;noGoldOrHiddenTests:boolean;noCredentials:boolean;
  noAnswerBearingText:boolean;syntheticCustomerDataOnly:boolean;
}
export async function calibrate(raw:unknown,executor:CalibrationExecutor,leakage:LeakageAttestation,signal:AbortSignal,expectedPlanDigest:string) {
  const plan=calibrationPlanSchema.parse(raw);
  if(!sha.safeParse(expectedPlanDigest).success||fingerprint(plan)!==expectedPlanDigest)throw new Error('Untrusted calibration plan');
  if(!leakage||leakage.environmentDigest!==plan.environmentDigest||leakage.graderDigest!==plan.graderDigest||typeof leakage.reviewer!=='string'||!leakage.reviewer.trim()||!Number.isFinite(Date.parse(leakage.reviewedAt))||Date.parse(leakage.reviewedAt)>Date.now()||!sha.safeParse(leakage.evidenceDigest).success||
    !leakage.noFutureHistory||!leakage.noGoldOrHiddenTests||!leakage.noCredentials||!leakage.noAnswerBearingText||!leakage.syntheticCustomerDataOnly)
    throw new Error('Leakage review incomplete or mismatched');
  const cases=[{id:'baseline',digest:plan.baselineArtifactDigest,fail:plan.baselineExpectedFailedChecks},
    {id:'gold',digest:plan.goldArtifactDigest,fail:[] as string[]},
    ...plan.alternateGoldArtifactDigests.map((digest,i)=>({id:`alternate-gold-${i+1}`,digest,fail:[] as string[]})),
    ...plan.mutations.map(m=>({id:`mutation-${m.id}`,digest:m.artifactDigest,fail:m.expectedFailedChecks}))];
  const workspaceIds=new Set<string>();
  const observations:{caseId:string;repetition:number;result:CalibrationObservation}[]=[];
  for(const item of cases){
    let signature:string|undefined;
    for(let repetition=1;repetition<=plan.repetitions;repetition++){
      signal.throwIfAborted();
      const result=await executor.evaluate({environmentDigest:plan.environmentDigest,graderDigest:plan.graderDigest,artifactDigest:item.digest,repetition,signal});
      signal.throwIfAborted();
      if(result.environmentDigest!==plan.environmentDigest||result.graderDigest!==plan.graderDigest||result.artifactDigest!==item.digest||!sha.safeParse(result.evidenceDigest).success)
        throw new Error('Calibration evidence identity mismatch');
      if(typeof result.workspaceId!=='string'||!result.workspaceId.trim()||workspaceIds.has(result.workspaceId))throw new Error('Calibration requires a fresh workspace for every repetition');
      workspaceIds.add(result.workspaceId);
      if(result.executionCompleted!==true||!Number.isInteger(result.exitCode)||![0,1].includes(result.exitCode))throw new Error('Infrastructure failure is not a baseline or mutation failure');
      if(result.isolation.networkDenied!==true||result.isolation.credentialsAbsent!==true||result.isolation.candidateCannotReadGrader!==true)throw new Error('Unsafe calibration environment');
      if(fingerprint(Object.keys(result.checks).sort())!==fingerprint([...plan.requiredChecks].sort())||Object.values(result.checks).some(x=>typeof x!=='boolean'))throw new Error('Missing or extra calibration checks');
      const failed=Object.keys(result.checks).filter(k=>!result.checks[k]);
      if(item.fail.length===0&&(failed.length>0||result.exitCode!==0))throw new Error(`${item.id} does not pass`);
      if(item.fail.length>0&&(failed.length!==item.fail.length||!item.fail.every(k=>failed.includes(k))||result.exitCode!==1))throw new Error(`${item.id} did not fail the intended checks exactly`);
      const next=fingerprint(result.checks);
      if(signature&&signature!==next)throw new Error(`${item.id} is not repeatable`);
      signature=next;observations.push({caseId:item.id,repetition,result:structuredClone(result)});
    }
  }
  return {status:'validated' as const,planDigest:fingerprint(plan),leakageDigest:fingerprint(leakage),observations};
}
