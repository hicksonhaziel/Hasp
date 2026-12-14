import {deploymentIssues} from '../../apps/api/dist/deployment.js';
import {loadConfig} from '../../apps/api/dist/config.js';
loadConfig();
const issues=deploymentIssues(process.env);
if(issues.length){
  console.error('Hosted configuration incomplete');
  for(const issue of issues)console.error('- '+issue);
  process.exitCode=1;
}else{
  console.log('Configuration checks passed. Verify TLS, RPC isolation, delivery and sign-in on the deployment.');
}
