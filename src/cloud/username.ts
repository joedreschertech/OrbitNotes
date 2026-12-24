// Supabase password accounts require an email-shaped identifier. This reserved
// non-deliverable domain makes usernames usable without collecting an email.
const suffix='@users.orbitnotes.invalid';
export const usernameHelp='Use 3–32 letters, numbers, underscores or hyphens.';
export const usernamePattern='[A-Za-z0-9][A-Za-z0-9_\\-]{2,31}';
export function usernameAddress(input:string){
 const username=input.trim().toLowerCase();
 if(!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username))throw new Error(usernameHelp);
 return username+suffix;
}
export const displayAccount=(address:string)=>address.endsWith(suffix)?address.slice(0,-suffix.length):address;
export const usesAppUsernames=(config:{url:string}|null)=>!!config&&config.url===String(import.meta.env.VITE_SUPABASE_URL||'').replace(/\/$/,'');
