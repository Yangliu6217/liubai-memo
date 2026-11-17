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
    importBackup, lockApp, unlockApp, deriveEncryptionKey, decryptState, scheduleSave, flushSave,
    set(v) { state = v; }, get() { return state; }, busy() { return transactionBusy; },
    dirty() { return unsaved; }, queued() { return writeQueue; },
    encryption(key, salt) { secureKey = key; secureSalt = salt; }
  };
})();`);
function harness(entries = {}) {
  const memory = new Map(Object.entries(entries)), elements = new Map();
  let writes = 0, failAt = Infinity;
  const el = id => {
    if (!elements.has(id)) elements.set(id, { hidden:false, value:'', textContent:'',
      classList:{add(){},remove(){},toggle(){}},addEventListener(){},setAttribute(){},
      querySelector(s){return el(id+s)},querySelectorAll(){return []},focus(){},close(){},showModal(){} });
    return elements.get(id);
  };
  const document = {querySelector:el,addEventListener(){},body:el('body')};
  const storage = {getItem:k=>memory.has(k)?memory.get(k):null,
    setItem(k,v){if(++writes===failAt)throw Error('quota');memory.set(k,v)}, removeItem:k=>memory.delete(k)};
  const ctx=vm.createContext({document,window:{addEventListener(){}},localStorage:storage,
    crypto:webcrypto,TextEncoder,TextDecoder,console,setTimeout,clearTimeout,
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
main().catch(error=>{console.error(error);process.exitCode=1});
