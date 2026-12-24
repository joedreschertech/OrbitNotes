import {seed} from '../seed';
import {normalizeVault,type Vault} from '../vault';

function comparable(vault:Vault){
 const normalized=normalizeVault(vault);
 return JSON.stringify({folders:normalized.folders,notes:normalized.notes.map(({createdAt:_created,updatedAt:_updated,...note})=>note)});
}
/** Only the unchanged built-in examples may be replaced without a choice. */
export function isStarterWorkspace(vault:Vault){
 return comparable(vault)===comparable(seed);
}
