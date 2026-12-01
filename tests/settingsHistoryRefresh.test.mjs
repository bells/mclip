import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile('src/hooks/useClipboardDataController.ts', 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const flush = () => new Promise(resolve => setImmediate(resolve));

test('mask toggles discard stale in-flight snapshots and refetch latest presentation', async () => {
  const effects = [], states = [], reads = [], events = {};
  const initialSettings = {maskSensitiveContent:true,mainWindowItemCount:10,historyGroupItemCount:50};
  const imports = {
    react: {
      useState(initial) { const state = {value:initial}; states.push(state); return [initial,value=>{state.value=value;}]; },
      useRef: current=>({current}), useMemo: callback=>callback(), useEffect: callback=>effects.push(callback),
    },
    '../constants': {DEFAULT_SETTINGS:initialSettings},
    '../services/ipc/commands': {
      getSettings: async()=>initialSettings,
      getVisibleHistoryRevision: async()=>null,
      queryHistoryPage: ()=>new Promise(resolve=>reads.push(resolve)),
    },
    '../services/ipc/events': {
      listenToHistoryChanged: async callback=>{events.history=callback; return ()=>{};},
      listenToMainWindowShown: async()=>()=>{},
      listenToSettingsUpdated: async callback=>{events.settings=callback; return ()=>{};},
      listenToSensitiveHistoryRevealFailed: async()=>()=>{},
    },
    '../utils/history': {getHistoryGroups:()=>[]},
    '../utils/historyQuery': {parseHistoryQuery:text=>({text}),toHistoryListItems:page=>page.entries},
    '../utils/searchInteraction': {getSearchQueryAfterHistorySelection:()=>''},
    '../utils/settings': {normalizeSettings:x=>x,requiresHistoryPresentationRefresh:(a,b)=>a.maskSensitiveContent!==b.maskSensitiveContent},
    '../services/performance': {recordFrontendPerformanceAfterPaint:()=>{}},
    '../utils/historyChanges': {applyHistoryChange:()=>({status:'needsReplace'})},
    '../utils/sensitiveContent': {maskSensitiveHistoryItems:x=>x},
  };
  const exports = {};
  const window = {setInterval:()=>0,clearInterval:()=>{}};
  vm.runInNewContext(compiled,{exports,require:name=>{assert.ok(imports[name],name);return imports[name];},console,window});
  exports.useClipboardDataController({onLikelyClipboardInsert:()=>{}});
  const cleanups = effects.map(effect=>effect());
  await flush();
  reads[0]({revision:1,entries:[]});
  await flush();
  events.settings({...initialSettings,appearanceTheme:'dark'});
  assert.equal(reads.length,1,'unrelated settings do not read history');
  events.settings({...initialSettings,maskSensitiveContent:false});
  assert.equal(reads.length,2);
  events.settings(initialSettings);
  assert.equal(reads.length,2,'masking changes retain a single in-flight read');
  reads[1]({revision:1,entries:[{text:'stale unmasked fixture'}]});
  await flush();
  assert.equal(states[0].value,null,'outdated unmasked result must never be committed');
  assert.equal(reads.length,3,'latest masking state gets a fresh request');
  reads[2]({revision:1,entries:[{text:'masked fixture'}]});
  await flush();
  assert.equal(states[0].value.result.entries[0].text,'masked fixture');
  events.settings({...initialSettings,maskSensitiveContent:false});
  cleanups.forEach(cleanup=>cleanup?.());
  reads[3]({revision:2,entries:[{text:'after unmount'}]});
  await flush();
  assert.equal(states[0].value,null,'disposed page request cannot set rows');
});
