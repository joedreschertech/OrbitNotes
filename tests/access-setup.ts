import {request,type FullConfig} from '@playwright/test';
export default async function setup(config:FullConfig){
 const client=await request.newContext({baseURL:config.projects[0].use.baseURL});
 const response=await client.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 if(!response.ok())throw new Error('Unable to prepare the test device access session.');
 await client.storageState({path:'test-results/access-session.json'});
 await client.dispose();
}
