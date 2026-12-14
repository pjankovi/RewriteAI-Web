'use strict';
const $=id=>document.getElementById(id);
const source=$('source'), status=$('status'), config=$('config');
const endpoint='https://rewriteai-backend.ptrjankovic.workers.dev/';
const key='rewriteai-access-v1';
let lastGenerated='';
let token='', remembered=false, busy=false, hasDraft=false, currentDraft='', count=0, signature='', pending=null;
try{token=localStorage.getItem(key)||'';remembered=!!token;}catch{}
const say=t=>status.textContent=t;
function render(){ $('initial').hidden=hasDraft; $('draftActions').hidden=!hasDraft; $('editorLabel').textContent=hasDraft?'Current draft':'Original text'; }
function openSettings(next=null){pending=next;$('token').value=token;$('remember').checked=remembered;$('signature').value=signature;$('configError').textContent='';config.showModal();}
$('settings').onclick=()=>openSettings();
$('closeSettings').onclick=()=>{pending=null;config.close();};
config.addEventListener('cancel',()=>{pending=null;});
$('configForm').onsubmit=e=>{e.preventDefault();const t=$('token').value.trim();if(!/^[a-f0-9]{64}$/i.test(t)){ $('configError').textContent='Enter the 64-character application access token.';return;}token=t;remembered=$('remember').checked;signature=$('signature').value.trim();try{if(remembered)localStorage.setItem(key,token);else localStorage.removeItem(key);}catch{remembered=false;say('Token saved for this session only.');}const next=pending;pending=null;config.close();if(next)next();};
$('forget').onclick=()=>{token='';remembered=false;try{localStorage.removeItem(key);}catch{}$('token').value='';$('remember').checked=false;pending=null;config.close();say('Access token forgotten.');};
function lock(value){busy=value;for(const el of document.querySelectorAll('main button, main textarea')){if(el.closest('dialog'))continue;if(el.tagName==='TEXTAREA')el.readOnly=value;else el.disabled=value;}}
source.addEventListener('input',()=>{if(hasDraft)currentDraft=source.value;});
async function run(action){if(busy)return;const text=source.value;if(!text.trim()){say('Enter or paste text first.');source.focus();return;}if(text.length>20000){say('Text is too long.');return;}let instructions=action==='answer'?$('instructions').value.trim():action==='revise'?$('revision').value.trim():'';if(action!=='rewrite'&&!instructions){say('Enter your instructions first.');return;}if(!token){openSettings(()=>run(action));return;}if(action==='revise')currentDraft=text;const payload={action,text:action==='revise'?currentDraft:text};if(action!=='rewrite'){payload.instructions=instructions;if(signature){if(action==='revise')payload.signature_override=signature;payload.instructions+='\nExplicit signature for this message: sign as '+signature;}}lock(true);say(action==='rewrite'?'Rewriting...':action==='answer'?'Generating reply...':'Revising current draft...');const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),135000);try{const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',signal:controller.signal});if(r.status===401){token='';remembered=false;try{localStorage.removeItem(key);}catch{}throw Error('Access token rejected. Try again.');}const d=await r.json();if(!r.ok||!d.success)throw Error(d.error||'Request failed.');if(typeof d.text!=='string'||!d.text.trim()||/[\u2013\u2014]/u.test(d.text))throw Error('Result failed validation.');lastGenerated=d.text;currentDraft=d.text;source.value=currentDraft;hasDraft=true;if(action==='revise')count++;else count=0;$('instructionPanel').hidden=true;$('instructions').value='';$('revision').value='';render();say(action==='revise'?`Revision ${count} complete.`:action==='answer'?'Answer complete.':'Rewrite complete.');}catch(e){say(e.name==='AbortError'?'Request timed out. Try again.':e.message||'Request failed.');}finally{clearTimeout(timer);lock(false);}}
$('rewrite').onclick=()=>run('rewrite');$('answer').onclick=()=>{$('instructionPanel').hidden=false;$('instructions').focus();};$('generate').onclick=()=>run('answer');$('cancel').onclick=()=>{$('instructionPanel').hidden=true;};$('revise').onclick=()=>run('revise');
function clipboardHTML(text) {
  const escape = value => value.replace(/&/g, '&amp;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<html><body>' + text.replace(/\r\n?/g, '\n')
    .split('\n').map(line => '<p style="margin:0;">' +
      (line ? escape(line) : '<br>') + '</p>').join('') + '</body></html>';
}
$('copy').onclick = async () => {
  const text = source.value;
  if (!text) { say('Nothing to copy.'); return; }
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([text], {type:'text/plain'}),
        'text/html': new Blob([clipboardHTML(text)], {type:'text/html'})
      })]);
      say('Copied with formatting.');
      return;
    }
  } catch {}
  try {
    await navigator.clipboard.writeText(text);
    say('Copied as plain text.');
  } catch {
    source.focus(); source.select();
    say('Text selected. Use Copy from the selection menu.');
  }
};
$('paste').onclick=async()=>{try{const text=await navigator.clipboard.readText();if(!text){say('Clipboard is empty.');return;}if(source.value&&!confirm('Replace the current text?'))return;source.value=text;if(hasDraft)currentDraft=text;say('Pasted.');}catch{source.focus();say('Use the system Paste menu in the text area.');}};
function reset(){lastGenerated='';source.value='';currentDraft='';hasDraft=false;count=0;signature='';$('instructions').value='';$('revision').value='';$('instructionPanel').hidden=true;render();say('Ready for new text.');}
$('clear').onclick=()=>{if(!source.value||confirm('Clear this text?'))reset();};$('done').onclick=()=>{if(confirm('Finish this draft and clear the editor? Copy it first if needed.'))reset();};render();
if('serviceWorker'in navigator){let refreshing=false;const controlled=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled&&!refreshing){refreshing=true;if(!source.value&&!busy&&!config.open)location.reload();else say('Update ready. Reopen the app after finishing your draft.');}});navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>{r.update().catch(()=>{});return navigator.serviceWorker.ready;}).then(()=>$('worker').textContent='Offline interface ready').catch(()=>$('worker').textContent='Offline setup unavailable');}else $('worker').textContent='Online only';

/* RewriteAI Shortcut Import */
function importShortcutText() {
  const prefix = '#import=';
  if (!location.hash.startsWith(prefix)) return;

  let text;
  try {
    text = decodeURIComponent(
      location.hash.slice(prefix.length)
    );
  } catch {
    say('Unable to import shortcut text.');
    return;
  }

  history.replaceState(
    history.state,
    '',
    location.pathname + location.search
  );

  if (!text.trim()) return;

  if (busy) {
    say('Finish the current request before importing.');
    return;
  }

  if (text.length > 20000) {
    say('Imported text is too long.');
    return;
  }

  if (source.value && source.value !== text &&
      !confirm('Replace the current text?')) return;

  reset();
  source.value = text;
  say('Text imported from clipboard.');
}

window.addEventListener('hashchange', importShortcutText);
importShortcutText();

const md=$('memoryDialog'); let editId=null, snapshot=null, memBusy=false;
const ms=t=>$('memoryStatus').textContent=t;
async function memCall(payload){
  if(!token)throw Error('Set your access token first.');
  const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(120000)});
  const d=await r.json();if(!r.ok||!d.success)throw Error(d.error||'Memory request failed');return d;
}
function button(label,fn){const b=document.createElement('button');b.textContent=label;b.className='secondary';b.onclick=()=>memTask(fn);return b;}
async function memTask(fn){if(memBusy)return;memBusy=true;ms('Working...');try{await fn();ms('Ready.');}catch(e){ms(e.message);}finally{memBusy=false;}}
function fill(x={}){editId=x.id||null;$('memKind').value=x.kind||'style';$('memScope').value=x.scope||'all';$('memLabel').value=x.label||'';$('memContent').value=x.content||'';}
async function refreshMemory(){snapshot=await memCall({action:'memory_v21_list'});const list=$('memoryList');list.replaceChildren();const h=document.createElement('p');h.textContent='Automatic learning: '+(snapshot.learning_enabled?'on':'off');list.append(h);for(const x of snapshot.preferences){const row=document.createElement('div');row.textContent=x.preference+' | '+x.votes+' observations | '+(x.enabled?'enabled':'disabled');row.append(button(x.enabled?'Disable':'Enable',async()=>{await memCall({action:'memory_set',preference:x.preference,enabled:!x.enabled});await refreshMemory();}));list.append(row);}for(const x of snapshot.items){const row=document.createElement('div');row.className='memoryItem';const t=document.createElement('p');t.textContent=x.label+' ('+x.scope+') '+(x.enabled?'':'[disabled]')+': '+x.content;row.append(t,button('Edit',()=>fill(x)),button(x.enabled?'Disable':'Enable',async()=>{await memCall({action:'memory_v21_toggle',id:x.id,enabled:!x.enabled,confirm:true});await refreshMemory();}),button('Delete',async()=>{if(confirm('Delete this memory?')){await memCall({action:'memory_v21_delete',id:x.id,confirm:true});await refreshMemory();}}));list.append(row);} $('memHistory').textContent=snapshot.history.map(x=>x.created_at+' '+x.event+' '+x.item_id.slice(0,8)).join('\n');}
function openMemory(){if(!token){openSettings(openMemory);return;}fill();md.showModal();memTask(refreshMemory);}
$('memory').onclick=openMemory;$('memClose').onclick=()=>md.close();$('memNew').onclick=()=>fill();
$('memSave').onclick=()=>memTask(async()=>{const item={kind:$('memKind').value,scope:$('memScope').value,label:$('memLabel').value,content:$('memContent').value};if(!confirm('Save this as reusable memory? Confirm it is accurate and nonconfidential.'))return;await memCall({action:'memory_v21_save',id:editId,item,confirm:true});fill();await refreshMemory();});
$('memExport').onclick=()=>memTask(async()=>{await refreshMemory();const u=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='rewriteai-memory.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});
$('learn').onclick=()=>{if(!lastGenerated||lastGenerated===source.value){say('Manually edit the generated draft first.');return;}if(!confirm('Send both drafts for one additional AI analysis request? Do not use confidential correspondence. Suggestions require your approval.'))return;const before=lastGenerated,after=source.value;md.showModal();memTask(async()=>{await refreshMemory();const d=await memCall({action:'memory_analyze',before,after,confirm:true});if(!d.items.length){ms('No reusable changes found.');return;}for(const x of d.items){if(confirm('Save suggested preference?\n'+x.scope+': '+x.content)){await memCall({action:'memory_v21_save',item:x,confirm:true});}}await refreshMemory();});};
