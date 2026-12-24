type BrowserAccount={hostname:string;userId:string};
let account:BrowserAccount|undefined;

/** One document owns one cache. A reload on account switch keeps in-flight
 * writes, including the pagehide recovery journal, tied to the old account. */
export function setBrowserAccount(hostname:string,userId:string){
 if(!hostname||!userId||!matchesBrowserAccount(hostname,userId))throw new Error('Reopen the app to switch accounts.');
 account={hostname,userId};
}
export const isBrowserAccount=()=>!!account;
export const matchesBrowserAccount=(hostname:string,userId:string|null)=>
 !account||(account.hostname===hostname&&account.userId===userId);
export const accountKey=(key:string)=>account
 ? `${key}:${encodeURIComponent(account.hostname)}:${encodeURIComponent(account.userId)}`
 : key;
