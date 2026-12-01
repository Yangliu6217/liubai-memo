const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');
let script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
new vm.Script(script);
assert(!html.includes('legacy-script'));
// Expose real closure functions. DOM elements are lightweight stubs; storage and crypto are exercised.
script = script.replace(/      initialize\(\);\s*\}\)\(\);\s*$/, `
  registerWebMcpTools = () => {};
  globalThis.api = { initialize, normalizeState, validateImport, mergeImport, persist,
    async importBackup(file) { await importBackup(file); if(pendingImport?.data) await commitImport(pendingImport.data); },
    commitImport, previewImport, encodeBackup, decodeBackup, backupSnapshot, openBackupPage, downloadBackup,
    pending() { return pendingImport; }, toggleToolsMenu,
    lockApp, unlockApp, deriveEncryptionKey, decryptState, scheduleSave, flushSave, prepareVaultChange, commitVaultChange,
    set(v) { state = v; }, get() { return state; }, busy() { return transactionBusy; },
    dirty() { return unsaved; }, queued() { return writeQueue; },
    encryption(key, salt) { secureKey = key; secureSalt = salt; }
  };
})();`);
function harness(entries = {}) {
  const memory = new Map(Object.entries(entries)), elements = new Map();
  let writes = 0, failAt = Infinity;
  const el = id => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, { hidden:id==='#toolsPanel', value:'', textContent:'', dataset:{},
      classList:{add(name){classes.add(name)},remove(name){classes.delete(name)},contains(name){return classes.has(name)},toggle(){}},addEventListener(){},setAttribute(){},
      querySelector(s){return el(id+s)},querySelectorAll(){return []},focus(){},close(){this.open=false},showModal(){this.open=true},append(){},click(){},remove(){} });
    }
    return elements.get(id);
  };
  const document = {querySelector:el,querySelectorAll(){return []},createElement:tag=>el('created-'+tag),addEventListener(){},body:el('body')};
  const storage = {getItem:k=>memory.has(k)?memory.get(k):null,
    setItem(k,v){if(++writes===failAt)throw Error('quota');memory.set(k,v)}, removeItem:k=>memory.delete(k)};
  const ctx=vm.createContext({document,window:{addEventListener(){}},localStorage:storage,
    crypto:webcrypto,TextEncoder,TextDecoder,console,setTimeout,clearTimeout,Blob,URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL(){}},
    btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary'),
    confirm:()=>true,alert(){},AbortController});
  vm.runInContext(script,ctx);
  return {api:ctx.api,memory,el,failNext(){failAt=writes+1},failIn(n){failAt=writes+n},allow(){failAt=Infinity}};
}
const KEY='liubai-memo-v2',SECURE='liubai-memo-secure-v1';
const note=(id,content='fixture')=>({id,title:id,content,tags:[],checklist:[],mode:'text',createdAt:1,updatedAt:1});
const state=(notes=[],trash=[])=>({notes,trash,activeId:notes[0]?.id||'',theme:'light'});
const file=data=>({size:100,text:async()=>JSON.stringify({app:'liubai-memo',version:2,...data})});
async function main(){
  let h=harness({[KEY]:'{broken'});await h.api.initialize();
  assert.equal(h.memory.get(KEY),'{broken');assert.equal(h.api.get(),null);assert.equal(h.el('#dataErrorScreen').hidden,false);
  console.log('PASS corrupt input is preserved and startup blocks writes');
  h=harness({[KEY]:JSON.stringify(state())});await h.api.initialize();assert.equal(h.api.get().notes.length,0);
  console.log('PASS valid empty space remains empty after startup');
  h=harness({[KEY]:JSON.stringify({...state(),version:99})});await h.api.initialize();assert.equal(h.api.get(),null);assert.equal(JSON.parse(h.memory.get(KEY)).version,99);
  console.log('PASS unsupported data version is preserved');
  h=harness();h.api.set(state([note('a')],[{...note('deleted'),deletedAt:Date.now()}]));
  await h.api.importBackup(file(state([note('deleted','older backup'),note('b')])));
  assert.equal(h.api.get().notes.length,2);assert.equal(h.api.get().trash.length,1);
  await h.api.importBackup(file(state([note('deleted'),note('b')])));
  assert.equal(h.api.get().notes.length,2);
  console.log('PASS cross-list conflict preserves local deletion; repeat import is idempotent');
  assert.throws(()=>h.api.validateImport(state([note('dup')],[note('dup')])),/重复/);
  assert.throws(()=>h.api.validateImport(state([note('large','x'.repeat(12001))])),/上限/);
  assert.throws(()=>h.api.validateImport({...state(),version:42}),/版本/);
  console.log('PASS duplicate IDs, oversized text and future backups are rejected');
  h=harness();const before=state([note('a')]);h.api.set(before);await h.api.persist();const disk=h.memory.get(KEY);
  h.failIn(2);await assert.rejects(h.api.importBackup(file(state([note('b')]))),/quota/);
  assert.equal(h.api.get(),before);assert.equal(h.memory.get(KEY),disk);assert.equal(h.api.busy(),false);
  h.allow();await h.api.persist();assert.equal(h.api.dirty(),false);
  console.log('PASS failed import keeps memory/disk unchanged; retry works');
  h=harness();h.api.set(state([note('a')]));h.failNext();await assert.rejects(h.api.persist());
  assert.equal(h.api.dirty(),true);assert.match(h.el('#saveStatus').textContent,/尚未保存/);
  h.allow();await h.api.persist();assert.equal(h.api.dirty(),false);
  console.log('PASS save failures are visible and current content can be retried');
  h=harness();h.api.set(state([note('a')]));const salt=webcrypto.getRandomValues(new Uint8Array(16));
  const key=await h.api.deriveEncryptionKey('fixture-password',salt);h.api.encryption(key,salt);await h.api.persist();
  assert(!h.memory.has(KEY));let decrypted=await h.api.decryptState('fixture-password',h.memory.get(SECURE));assert.equal(decrypted.value.notes[0].id,'a');
  h.failNext();await h.api.lockApp();assert(h.api.get());assert(!h.api.busy());
  h.allow();await h.api.lockApp();assert.equal(h.api.get(),null);
  assert.equal(await h.api.unlockApp('wrong-password'),false);assert.equal(h.api.get(),null);
  assert.equal(await h.api.unlockApp('fixture-password'),true);assert.equal(h.api.get().notes[0].id,'a');
  console.log('PASS encrypted save round trip; failed lock retains session; correct password unlocks');
  h=harness();h.api.set(state([note('one')]));const first=h.api.persist();h.api.get().notes[0].content='latest';const last=h.api.persist();
  await Promise.all([first,last]);assert.equal(JSON.parse(h.memory.get(KEY)).notes[0].content,'latest');assert.equal(h.api.dirty(),false);
  h.api.scheduleSave();assert(h.api.dirty());await h.api.flushSave();assert(!h.api.dirty());
  console.log('PASS ordered writes keep latest revision and flush pending edits');
}
async function backupTests(){
  let h=harness();h.api.set(state([note('private','sensitive fixture')],[{...note('trash'),deletedAt:Date.now()}]));
  const snapshot=h.api.backupSnapshot(),password='independent-backup-password';
  const encrypted=await h.api.encodeBackup(snapshot,password);
  assert(!JSON.stringify(encrypted).includes('sensitive fixture'));
  const decoded=await h.api.decodeBackup(encrypted,password);
  assert.equal(JSON.stringify(decoded),JSON.stringify(snapshot));
  const another=await h.api.encodeBackup(snapshot,password);
  assert.notEqual(encrypted.salt,another.salt);assert.notEqual(encrypted.iv,another.iv);
  console.log('PASS portable encrypted backup round trip; fresh salt and IV; no plaintext in envelope');
  await assert.rejects(h.api.decodeBackup(encrypted,'wrong-password'),/密码|损坏/);
  const cipher=Buffer.from(encrypted.data,'base64');cipher[0]^=1;
  await assert.rejects(h.api.decodeBackup({...encrypted,data:cipher.toString('base64')},password),/密码|损坏/);
  await assert.rejects(h.api.decodeBackup({...encrypted,iterations:999999999},password),/参数/);
  await assert.rejects(h.api.decodeBackup({...encrypted,version:99},password),/版本/);
  assert.equal(h.memory.size,0);
  console.log('PASS wrong password, tampered ciphertext and unsupported envelope leave storage untouched');
  const incoming=h.api.validateImport(state([{...note('trash'),content:'restored'}],[{...note('private'),deletedAt:Date.now()}]));
  const original=h.api.get();
  let merged=h.api.mergeImport(original,incoming,'replace');
  assert.equal(merged.notes[0].id,'trash');assert.equal(merged.trash[0].id,'private');assert.equal(merged.notes.length,1);
  assert.equal(original.notes[0].id,'private');
  merged=h.api.mergeImport(original,incoming,'copy');
  assert.equal(merged.notes.length,2);assert.equal(merged.trash.length,2);
  assert.equal(new Set([...merged.notes,...merged.trash].map(n=>n.id)).size,4);
  console.log('PASS replace moves cross-list state; copy assigns unique IDs without mutating source');
  const fresh=harness();fresh.api.set(state());await fresh.api.commitImport(fresh.api.validateImport(decoded));
  assert.equal(fresh.api.get().notes[0].content,'sensitive fixture');assert.equal(fresh.api.get().trash.length,1);
  console.log('PASS encrypted file can be decoded and restored into a separate empty space');
  h=harness();h.api.set(state([note('a')]));h.api.previewImport({app:'liubai-memo',version:2,...state([note('a')])});
  assert.equal(h.api.pending().data.notes[0].id,'a');assert.equal(h.memory.size,0);
  h.api.openBackupPage('home');assert.equal(h.api.pending(),null);assert.equal(h.memory.size,0);
  h.api.openBackupPage('encrypt');assert.equal(h.memory.size,0);
  h.api.downloadBackup(h.api.backupSnapshot(),false);
  assert.equal(JSON.parse(h.memory.get('liubai-memo-last-export-v1')).encrypted,false);
  console.log('PASS preview/cancel/export setup do not write notes or export metadata; download records only initiation');
}
async function vaultTests() {
  const h = harness();
  const original = state([note('legacy','真实内容的测试替身')]);
  h.api.set(original);
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const oldPassword = 'old-test-password';
  h.api.encryption(await h.api.deriveEncryptionKey(oldPassword,salt),salt);
  await h.api.persist();
  const legacy = h.memory.get(SECURE);
  await h.api.initialize();
  assert(await h.api.unlockApp(oldPassword));
  await assert.rejects(h.api.prepareVaultChange('migrate','wrong','new-test-password'));
  const upgrade = await h.api.prepareVaultChange('migrate',oldPassword,'new-test-password');
  assert.equal(h.memory.get(SECURE),legacy);
  h.failNext();
  assert.throws(()=>h.api.commitVaultChange(upgrade),/quota/);
  assert.equal(h.memory.get(SECURE),legacy);
  assert.equal(h.api.get().notes[0].id,'legacy');
  h.allow();
  h.api.commitVaultChange(upgrade);
  assert.equal(h.api.get(),null);
  assert.equal(JSON.parse(h.memory.get(SECURE)).version,2);
  assert(await h.api.unlockApp('new-test-password'));
  h.api.get().notes[0].content='saved after migration';
  await h.api.persist();
  assert.equal((await h.api.decryptState(upgrade.recovery,h.memory.get(SECURE),'recovery')).value.notes[0].content,'saved after migration');
  const changed = await h.api.prepareVaultChange('change','new-test-password','changed-test-password');
  h.api.commitVaultChange(changed);
  await assert.rejects(h.api.decryptState(upgrade.recovery,h.memory.get(SECURE),'recovery'));
  assert(await h.api.unlockApp('changed-test-password'));
  await h.api.lockApp();
  const reset = await h.api.prepareVaultChange('recover',changed.recovery.toLowerCase().replaceAll('-',' '),'reset-test-password');
  h.api.commitVaultChange(reset);
  await assert.rejects(h.api.decryptState(changed.recovery,h.memory.get(SECURE),'recovery'));
  assert(!(await h.api.unlockApp('changed-test-password')));
  assert(await h.api.unlockApp('reset-test-password'));
  assert.equal(h.api.get().notes[0].content,'saved after migration');
  await h.api.lockApp();
  assert(await h.api.unlockApp('reset-test-password',true));
  assert(!h.memory.has(SECURE));
  assert.equal(JSON.parse(h.memory.get(KEY)).notes[0].id,'legacy');
  console.log('PASS legacy migration, atomic write failure, password change, recovery rotation and disable');

  const fresh = harness({[KEY]:JSON.stringify(original)});
  await fresh.api.initialize();
  const enabled = await fresh.api.prepareVaultChange('enable','','fresh-test-password');
  const externalEdit = JSON.stringify(state([note('external')]));
  fresh.memory.set(KEY,externalEdit);
  assert.throws(()=>fresh.api.commitVaultChange(enabled),/变化/);
  assert.equal(fresh.memory.get(KEY),externalEdit);
  assert(!fresh.memory.has(SECURE));
  await fresh.api.initialize();
  const current = await fresh.api.prepareVaultChange('enable','','fresh-test-password');
  fresh.api.commitVaultChange(current);
  assert(!fresh.memory.has(KEY));
  assert(await fresh.api.unlockApp('fresh-test-password'));
  assert.equal(fresh.api.get().notes[0].id,'external');
  console.log('PASS new lock and stale confirmation protection');
}
async function toolsHintTests() {
  const key = 'liubai-memo-tools-hint-v1';
  for (const entries of [{}, {[key]:'1'}]) {
    const first = harness(entries);
    await first.api.initialize();
    assert(first.el('#toolsButton').classList.contains('show-tools-hint'));
    assert.notEqual(first.memory.get(key),'opened');
    const reloaded = harness(Object.fromEntries(first.memory));
    await reloaded.api.initialize();
    assert(reloaded.el('#toolsButton').classList.contains('show-tools-hint'));
    reloaded.api.toggleToolsMenu({detail:0});
    assert.equal(reloaded.el('#toolsPanel').hidden,false);
    assert(!reloaded.el('#toolsButton').classList.contains('show-tools-hint'));
    assert.equal(reloaded.memory.get(key),'opened');
    const returning = harness(Object.fromEntries(reloaded.memory));
    await returning.api.initialize();
    assert(!returning.el('#toolsButton').classList.contains('show-tools-hint'));
  }
  console.log('PASS tools hint persists until menu actually opens, including pre-upgrade timed hints');
}
main().then(backupTests).then(vaultTests).then(toolsHintTests).catch(error=>{console.error(error);process.exitCode=1});
