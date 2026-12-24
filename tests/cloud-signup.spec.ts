import {test,expect,type Page} from '@playwright/test';

const email='writer@example.test';
async function openSignup(page:Page,options:{fail?:boolean;hold?:Promise<void>}={}){
 const requests:{path:string;body:any}[]=[];
 // Custom email-provider setup lives only in the desktop settings. Simulate a
 // blank desktop installation; never open or modify an installed app's profile.
 await page.addInitScript(()=>{window.joeDesktop={initialVault:null,saveVault:()=>({ok:true}),download:async()=>({ok:true})};});
 await page.addInitScript(()=>localStorage.setItem('joenotes.supabase.public-config.v1',JSON.stringify({url:'https://signup-test.supabase.co',publishableKey:'sb_publishable_test'})));
 await page.route('https://signup-test.supabase.co/**',async route=>{
  const path=new URL(route.request().url()).pathname,headers={'access-control-allow-origin':'*','content-type':'application/json'};
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:200,headers:{...headers,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}});return;}
  requests.push({path,body:route.request().postDataJSON()});
  if(path==='/auth/v1/signup'){
   await options.hold;
   await route.fulfill({status:options.fail?422:200,headers,body:JSON.stringify(options.fail?{code:'weak_password',msg:'Choose a stronger password for OrbitNotes.'}:{id:'d5d22681-cd8a-47df-a213-5224e950af76',email,aud:'authenticated',role:'authenticated',created_at:'2026-10-21T14:00:00Z',identities:[{identity_id:'signup-identity',id:'signup-identity',provider:'email',user_id:'d5d22681-cd8a-47df-a213-5224e950af76'}]})});return;
  }
  if(path==='/auth/v1/resend'){await route.fulfill({status:200,headers,body:'{}'});return;}
  await route.fulfill({status:404,headers,body:'{}'});
 });
 await page.goto('/');await page.getByRole('button',{name:'Workspace settings',exact:true}).click();
 await page.getByRole('button',{name:'Create an account',exact:true}).click();
 await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill('new-OrbitNotes-password-123');
 return requests;
}

test('signup explicitly explains email confirmation and supports resend then returning to sign in',async({page})=>{
 const requests=await openSignup(page);
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 const confirmation=page.getByRole('region',{name:'Confirm your email'});
 await expect(confirmation).toBeVisible();await expect(confirmation).toContainText(email);
 await expect(confirmation).toContainText('confirmation link');
 expect(requests.filter(request=>request.path==='/auth/v1/signup')).toHaveLength(1);
 await page.getByRole('button',{name:'Resend confirmation email',exact:true}).click();
 await expect(page.getByText('Confirmation email requested again. Check your inbox and spam folder.',{exact:true})).toBeVisible();
 expect(requests.find(request=>request.path==='/auth/v1/resend')?.body).toMatchObject({type:'signup',email});
 await page.getByRole('button',{name:"I've confirmed my email",exact:true}).click();
 await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
 await expect(page.getByLabel('Email',{exact:true})).toHaveValue(email);
 await expect(page.getByLabel('Password',{exact:true})).toHaveValue('');
});

test('a rejected signup displays the error and keeps the entered password for correction',async({page})=>{
 await openSignup(page,{fail:true});await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Choose a stronger password for OrbitNotes.');
 await expect(page.getByLabel('Password',{exact:true})).toHaveValue('new-OrbitNotes-password-123');
 await expect(page.getByRole('region',{name:'Confirm your email'})).toHaveCount(0);
});

test('signup shows progress and prevents duplicate submissions while the request is pending',async({page})=>{
 let finish!:()=>void;const hold=new Promise<void>(resolve=>{finish=resolve;});
 const requests=await openSignup(page,{hold});await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('button',{name:'Creating account…',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Use existing account',exact:true})).toBeDisabled();
 await expect(page.getByLabel('Email',{exact:true})).toBeDisabled();await expect(page.getByLabel('Password',{exact:true})).toBeDisabled();
 finish();await expect(page.getByRole('region',{name:'Confirm your email'})).toBeVisible();
 expect(requests.filter(request=>request.path==='/auth/v1/signup')).toHaveLength(1);
});


test('public signup sends a normalized username and never promises email recovery',async({page})=>{
 const config={url:'https://signup-public-test.supabase.co',publishableKey:'sb_publishable_test'};
 await page.addInitScript(config=>localStorage.setItem('joenotes.supabase.public-config.v1',JSON.stringify(config)),config);
 const requested:string[]=[];
 await page.route(config.url+'/**',async route=>{
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
  if(new URL(route.request().url()).pathname==='/auth/v1/signup'){
   requested.push(route.request().postDataJSON().email);
   await route.fulfill({status:422,headers,body:JSON.stringify({code:'weak_password',msg:'Choose a stronger test password.'})});return;
  }
  await route.fulfill({status:404,headers,body:'{}'});
 });
 await page.goto('/');await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByLabel('Email',{exact:true})).toHaveCount(0);
 await expect(page.getByText(/no password reset by email/)).toBeVisible();
 await page.getByLabel('Username',{exact:true}).fill('Example_Writer');
 await page.getByLabel('Password',{exact:true}).fill('synthetic-test-pass-901');
 await page.getByRole('button',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Choose a stronger test password.');
 expect(requested).toEqual(['example_writer@users.orbitnotes.invalid']);
});
