import { Sandbox } from '@vercel/sandbox';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

let sandbox: Awaited<ReturnType<typeof Sandbox.create>> | undefined;
try {
  sandbox = await Sandbox.create({runtime:'node24',timeout:60_000,networkPolicy:'deny-all'});
  const result = await sandbox.runCommand('node',['-e',`(async()=>{const forbidden=Object.keys(process.env).filter(k=>/TOKEN|SECRET|PASSWORD|DATABASE_URL|API_KEY/.test(k));let networkBlocked=false;try{await fetch('https://example.com',{signal:AbortSignal.timeout(4000)})}catch{networkBlocked=true}console.log(JSON.stringify({networkBlocked,credentialVariables:forbidden,platform:process.platform}));})()`]);
  assert.equal(result.exitCode,0);
  const evidence=JSON.parse(await result.stdout());
  assert.equal(evidence.networkBlocked,true);
  assert.deepEqual(evidence.credentialVariables,[]);
  assert.equal(evidence.platform,'linux');
  await mkdir('../outputs',{recursive:true});
  await writeFile('../outputs/isolation-verification.json',JSON.stringify({sandboxName:sandbox.name,...evidence,verifiedAt:new Date().toISOString()},null,2));
  console.log(JSON.stringify({status:'passed',...evidence}));
} catch(error) {
  console.error(JSON.stringify({status:'blocked',errorType:error instanceof Error?error.name:'unknown',message:error instanceof Error?error.message.replace(/eyJ[\w.-]+/g,'[redacted]'):'unknown'}));
  process.exitCode=1;
} finally { if(sandbox)await sandbox.stop(); }
