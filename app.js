'use strict';
(()=>{const welcome=document.getElementById('welcomeScreen'),main=document.querySelector('main'),enter=document.getElementById('welcomeEnter'),open=document.getElementById('welcomeOpen');enter.addEventListener('click',()=>{welcome.hidden=true;main.inert=false;open.focus({preventScroll:true});});open.addEventListener('click',()=>{main.inert=true;welcome.hidden=false;enter.focus({preventScroll:true});});})();
const $=id=>document.getElementById(id);
const source=$('source'), status=$('status'), config=$('config');
const endpoint='https://rewriteai-backend.ptrjankovic.workers.dev/';
const key='rewriteai-access-v1';
const modelKey='rewriteai-writing-model-v1';
const modelLabels={'gpt-6.2-sol':'GPT-6.2 Sol','gpt-6.3-astra':'GPT-6.3 Astra'};
let writingModel='gpt-6.2-sol';
try{const saved=localStorage.getItem(modelKey);if(Object.hasOwn(modelLabels,saved))writingModel=saved;}catch{}
function lengthPayload(){return {writing_length:$('writingLength').value,word_limit:Number($('wordLimit').value)};}
$('writingLength').onchange=()=>{$('wordLimit').hidden=$('writingLength').value!=='custom';};
function showModel(){ $('selectedModel').textContent=modelLabels[writingModel]; }
showModel();
let lastGenerated='', revisionPair=null;
let token='', remembered=false, busy=false, hasDraft=false, currentDraft='', count=0, signature='', pending=null;
try{token=localStorage.getItem(key)||'';remembered=!!token;}catch{}
const say=t=>status.textContent=t;
function render(){ $('initial').hidden=hasDraft; $('draftActions').hidden=!hasDraft; $('editorLabel').textContent=hasDraft?'Current draft':'Your text'; }
function openSettings(next=null){pending=next;$('token').value=token;$('remember').checked=remembered;$('signature').value=signature;$('writingModel').value=writingModel;$('configError').textContent='';config.showModal();}
$('settings').onclick=()=>openSettings();
$('closeSettings').onclick=()=>{pending=null;config.close();};
config.addEventListener('cancel',()=>{pending=null;});
$('configForm').onsubmit=e=>{e.preventDefault();const t=$('token').value.trim();if(!/^[a-f0-9]{64}$/i.test(t)){ $('configError').textContent='Enter the 64-character application access token.';return;}token=t;remembered=$('remember').checked;signature=$('signature').value.trim();const chosen=$('writingModel').value;if(Object.hasOwn(modelLabels,chosen)){writingModel=chosen;try{localStorage.setItem(modelKey,writingModel);}catch{}showModel();}try{if(remembered)localStorage.setItem(key,token);else localStorage.removeItem(key);}catch{remembered=false;say('Token saved for this session only.');}const next=pending;pending=null;config.close();if(next)next();};
$('forget').onclick=()=>{token='';remembered=false;try{localStorage.removeItem(key);}catch{}$('token').value='';$('remember').checked=false;pending=null;config.close();say('Access token forgotten.');};
// Read structured API errors and Cloudflare's non-JSON error pages safely.
function readableFailure(status,d={},raw='',fallback='Request failed') {
 const code=d?.code||'';const upstream=d?.openai_status;
 if(['insufficient_quota','billing_hard_limit_reached','billing_not_active','usage_limit_reached'].includes(code))return 'Your OpenAI API credit or spending allowance is exhausted. Check API billing and spending limits.';
 if(/Worker exceeded CPU time limit|Worker exceeded resource limits|Error\s*1102/i.test(raw))return 'The backend exceeded its processing allowance. Try a shorter request or retry later.';
 if(upstream===429||status===429)return code==='rate_limit_exceeded'?'The AI service is temporarily rate limited. Wait briefly before retrying.':'A usage limit was reached. Check API credits and rate limits before retrying.';
 if(d?.error)return d.error;
 if(status===401)return 'Your application access token was rejected. Check Settings.';
 if([502,503,504].includes(status))return 'The server is temporarily unavailable. Try again later.';
 return fallback+'. Please try again or check your settings.';
}
function readableException(e){if(e?.name==='AbortError'||e?.name==='TimeoutError')return 'The request timed out. Try again when ready.';if(e instanceof TypeError&&/fetch|network|load failed/i.test(e.message))return 'Could not connect to the server. Check your internet connection and try again.';return e?.message||'The request could not be completed.';}
async function readAPIResponse(r, fallback='Request failed') {
 const raw=await r.text();let d;try{d=JSON.parse(raw);}catch{throw Error(readableFailure(r.status,{},raw,fallback));}
 if(!r.ok||!d?.success)throw Error(readableFailure(r.status,d,raw,fallback));return d;
}
// Retry only idempotent, read-only library/memory requests. Never replay paid AI calls or writes.
async function readOnlyRetry(payload, send) {
  const safe=['memory_v21_list','memory_list','library_list','library_get'].includes(payload.action);
  let r=await send();
  if(safe&&[502,503,504].includes(r.status)) {
    try { await r.body?.cancel(); } catch {}
    await new Promise(resolve=>setTimeout(resolve,1500));
    r=await send();
  }
  return r;
}
function lock(value){busy=value;for(const el of document.querySelectorAll('main button, main textarea, main select, main input')){if(el.closest('dialog'))continue;if(el.tagName==='TEXTAREA')el.readOnly=value;else el.disabled=value;}}
source.addEventListener('input',()=>{if(hasDraft)currentDraft=source.value;});
async function run(action){if(busy)return;const text=source.value;if(!text.trim()){say('Enter or paste text first.');source.focus();return;}if(text.length>20000){say('Text is too long.');return;}let instructions=action==='answer'?$('instructions').value.trim():action==='revise'?$('revision').value.trim():'';if(action==='answer'&&!instructions)instructions='Answer this.';if(action==='revise'&&!instructions){say('Enter your instructions first.');return;}if(!token){openSettings(()=>run(action));return;}if(action==='revise')currentDraft=text;lock(true);const research=await researchPayload({request:instructions||text,context:instructions?text.slice(0,8000):''});if(!research){lock(false);return;}const payload={...research,...lengthPayload(),action,model:writingModel,text:action==='revise'?currentDraft:text};if(action==='answer'||action==='revise'){payload.instructions=instructions;if(signature){if(action==='revise')payload.signature_override=signature;payload.instructions+='\nExplicit signature for this message: sign as '+signature;}}lock(true);say(action==='compose'?'Composing...':action==='rewrite'?'Rewriting...':action==='answer'?'Generating reply...':'Revising current draft...');const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),(research.research_mode==='off'?210000:450000));try{const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...payload,temporary_documents:temporaryDocuments}),cache:'no-store',signal:controller.signal});if(r.status===401){token='';remembered=false;try{localStorage.removeItem(key);}catch{}throw Error('Access token rejected. Try again.');}const d=await readAPIResponse(r);if(typeof d.text!=='string'||!d.text.trim()||/[\u2013\u2014]/u.test(d.text))throw Error('Result failed validation.');showReferences(d);revisionPair=action==='revise'?{before:text,after:d.text,instruction:instructions}:null;lastGenerated=d.text;currentDraft=d.text;source.value=currentDraft;hasDraft=true;if(action==='revise')count++;else count=0;$('instructionPanel').hidden=true;$('instructions').value='';$('revision').value='';render();say(action==='revise'?`Revision ${count} complete.`:action==='answer'?'Answer complete.':action==='compose'?'Composition complete.':'Rewrite complete.');if(typeof d.model==='string'&&d.model)say(status.textContent+' Model: '+(modelLabels[d.model]||d.model)+' | '+(d.word_count??d.text.trim().split(/\s+/).length)+' words'+(d.length_warning?' | '+d.length_warning:''));}catch(e){say(e.name==='AbortError'?'Request timed out. Try again.':readableException(e));}finally{clearTimeout(timer);lock(false);}}
$('compose').onclick=()=>run('compose');$('rewrite').onclick=()=>run('rewrite');$('answer').onclick=()=>{$('instructionPanel').hidden=false;$('instructions').focus();queueKeyboardAlignment();};$('generate').onclick=()=>run('answer');$('cancel').onclick=()=>{$('instructionPanel').hidden=true;};$('revise').onclick=()=>run('revise');
function clipboardHTML(text) {
  const escape = value => value.replace(/&/g, '&amp;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<html><body>' + text.replace(/\r\n?/g, '\n')
    .split('\n').map(line => '<p style="margin:0;">' +
      (line ? escape(line) : '<br>') + '</p>').join('') + '</body></html>';
}
const isIPhone = /iPhone|iPod/i.test(navigator.userAgent);
const swipeHint = 'Copied. Swipe right along the bottom edge to return to your previous app.';
if (isIPhone) $('copy').textContent = 'Copy & Swipe';
$('copy').onclick = async () => {
  const text = source.value;
  if (!text) { say('Nothing to copy.'); return; }
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([text], {type:'text/plain'}),
        'text/html': new Blob([clipboardHTML(text)], {type:'text/html'})
      })]);
      say(isIPhone ? swipeHint : 'Copied with formatting.');
      return;
    }
  } catch {}
  try {
    await navigator.clipboard.writeText(text);
    say(isIPhone ? swipeHint : 'Copied as plain text.');
  } catch {
    source.focus(); source.select();
    say('Text selected. Use Copy from the selection menu.');
  }
};
async function shareDraft() {
  if (busy) return;
  const text = source.value;
  if (!text.trim()) { say('Nothing to share.'); return; }
  const data = {text};
  try {
    if (typeof navigator.share !== 'function' ||
        (typeof navigator.canShare === 'function' && !navigator.canShare(data))) {
      say('Sharing is unavailable here. Use Copy instead.');
      return;
    }
    await navigator.share(data);
    say('Share request completed. Your draft is still here.');
  } catch (error) {
    say(error.name === 'AbortError' ? 'Sharing canceled. Your draft is still here.' : 'Unable to share. Use Copy instead.');
  }
}
$('share').onclick = shareDraft;
$('paste').onclick=async()=>{try{const text=await navigator.clipboard.readText();if(!text){say('Clipboard is empty.');return;}if(source.value&&!confirm('Replace the current text?'))return;showReferences({});source.value=text;if(hasDraft)currentDraft=text;say('Pasted.');}catch{source.focus();say('Use the system Paste menu in the text area.');}};
function reset(){showReferences({});lastGenerated='';revisionPair=null;source.value='';currentDraft='';hasDraft=false;count=0;$('instructions').value='';$('revision').value='';$('instructionPanel').hidden=true;render();say('Ready for new text.');}
$('clear').onclick=()=>{if(busy)return;if(source.value&&!confirm('Clear this text?'))return;source.value='';if(hasDraft)currentDraft='';say('Text cleared.');};$('done').onclick=()=>{if(confirm('Finish this draft and clear the editor? Copy it first if needed.'))reset();};render();
function updateConnectionStatus(){ $('worker').textContent=navigator.onLine===false?'Offline · reconnect to use AI':'Internet connection available'; }
updateConnectionStatus();window.addEventListener('online',updateConnectionStatus);window.addEventListener('offline',updateConnectionStatus);
if('serviceWorker'in navigator){let refreshing=false;const controlled=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(controlled&&!refreshing){refreshing=true;if(!source.value&&!busy&&$('shortcutBanner').hidden&&!config.open&&!thinkingOpen&&!thinkTurns.length&&!$('thinkInput').value)location.reload();else say('Update ready. Save your discussion or finish your draft before reopening the app.');}});navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>{r.update().catch(()=>{});return navigator.serviceWorker.ready;}).catch(()=>{});}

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



const md=$('memoryDialog'); let editId=null, snapshot=null, memBusy=false;
const ms=t=>$('memoryStatus').textContent=t;
async function memCall(payload){
  if(!token)throw Error('Set your access token first.');
  const r=await readOnlyRetry(payload,()=>fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(120000)}));
  return readAPIResponse(r,'Memory request failed');
}
function button(label,fn){const b=document.createElement('button');b.textContent=label;b.className='secondary';b.onclick=()=>memTask(fn);return b;}
async function memTask(fn){if(memBusy)return;memBusy=true;ms('Working...');try{await fn();if($('memoryStatus').textContent==='Working...')ms('Ready.');}catch(e){ms(readableException(e));}finally{memBusy=false;}}
function fill(x={}){editId=x.id||null;$('memKind').value=x.kind||'style';$('memScope').value=x.scope||'all';$('memLabel').value=x.label||'';$('memContent').value=x.content||'';}
function renderMemory(){
 if(!snapshot)return;
 $('memorySummary').textContent='Basic preference learning: '+(snapshot.learning_enabled?'on':'off');
 $('continuousMode').value=snapshot.continuous_mode||'off';
 const list=$('memoryList'), q=$('memSearch').value.trim().toLowerCase();
 const opened=new Set([...list.querySelectorAll('details[data-group][open]')].map(x=>x.dataset.group));
 list.replaceChildren();
 function group(name,items,render){const d=document.createElement('details');d.dataset.group=name;d.open=Boolean(q)||opened.has(name);const title=document.createElement('summary');title.textContent=name+' ('+items.length+')';d.append(title);for(const x of items)d.append(render(x));list.append(d);}
 const match=x=>!q||x.toLowerCase().includes(q);
 const audit=document.createElement('div');audit.append(button('Review overlapping memories',async()=>{if(!confirm('Send enabled reusable memories for AI review? One extra API request. No changes without approval.'))return;const d=await memCall({action:'memory_v21_audit',confirm:true});audit.replaceChildren();if(!d.proposals.length)audit.textContent='No overlaps suggested.';for(const x of d.proposals){const row=document.createElement('div');row.className='memoryItem';const heading=document.createElement('h3');heading.textContent=x.item.label;const reason=document.createElement('p');reason.textContent=x.reason;const originals=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Original memories ('+x.originals.length+')';originals.append(summary);for(const y of x.originals){const p=document.createElement('p');p.textContent=y.label+': '+y.content;originals.append(p);}const label=document.createElement('label');label.textContent='Proposed replacement';const editor=document.createElement('textarea');editor.rows=6;editor.maxLength=600;editor.value=x.item.content;label.append(editor);row.append(heading,reason,originals,label,button('Approve consolidation',async()=>{const content=editor.value.trim();if(!content||!confirm('Replace first memory and disable the other originals?'))return;await memCall({action:'memory_v21_merge',originals:x.originals,item:{...x.item,content},confirm:true});await refreshMemory();}));audit.append(row);}}));list.append(audit);
 const quota=document.createElement('p');quota.textContent='Automatic learning today (UTC): '+(snapshot.quota_today||0)+' · Manual learning: '+(snapshot.manual_quota_today??'Unavailable')+' / 20';list.append(quota);
 group('Learning activity',snapshot.activity||[],x=>{const row=document.createElement('p');row.className='memoryItem';const title=document.createElement('strong');const labels={'suggestion added':'New suggestion awaiting review','no new suggestion':'No new reusable preference identified','not eligible':'Skipped by automatic learning rules (older entry)', 'essential: no explicit preference':'Essential mode: no explicit preference detected','balanced: short input without explicit preference':'Balanced mode: short input without explicit preference','daily limit reached':'Automatic daily allowance reached','manual limit reached':'Manual daily allowance reached','review queue full':'Review queue full','analysis failed':'Learning analysis failed','invalid analysis':'Analysis returned an unreadable result'};title.textContent=labels[x.status]||x.status;const detail=document.createElement('p');detail.className='hint';detail.textContent=(x.source==='manual edits'?'Manual learning': 'Automatic learning · '+({think:'Explore',think_draft:'Explore draft'}[x.source]||x.source))+' · '+x.created_at+' UTC';row.append(title,detail);return row;});

 group('Pending learning review',(snapshot.suggestions||[]).filter(x=>match(x.label+' '+x.content)),x=>{const row=document.createElement('details');row.className='memoryItem';const title=document.createElement('summary');title.textContent=x.label+' ('+x.source+')';const t=document.createElement('p');t.textContent=x.content;row.append(title,t,button('Approve',async()=>{if(confirm('Confirm this is accurate and nonconfidential?')){await memCall({action:'memory_v21_review',id:x.id,decision:'approve',confirm:true});await refreshMemory();}}),button('Edit and approve',async()=>{const label=await askText('Memory title',x.label,100);if(label===null)return;const content=await askText('Reusable information',x.content,600);if(content===null||!confirm('Confirm this is accurate and nonconfidential?'))return;await memCall({action:'memory_v21_review',id:x.id,decision:'approve',item:{kind:x.kind,scope:x.scope,label,content},confirm:true});await refreshMemory();}),button('Dismiss',async()=>{await memCall({action:'memory_v21_review',id:x.id,decision:'dismiss',confirm:true});await refreshMemory();}));return row;});
 group('Automatic preferences',snapshot.preferences.filter(x=>match(x.preference)),x=>{const row=document.createElement('div');row.className='memoryItem';row.textContent=x.preference+' | '+x.votes+' observations | '+(x.enabled?(x.votes>=3?'active':'learning'):'disabled');row.append(button(x.enabled?'Disable':'Enable',async()=>{await memCall({action:'memory_set',preference:x.preference,enabled:!x.enabled});await refreshMemory();}));return row;});
 function item(x){const row=document.createElement('details');row.className='memoryItem';const title=document.createElement('summary');title.textContent=x.label+' ('+x.scope+')'+(x.enabled?'':' [disabled]');const t=document.createElement('p');t.textContent=x.content;row.append(title,t,button('Edit',()=>{fill(x);$('memEditor').open=true;$('memEditor').scrollIntoView({block:'start'});}),button(x.enabled?'Disable':'Enable',async()=>{await memCall({action:'memory_v21_toggle',id:x.id,enabled:!x.enabled,confirm:true});await refreshMemory();}),button('Delete',async()=>{if(confirm('Delete this memory?')){await memCall({action:'memory_v21_delete',id:x.id,confirm:true});await refreshMemory();}}));return row;}
 for(const [kind,name] of [['style','Writing style'],['fact','Professional knowledge']])group(name,snapshot.items.filter(x=>x.kind===kind&&match(x.label+' '+x.scope+' '+x.content)),item);
 $('memHistory').textContent=snapshot.history.map(x=>x.created_at+' '+x.event+' '+(snapshot.items.find(i=>i.id===x.item_id)?.label||x.item_id.slice(0,8))).join('\n');
}
async function refreshMemory(){snapshot=await memCall({action:'memory_v21_list'});renderMemory();}
$('memSearch').oninput=renderMemory;
$('continuousMode').onchange=()=>memTask(async()=>{const mode=$('continuousMode').value;if(mode!=='off'&&!confirm('Enable extra AI analysis of eligible user input across writing and Explore? Do not use confidential material. Suggestions require approval; extra API charges apply.')){renderMemory();return;}await memCall({action:'memory_v21_learning_mode',mode,confirm:true});await refreshMemory();});
$('memAdd').onclick=()=>{fill();$('memEditor').open=true;$('memLabel').focus();};
function openMemory(){if(!token){openSettings(openMemory);return;}fill();$('memEditor').open=false;$('memSearch').value='';$('memoryList').replaceChildren();md.showModal();md.scrollTop=0;memTask(refreshMemory);}
$('memory').onclick=openMemory;$('memClose').onclick=()=>md.close();$('memNew').onclick=()=>fill();
$('memSave').onclick=()=>memTask(async()=>{const item={kind:$('memKind').value,scope:$('memScope').value,label:$('memLabel').value,content:$('memContent').value};if(!confirm('Save this as reusable memory? Confirm it is accurate and nonconfidential.'))return;await memCall({action:'memory_v21_save',id:editId,item,confirm:true});fill();$('memEditor').open=false;await refreshMemory();});
$('memExport').onclick=()=>memTask(async()=>{await refreshMemory();const u=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='adaptiva-memory.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});
const learnDialog=$('learnDialog');
$('learnClose').onclick=()=>learnDialog.close();
learnDialog.addEventListener('cancel',e=>{if(memBusy)e.preventDefault();});
$('learn').onclick=()=>{
 if(busy||memBusy)return;
 const pair=lastGenerated&&source.value!==lastGenerated?{before:lastGenerated,after:source.value,instruction:''}:revisionPair&&revisionPair.after===source.value?revisionPair:null;
 if(!pair||!pair.after.trim()||pair.before===pair.after){say('Edit the draft directly or use Revise first, then select Learn from my edits.');return;}
 const status=$('learnStatus'), results=$('learnResults'), start=$('learnStart'), close=$('learnClose');
 results.replaceChildren();status.textContent='Compare your drafts to identify reusable writing preferences. One extra AI request. Do not use confidential correspondence. Nothing becomes active memory without approval.';start.hidden=false;close.textContent='Cancel';learnDialog.showModal();
 start.onclick=async()=>{
 if(memBusy)return;memBusy=true;start.hidden=true;close.disabled=true;status.textContent='Analyzing your edits…';
 try{
 const d=await memCall({action:'memory_analyze',...pair,confirm:true});
 status.textContent=d.status==='manual limit reached'?'Manual learning allowance reached (20 per UTC day).':d.status==='review queue full'?'Review existing suggestions in Memory first.':d.items.length?'Review the new writing preferences below.':'No new reusable preference identified. It may already be recorded or specific to this draft.';
 for(const x of d.items){
 const card=document.createElement('div');card.className='learn-card';
 const title=document.createElement('input');title.value=x.label;title.maxLength=100;title.setAttribute('aria-label','Preference title');
 const content=document.createElement('textarea');content.value=x.content;content.maxLength=600;content.rows=4;content.setAttribute('aria-label','Preference content');
 const scope=document.createElement('p');scope.className='hint';scope.textContent='Context: '+x.scope+' · Writing preference';
 const feedback=document.createElement('p');feedback.setAttribute('role','status');
 const actions=document.createElement('div');actions.className='row';
 for(const [label,decision] of [['Approve','approve'],['Dismiss','dismiss']]){const btn=document.createElement('button');btn.textContent=label;btn.className=decision==='dismiss'?'secondary':'';btn.onclick=async()=>{if(memBusy)return;if(decision==='approve'&&(!title.value.trim()||!content.value.trim())){feedback.textContent='Enter a title and preference first.';return;}memBusy=true;close.disabled=true;for(const el of actions.children)el.disabled=true;try{await memCall({action:'memory_v21_review',id:x.id,decision,confirm:true,...(decision==='approve'?{item:{kind:x.kind,scope:x.scope,label:title.value.trim(),content:content.value.trim()}}:{})});title.disabled=true;content.disabled=true;actions.remove();feedback.textContent=decision==='approve'?'Approved and saved to Memory.':'Dismissed.';}catch(e){feedback.textContent=readableException(e);for(const el of actions.children)el.disabled=false;}finally{memBusy=false;close.disabled=false;}};actions.append(btn);}
 card.append(scope,title,content,actions,feedback);results.append(card);
 }
 if(d.items.length||d.status==='no new suggestion')revisionPair=null;
 }catch(e){status.textContent=readableException(e)+' Check Memory before retrying in case suggestions were saved.';}finally{memBusy=false;close.disabled=false;close.textContent='Done';}
 };
};

// Local microphone level history; no additional network requests.
const micContents=new Map([...document.querySelectorAll('button.mic')].map(b=>[b,b.innerHTML]));
function restoreMic(b){b.innerHTML=micContents.get(b)||'Dictate';}
function recordingDisplay(button, context, stream) {
  const panel=document.createElement('div'); panel.className='recording-panel';
  const title=document.createElement('div'); title.className='recording-title'; title.setAttribute('role','status'); title.textContent='Listening';
  const clock=document.createElement('span'); clock.textContent='00:00';
  const bars=document.createElement('div'); bars.className='recording-bars'; bars.setAttribute('aria-hidden','true');
  const levels=Array(36).fill(3); const nodes=levels.map(()=>{const n=document.createElement('span');bars.append(n);return n;});
  const head=document.createElement('div');head.className='recording-head';head.append(title,clock);panel.append(head,bars);
  const anchor=button.parentElement.classList.contains('row')?button.parentElement:button; anchor.after(panel);
  let analyser, input, frame=0, ended=false, last=0; const start=performance.now();
  try { if(context){analyser=context.createAnalyser();analyser.fftSize=1024;input=context.createMediaStreamSource(stream);input.connect(analyser);} } catch { analyser=null; }
  const data=analyser?new Float32Array(analyser.fftSize):null;
  function tick(now){if(ended)return;const sec=Math.floor((now-start)/1000);clock.textContent=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
    if(now-last>=45){last=now;let rms=0;if(analyser&&context.state==='running'){analyser.getFloatTimeDomainData(data);for(const v of data)rms+=v*v;rms=Math.sqrt(rms/data.length);}
      levels.shift();levels.push(rms<0.012?3:Math.min(48,3+Math.sqrt(rms)*95));nodes.forEach((n,i)=>n.style.height=levels[i]+'px');}
    frame=requestAnimationFrame(tick);}
  if(!analyser)title.textContent='Recording (level unavailable)';
  frame=requestAnimationFrame(tick);
  return {processing(){ended=true;cancelAnimationFrame(frame);try{input?.disconnect();analyser?.disconnect();}catch{}title.textContent='Transcribing...';bars.hidden=true;panel.classList.add('processing');},remove(){ended=true;cancelAnimationFrame(frame);try{input?.disconnect();analyser?.disconnect();}catch{}panel.remove();}};
}

// Explicit tap-to-record, tap-to-stop. No audio persistence or automatic submission.
let recording = null;
for (const b of document.querySelectorAll('.mic')) b.onclick = async () => {
  if (recording) { if (recording.button === b && recording.rec.state === 'recording') recording.rec.stop(); return; }
  if (busy) return;
  if (!token) { openSettings(); say('Save access settings, then tap Dictate again.'); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { say('Recording unavailable in this browser. Use keyboard dictation.'); return; }
  let stream, timer, audioContext, display;
  const closeAudio=()=>{if(audioContext&&audioContext.state!=='closed')audioContext.close().catch(()=>{});};
  try {
    lock(true); say('Requesting microphone permission...');
    try { const Audio=window.AudioContext||window.webkitAudioContext; if(Audio){audioContext=new Audio();audioContext.resume().catch(()=>{});} } catch {}
    stream = await navigator.mediaDevices.getUserMedia({audio:true});
    const mime = ['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(x=>MediaRecorder.isTypeSupported(x));
    const rec = new MediaRecorder(stream,mime?{mimeType:mime}:{}), chunks=[];
    const target=$(b.dataset.target);
    recording={rec,button:b}; b.disabled=false; b.textContent='Stop recording'; b.classList.add('is-recording');
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    rec.onerror=()=>{if(rec.state!=='inactive')rec.stop();};
    rec.onstop=async()=>{
      clearTimeout(timer); display?.processing(); closeAudio(); stream.getTracks().forEach(t=>t.stop()); b.disabled=true; restoreMic(b); b.classList.remove('is-recording');
      try {
        const blob=new Blob(chunks,{type:rec.mimeType||chunks[0]?.type||'audio/mp4'});
        if(!blob.size||blob.size>12*1024*1024)throw Error('Empty or oversized recording.');
        say('Transcribing...');
        const r=await fetch(endpoint+'transcribe',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':blob.type},body:blob,cache:'no-store',signal:AbortSignal.timeout(120000)});
        const d=await readAPIResponse(r,'Transcription failed');
        const next=target.value+(target.value?'\n':'')+d.text;
        if(next.length>(target.maxLength>0?target.maxLength:20000))throw Error('Transcript exceeds field limit. Shorten existing text and record again.');
        target.value=next;target.dispatchEvent(new Event('input'));say('Transcription ready. Review before generating.');
      }catch(e){say(readableException(e));}finally{display?.remove();recording=null;lock(false);}
    };
    rec.start();display=recordingDisplay(b,audioContext,stream);timer=setTimeout(()=>{if(rec.state==='recording')rec.stop();},180000);say('Recording. Tap Stop when finished (3 minute limit).');
  }catch(e){clearTimeout(timer);display?.remove();closeAudio();b.classList.remove('is-recording');stream?.getTracks().forEach(t=>t.stop());recording=null;restoreMic(b);lock(false);say(e.message||'Microphone unavailable.');}
};

// Think workspace: ephemeral conversation, no automatic memory writes.
let thinkTurns=[], thinkingOpen=false;
function showThink(on){thinkingOpen=on; $('thinkPanel').hidden=!on; $('researchResults').classList.toggle('writing-references-inactive',on); for(const el of [$('writingEditor'),$('editorLabel'),$('initial'),$('instructionPanel'),$('draftActions')]) el.hidden=on; if(!on){render();$('instructionPanel').hidden=true;} }
// Limited Markdown renderer. All model text is untrusted; never insert HTML.
function safeWebURL(value){
  try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
function webLink(url,label){const href=safeWebURL(url);if(!href)return null;const a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=label||new URL(href).hostname;return a;}
function inlineMd(el,s){
  const pattern=/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|<https?:\/\/[^\s>]+>)/gi;
  for(const part of s.split(pattern)){
    if(part.startsWith('**')&&part.endsWith('**')){const b=document.createElement('strong');inlineMd(b,part.slice(2,-2));el.append(b);}
    else if(part.startsWith('`')&&part.endsWith('`')){const b=document.createElement('code');b.textContent=part.slice(1,-1);el.append(b);}
    else {const m=part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/i)||part.match(/^<(https?:\/\/[^\s>]+)>$/i);const a=m&&webLink(m[2]||m[1],m[2]?m[1]:null);el.append(a||document.createTextNode(part));}
  }
}
function renderMd(root,content){
  const lines=String(content||'').split(/\r?\n/);let list=null;
  const cells=x=>x.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());
  const separator=x=>x.includes('|')&&cells(x).every(c=>/^:?-{3,}:?$/.test(c));
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();if(!line){list=null;continue;}
    if(/^```/.test(line)){list=null;const code=[];while(i+1<lines.length&&!/^\s*```/.test(lines[i+1]))code.push(lines[++i]);if(i+1<lines.length)i++;const pre=document.createElement('pre');const c=document.createElement('code');c.textContent=code.join('\n');pre.append(c);root.append(pre);continue;}
    if(/^([-*_])\1{2,}$/.test(line)){list=null;root.append(document.createElement('hr'));continue;}
    const h=line.match(/^(#{1,6})\s+(.*)$/),li=line.match(/^([-*]|\d+\.)\s+(.*)$/);
    if(li){const tag=/^\d/.test(li[1])?'ol':'ul';if(!list||list.tagName.toLowerCase()!==tag){list=document.createElement(tag);root.append(list);}const item=document.createElement('li');inlineMd(item,li[2]);list.append(item);continue;}
    list=null;
    if(line.includes('|')&&i+1<lines.length&&separator(lines[i+1])&&cells(line).length===cells(lines[i+1]).length){
      const wrap=document.createElement('div');wrap.className='thinkTable';wrap.tabIndex=0;wrap.setAttribute('aria-label','Scrollable table');const table=document.createElement('table'),head=document.createElement('thead'),body=document.createElement('tbody'),width=cells(line).length;
      const row=(parent,x,tag)=>{const tr=document.createElement('tr');for(const c of cells(x)){const td=document.createElement(tag);if(tag==='th')td.scope='col';inlineMd(td,c);tr.append(td);}parent.append(tr);};
      row(head,line,'th');i++;while(i+1<lines.length&&lines[i+1].includes('|')&&cells(lines[i+1]).length===width&&!separator(lines[i+1]))row(body,lines[++i],'td');table.append(head,body);wrap.append(table);root.append(wrap);continue;
    }
    const e=document.createElement(h?'h'+Math.min(6,h[1].length+2):line.startsWith('> ')?'blockquote':'p');inlineMd(e,h?h[2]:line.replace(/^> /,''));root.append(e);
  }
}
// Evidence is associated with its own response in the current session, not persisted.
const turnEvidence=new WeakMap();
function drawThink(){const root=$('thinkThread');root.replaceChildren();for(const t of thinkTurns){const box=document.createElement('article');box.className='thinkTurn';const title=document.createElement('strong');title.textContent=t.role==='user'?'You':'Advisor';const text=document.createElement('div');if(t.role==='assistant')renderMd(text,t.content);else text.textContent=t.content;box.append(title,text);if(t.role==='assistant'){const copy=document.createElement('button');copy.className='secondary';copy.textContent=isIPhone?'Copy & Swipe':'Copy response';copy.onclick=async()=>{try{await navigator.clipboard.writeText(t.content);copy.textContent='Copied';if(isIPhone)$('thinkStatus').textContent=swipeHint;}catch{copy.textContent='Copy unavailable';}};box.append(copy);const evidence=turnEvidence.get(t);if(evidence){const refs=document.createElement('div');renderReferences(refs,evidence);if(refs.childElementCount)box.append(refs);}}root.append(box);}}
$('thinkOpen').onclick=()=>{showThink(true);drawThink();$('thinkInput').focus();queueKeyboardAlignment();};
$('thinkClose').onclick=()=>{if(busy)return;if((thinkTurns.length||$('thinkInput').value.trim())&&!confirm('Close and discard this discussion and any unsent message? Save or export first if needed.'))return;thinkTurns=[];$('thinkInput').value='';$('thinkRetry').hidden=true;showThink(false);};
$('thinkNew').onclick=()=>{if(busy)return;if((thinkTurns.length||$('thinkInput').value.trim())&&!confirm('Discard this discussion and any unsent message? Save or export first if needed.'))return;thinkTurns=[];$('thinkInput').value='';$('thinkRetry').hidden=true;drawThink();};
let thinkController=null, retryDraft=false;
const thinkSay=t=>{$('thinkStatus').textContent=t;say($('thinkPanel').hidden?t:'');};
$('thinkStop').onclick=()=>thinkController?.abort();
$('thinkRetry').onclick=()=>thinkRequest(retryDraft);
async function thinkRequest(draft){if(busy)return;const input=$('thinkInput').value.trim();if(!input){thinkSay('Enter your thoughts first.');return;}if(!token){openSettings(()=>thinkRequest(draft));return;}const turns=[...thinkTurns,{role:'user',content:input}];if(turns.length>201||turns.reduce((n,t)=>n+t.content.length,0)>900000){thinkSay('Discussion limit reached. Start a new discussion with a summary.');return;}if(draft&&source.value&&!confirm('Replace the writing field with the new draft?'))return;lock(true);const research=await researchPayload({request:input,context:thinkTurns.slice(-4).map(t=>t.role+': '+t.content.slice(0,2000)).join('\n').slice(0,8000)});if(!research){lock(false);return;}retryDraft=draft;const stop=$('thinkStop'),retry=$('thinkRetry');retry.hidden=true;stop.hidden=false;stop.disabled=false;const controller=new AbortController();thinkController=controller;const start=Date.now();let timedOut=false;const tick=()=>{const sec=Math.floor((Date.now()-start)/1000);thinkSay((draft?'Preparing draft':'Thinking')+'... '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'));};tick();const interval=setInterval(tick,1000);const timer=setTimeout(()=>{timedOut=true;controller.abort();},draft?900000:1500000);try{const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...research,...lengthPayload(),action:draft?'think_draft':'think',model:$('thinkModel').value,effort:$('thinkEffort').value,depth:$('thinkDepth').value,turns,temporary_documents:temporaryDocuments}),cache:'no-store',signal:controller.signal});const d=await readAPIResponse(r,'Discussion request failed');if(typeof d.text!=='string'||!d.text.trim())throw Error('Discussion returned no text.');if(draft){showReferences(d);revisionPair=null;lastGenerated=currentDraft=source.value=d.text;hasDraft=true;count=0;$('revision').value='';$('instructions').value='';showThink(false);}else{const reply={role:'assistant',content:d.text};showReferences(d,reply);thinkTurns=[...turns,reply];drawThink();}$('thinkInput').value='';thinkSay('Complete. Model: '+(modelLabels[d.model]||d.model||'unknown')+' | '+(d.word_count??d.text.trim().split(/\s+/).length)+' words'+(d.length_warning?' | '+d.length_warning:''));}catch(e){thinkSay(timedOut?'Request timed out. Your discussion is preserved.':controller.signal.aborted?'Stopped waiting. Processing may still incur charges.':readableException(e)+' Your discussion and unsent message are preserved in this open page. Use Retry when ready; another AI request may incur charges.');retry.hidden=false;}finally{clearTimeout(timer);clearInterval(interval);thinkController=null;stop.hidden=true;lock(false);}}
$('thinkSend').onclick=()=>thinkRequest(false);$('thinkDraft').onclick=()=>thinkRequest(true);

const discussionKey='rewriteai-discussions-v1';
function savedDiscussions(){try{return JSON.parse(localStorage.getItem(discussionKey)||'[]');}catch{return [];}}
function refreshSaved(){const select=$('thinkSaved');select.replaceChildren(new Option('Choose saved discussion',''));for(const item of savedDiscussions())select.add(new Option(item.title,item.id));}
$('thinkSave').onclick=async()=>{if(!thinkTurns.length&&!$('thinkInput').value.trim())return thinkSay('Nothing to save yet.');const title=await askText('Discussion title',(thinkTurns[0]?.content||$('thinkInput').value).slice(0,70),150);if(!title)return;try{const items=savedDiscussions();items.push({id:crypto.randomUUID(),title,turns:thinkTurns,input:$('thinkInput').value});localStorage.setItem(discussionKey,JSON.stringify(items));refreshSaved();thinkSay('Saved on this device.');}catch{thinkSay('Could not save locally. Export instead.');}};
$('thinkLoad').onclick=()=>{const item=savedDiscussions().find(x=>x.id===$('thinkSaved').value);if(!item)return;if((thinkTurns.length||$('thinkInput').value.trim())&&!confirm('Replace current discussion and any unsent message?'))return;thinkTurns=item.turns;$('thinkInput').value=item.input||'';$('thinkRetry').hidden=true;drawThink();thinkSay('Discussion reopened.');};
$('thinkDelete').onclick=()=>{const id=$('thinkSaved').value;if(!id||!confirm('Delete this saved discussion?'))return;try{localStorage.setItem(discussionKey,JSON.stringify(savedDiscussions().filter(x=>x.id!==id)));refreshSaved();}catch{thinkSay('Unable to delete saved discussion.');}};
$('thinkExport').onclick=()=>{const text=thinkTurns.map(t=>'## '+(t.role==='user'?'You':'Advisor')+'\n\n'+t.content).join('\n\n')+($('thinkInput').value.trim()?'\n\n## Unsent message\n\n'+$('thinkInput').value:'');const u=URL.createObjectURL(new Blob([text],{type:'text/markdown'}));const a=document.createElement('a');a.href=u;a.download='adaptiva-discussion.md';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
refreshSaved();

let temporaryDocuments=[];
$('researchMode').onchange=()=>{$('researchHint').hidden=$('researchMode').value==='off';};
async function researchPayload({request,context=''}) {
  const mode=$('researchMode').value;if(mode==='off')return {research_mode:'off'};
  say('Preparing a public search question...');if(thinkingOpen)thinkSay('Preparing a public search question...');
  const dialog=$('researchDialog'), field=$('researchQuery'), note=$('researchError');field.value='';note.textContent='';
  try {
    const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'research_prepare',mode,request:request.slice(0,20000),context:context.slice(0,8000)}),cache:'no-store',signal:AbortSignal.timeout(75000)});
    const d=await readAPIResponse(r,'Search preparation failed');field.value=d.query||'';if(!field.value)note.textContent='No safe public question was identified. Enter one yourself or continue without search.';
  } catch(e) {note.textContent=readableException(e)+' You can enter a public question yourself or continue without search.';}
  return await new Promise(resolve=>{
    let result=null;
    const finish=()=>{dialog.removeEventListener('close',finish);$('researchApprove').onclick=null;$('researchSkip').onclick=null;$('researchCancel').onclick=null;say(result?'Continuing...':'Research canceled. Your text is preserved.');if(thinkingOpen)thinkSay(result?'Continuing...':'Research canceled. Your discussion is preserved.');resolve(result);};
    dialog.addEventListener('close',finish,{once:true});
    $('researchApprove').onclick=()=>{const q=field.value.trim();if(!q||q.length>1000){note.textContent='Enter a public question of up to 1000 characters.';return;}result={research_mode:mode,research_query:q,research_confirm:true};dialog.close();};
    $('researchSkip').onclick=()=>{result={research_mode:'off'};dialog.close();};
    $('researchCancel').onclick=()=>dialog.close();
    dialog.showModal();
  });
}
// Compact, collapsed evidence panels. API annotations are collected into the source list;
// do not splice them into Markdown, which can corrupt tables and links.
function referenceDisclosure(root,label,count,fill){
  const details=document.createElement('details');details.className='reference-disclosure';
  const summary=document.createElement('summary');const title=document.createElement('span');title.textContent=label;summary.append(title);
  if(count!==null){const badge=document.createElement('span');badge.className='reference-count';badge.textContent=String(count);summary.append(badge);}
  const content=document.createElement('div');content.className='reference-content';details.append(summary,content);root.append(details);
  // Build long evidence only when opened; keep it when collapsed again.
  details.addEventListener('toggle',()=>{if(details.open&&!content.dataset.rendered){fill(content);content.dataset.rendered='1';}});
}
function renderReferences(root,d){
  root.replaceChildren();root.classList.add('response-references');
  const research=d.web_research;
  if(research){
    const parts=Array.isArray(research.parts)?research.parts:[];
    const text=parts.map(p=>typeof p?.text==='string'?p.text:'').filter(Boolean).join('\n\n')||String(research.text||'');
    const sources=new Map();
    const add=a=>{const url=safeWebURL(a?.url);if(!url)return;const title=typeof a.title==='string'&&a.title.trim()?a.title.trim():new URL(url).hostname;const existing=sources.get(url);if(!existing||existing===new URL(url).hostname)sources.set(url,title);};
    for(const a of Array.isArray(research.citations)?research.citations:[])add(a);
    for(const part of parts)for(const a of Array.isArray(part?.annotations)?part.annotations:[])if(a.type==='url_citation'||!a.type)add(a);
    if(text.trim())referenceDisclosure(root,'Live research evidence',null,content=>{const note=document.createElement('p');note.className='reference-note';note.textContent='Research findings supplied to the assistant. Check the original sources for important details.';content.append(note);renderMd(content,text);});
    if(sources.size)referenceDisclosure(root,'Online sources',sources.size,content=>{const list=document.createElement('ul');list.className='reference-links';for(const [url,title] of sources){const li=document.createElement('li');li.append(webLink(url,title));const domain=document.createElement('small');domain.textContent=new URL(url).hostname;li.append(domain);list.append(li);}content.append(list);});
  }
  const documents=[...new Set((Array.isArray(d.reference_documents)?d.reference_documents:[]).filter(x=>typeof x==='string'&&x.trim()).map(x=>x.split('|').map(y=>y.trim()).filter(Boolean).join(' · ')))];
  if(documents.length)referenceDisclosure(root,'Knowledge Library references',documents.length,content=>{const note=document.createElement('p');note.className='reference-note';note.textContent='Documents or passages supplied to the assistant, not verified citations.';content.append(note);const list=document.createElement('ul');for(const name of documents){const li=document.createElement('li');li.textContent=name;list.append(li);}content.append(list);});
  root.hidden=!root.childElementCount;
}
function showReferences(d,turn=null){if(turn){turnEvidence.set(turn,d);return;}renderReferences($('researchResults'),d);}
function tempStatus(){$('temporaryStatus').textContent=temporaryDocuments.length?'Temporary attachments: '+temporaryDocuments.map(x=>x.title).join(', '):'';$('temporaryClear').hidden=!temporaryDocuments.length;}
$('temporaryClear').onclick=()=>{temporaryDocuments=[];tempStatus();};
let importedURL='';
const ks=t=>$('knowledgeStatus').textContent=t;
async function kcall(b){const r=await readOnlyRetry(b,()=>fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(b),signal:AbortSignal.timeout(330000)}));return readAPIResponse(r,'Knowledge request failed');}
let kbusy=false;
async function ktask(fn){if(kbusy)return;kbusy=true;ks('Working...');try{await fn();ks('Ready.');}catch(e){ks(readableException(e));}finally{kbusy=false;}}
async function krefresh(){const d=await kcall({action:'library_list'});const list=$('knowledgeList');list.replaceChildren();for(const x of d.items){const row=document.createElement('details');const h=document.createElement('summary');h.textContent=x.title+' | '+x.course+' | '+x.term+(x.active?'':' [archived]');row.append(h);for(const [label,fn] of [['View',async()=>{const d=await kcall({action:'library_get',id:x.id,confirm:true});importedURL=/^https:\/\/bulletin\.iu\.edu\//.test(d.item.filename)?d.item.filename:'';$('knowledgeText').value=d.item.content;$('knowledgeTitle').value=x.title;$('knowledgeCourse').value=x.course;$('knowledgeTerm').value=x.term;}],[x.active?'Archive':'Activate',async()=>{await kcall({action:'library_toggle',id:x.id,active:!x.active,confirm:true});await krefresh();}],['Delete',async()=>{if(confirm('Delete this reference?')){await kcall({action:'library_delete',id:x.id,confirm:true});await krefresh();}}]]){const b=document.createElement('button');b.textContent=label;b.className='secondary';b.onclick=()=>ktask(fn);row.append(b);}list.append(row);}}
function openKnowledge(){if(!token){openSettings(openKnowledge);return;}$('knowledgeDialog').showModal();ktask(krefresh);}
$('knowledge').onclick=openKnowledge;$('knowledgeClose').onclick=()=>$('knowledgeDialog').close();
async function uploadKnowledgePart(f){const u=new URL(endpoint);u.pathname=u.pathname.replace(/\/$/,'')+'/knowledge-upload';u.searchParams.set('filename',f.name);return await new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('POST',u.href);x.timeout=510000;x.setRequestHeader('Authorization','Bearer '+token);x.setRequestHeader('Content-Type','application/octet-stream');x.upload.onprogress=e=>ks(e.lengthComputable?'Uploading '+Math.round(e.loaded/e.total*100)+'%':'Uploading document...');x.upload.onload=()=>ks('Upload sent. Extracting document; this may take several minutes...');x.onerror=()=>reject(Error('Upload connection failed'));x.ontimeout=()=>reject(Error('Document request timed out'));x.onload=()=>{try{let d;try{d=JSON.parse(x.responseText);}catch{throw Error(readableFailure(x.status,{},x.responseText,'Document extraction failed'));}if(x.status<200||x.status>=300||!d.success)throw Error(readableFailure(x.status,d,x.responseText,'Document extraction failed'));resolve(d);}catch(e){reject(e);}};x.send(f);});}
let pdfJob=null;
async function loadPDFLibrary(){if(window.PDFLib)return window.PDFLib;await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='./pdf-lib.min.js';script.onload=resolve;script.onerror=()=>reject(Error('PDF splitting library missing. Install pdf-lib.min.js alongside app.js.'));document.head.append(script);});if(!window.PDFLib)throw Error('PDF library unavailable');return window.PDFLib;}
// Local extraction preserves text without model output truncation.
async function loadZipLibrary(){if(window.JSZip)return window.JSZip;await new Promise((resolve,reject)=>{const e=document.createElement('script');e.src='./jszip.min.js';e.onload=resolve;e.onerror=()=>reject(Error('Install jszip.min.js alongside app.js'));document.head.append(e);});return window.JSZip;}
function xmlDoc(s){const d=new DOMParser().parseFromString(s,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('Invalid Office XML');return d;}
function indexedText(text){if(text.length>480000)throw Error('Extracted text exceeds library capacity; save separate references.');let parts=[],buf='';for(const line of text.split(/\r?\n/)){for(let i=0;i<Math.max(1,line.length);i+=10000){const piece=line.slice(i,i+10000);if(buf.length+piece.length>12000){parts.push(buf);buf='';}buf+=piece+'\n';}}if(buf.trim())parts.push(buf);return parts.map((t,i)=>'[Text section '+(i+1)+']\n'+t).join('\n\n');}
async function localDocument(f,ext){if(['txt','md','csv'].includes(ext))return indexedText(await f.text());const Z=await loadZipLibrary(),z=await Z.loadAsync(await f.arrayBuffer());const read=async n=>{const e=z.file(n);if(!e)throw Error('Missing Office document part: '+n);return xmlDoc(await e.async('string'));};const nodes=(d,n)=>Array.from(d.getElementsByTagNameNS('*',n));let out=[];if(ext==='docx'){const d=await read('word/document.xml');for(const p of nodes(d,'p')){const t=nodes(p,'t').map(x=>x.textContent).join('');if(t)out.push(t);}if(Object.keys(z.files).some(n=>n.startsWith('word/media/')))out.push('[Embedded images not extracted; use PDF for visual examples.]');}else{let shared=[];if(z.file('xl/sharedStrings.xml'))shared=nodes(await read('xl/sharedStrings.xml'),'si').map(x=>nodes(x,'t').map(t=>t.textContent).join(''));const wb=await read('xl/workbook.xml'),rels=await read('xl/_rels/workbook.xml.rels');const targets=new Map(nodes(rels,'Relationship').map(x=>[x.getAttribute('Id'),x.getAttribute('Target')]));for(const sh of nodes(wb,'sheet')){const target=targets.get(sh.getAttribute('r:id'));if(!target)throw Error('Missing worksheet relationship');const path=target.startsWith('/')?target.slice(1):'xl/'+target;out.push('Worksheet: '+sh.getAttribute('name'));for(const row of nodes(await read(path),'row')){out.push(nodes(row,'c').map(c=>{const v=nodes(c,'v')[0]?.textContent||'',formula=nodes(c,'f')[0]?.textContent;return c.getAttribute('r')+': '+(c.getAttribute('t')==='s'?(shared[Number(v)]||''):c.getAttribute('t')==='inlineStr'?nodes(c,'t').map(t=>t.textContent).join(''):v)+(formula?' [formula: '+formula+']':'');}).join(' | '));}}}return indexedText(out.join('\n'));}
$('knowledgeExtract').onclick=()=>ktask(async()=>{
 importedURL='';const f=$('knowledgeFile').files[0];const pdf=/\.pdf$/i.test(f?.name||'');if(!f||!f.size||f.size>100000000)throw Error('Maximum 100 MB per supported file.');
 if(!confirm(pdf?'Send this authorized PDF to OpenAI in page groups, with separate API charges?':'Extract this authorized document locally for review and subsequent storage?'))return;
 if(!pdf){pdfJob=null;$('knowledgeText').value='';$('knowledgeTitle').value=f.name.replace(/\.[^.]+$/,'');$('knowledgeText').value=await localDocument(f,f.name.split('.').pop().toLowerCase());return;}
 const lib=await loadPDFLibrary();if(!pdfJob||pdfJob.file!==f){const doc=await lib.PDFDocument.load(await f.arrayBuffer());pdfJob={file:f,doc,next:0,parts:[]};$('knowledgeText').value='';$('knowledgeTitle').value=f.name.replace(/\.[^.]+$/,'');}
 const job=pdfJob,total=job.doc.getPageCount();while(job.next<total){let end=Math.min(total,job.next+4),bytes;while(true){const part=await lib.PDFDocument.create();const pages=await part.copyPages(job.doc,Array.from({length:end-job.next},(_,i)=>job.next+i));pages.forEach(p=>part.addPage(p));bytes=await part.save();if(bytes.length<=40000000)break;if(end-job.next===1)throw Error('A single PDF page exceeds 40 MB. Compress the source PDF.');end=job.next+Math.floor((end-job.next)/2);}
 ks('Extracting PDF pages '+(job.next+1)+'-'+end+' of '+total);const d=await uploadKnowledgePart(new File([bytes],'pages-'+(job.next+1)+'-'+end+'.pdf',{type:'application/pdf'}));const section='[PDF pages '+(job.next+1)+'-'+end+']\n'+d.text;if(job.parts.join('\n\n').length+section.length>500000)throw Error('Extracted text exceeds storage capacity. Split into separate references.');job.parts.push(section);job.next=end;$('knowledgeText').value=job.parts.join('\n\n');}
 pdfJob=null;alert('All '+total+' PDF pages submitted for extraction. Review accuracy and completeness before saving.');
});
$('knowledgeSave').onclick=()=>ktask(async()=>{if(pdfJob)throw Error('PDF extraction unfinished. Click Extract document to resume.');if(!confirm('Confirm reviewed text is accurate and authorized for permanent storage.'))return;await kcall({action:'library_save',title:$('knowledgeTitle').value,course:$('knowledgeCourse').value,term:$('knowledgeTerm').value,text:$('knowledgeText').value,filename:importedURL||$('knowledgeFile').files[0]?.name||'',replace:$('knowledgeReplace').checked,confirm:true});await krefresh();});
$('knowledgeTemp').onclick=()=>ktask(async()=>{const text=$('knowledgeText').value,title=$('knowledgeTitle').value;if(!text.trim()||!title.trim()||temporaryDocuments.length>=3||text.length>100000)throw Error('Enter a title and text; maximum three temporary documents.');temporaryDocuments.push({title,text});tempStatus();$('knowledgeDialog').close();});

$('knowledgeImport').onclick=()=>ktask(async()=>{if(!confirm('Retrieve this public Bulletin page? Save any existing unsaved reference first.'))return;const d=await kcall({action:'library_import_url',url:$('knowledgeURL').value,confirm:true});importedURL=d.url;$('knowledgeFile').value='';$('knowledgeTitle').value=d.title;$('knowledgeCourse').value='';$('knowledgeTerm').value='';$('knowledgeText').value=d.text;const select=$('knowledgeLinks');select.replaceChildren(new Option('Select a linked page',''));for(const url of d.links)select.add(new Option(url,url));});
$('knowledgeFollow').onclick=()=>{const url=$('knowledgeLinks').value;if(url)$('knowledgeURL').value=url;};

// Theme-consistent application dialogs; destructive confirmations remain native.
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$(b.dataset.close).click();
function askText(title,value,max){const d=$('textDialog'),field=$('textDialogInput');$('textDialogTitle').textContent=title;$('textDialogLabel').textContent=title;field.maxLength=max;field.value=value;field.rows=max>150?6:3;return new Promise(resolve=>{let result=null;d.addEventListener('close',()=>resolve(result),{once:true});$('textDialogSave').onclick=()=>{result=field.value;d.close();};$('textDialogCancel').onclick=()=>d.close();d.showModal();field.focus();});}

// Connected Workspace: URL carries only an action, never selected text.
let shortcutMode = null, shortcutAttempt = 0, handoffId = null, lastImportedText = null, handoffInFlight = false;
function taskHasWork(){return !!(source.value.trim() || hasDraft || $('instructions').value.trim() || $('revision').value.trim() || thinkTurns.length || $('thinkInput').value.trim() || temporaryDocuments.length);}
function importWouldDiscardWork(){return !!(hasDraft || $('instructions').value.trim() || $('revision').value.trim() || thinkTurns.length || $('thinkInput').value.trim() || temporaryDocuments.length || (source.value.trim() && source.value!==lastImportedText));}
function freshTask(){
 document.activeElement?.blur();
 thinkTurns=[]; $('thinkInput').value=''; $('thinkRetry').hidden=true; $('thinkStop').hidden=true; retryDraft=false; $('thinkStatus').textContent=''; drawThink(); showThink(false);
 temporaryDocuments=[]; tempStatus(); lastImportedText=null; reset(); window.scrollTo(0,0);
}
$('newTask').onclick=()=>{if(shortcutBlocked()||handoffInFlight)return;if(taskHasWork()&&!confirm('Start a new task? Copy your draft or save your discussion first if needed. Temporary attachments will be cleared.'))return;dismissShortcut();freshTask();};
function shortcutBlocked() {
  return busy || !!document.querySelector('dialog[open]');
}
function shortcutFallback(message) {
  $('shortcutLabel').textContent = message;
  say(message);
}
function dismissShortcut() {
  ++shortcutAttempt;
  shortcutMode = null; handoffId = null;
  $('shortcutBanner').hidden = true;
}
async function importShortcutClipboard(automatic = false) {
  const mode = shortcutMode;
  if (!mode) return;
  const attempt = ++shortcutAttempt;
  if (shortcutBlocked()) { shortcutFallback('Finish or save your current work before importing.'); return; }
  let text;
  try { text = await navigator.clipboard.readText(); }
  catch {
    if (attempt !== shortcutAttempt) return;
    shortcutFallback(automatic ? 'Automatic clipboard access was blocked. Tap Import copied text.' : 'Clipboard access unavailable. Use the system Paste menu in the editor, then choose your action.');
    if (!automatic) source.focus();
    return;
  }
  if (attempt !== shortcutAttempt || mode !== shortcutMode) return;
  if (shortcutBlocked()) { shortcutFallback('Finish or save your current work before importing.'); return; }
  if (!text.trim() || text.length > 20000) { shortcutFallback('Clipboard must contain between 1 and 20,000 characters.'); return; }
  if (importWouldDiscardWork() && !confirm('Start a new task with the imported text? Copy your draft or save your discussion first if needed.')) { shortcutFallback('Current text preserved. Import when ready.'); return; }
  freshTask(); source.value = text; lastImportedText=text;
  dismissShortcut();
  if (mode === 'answer') $('answer').click();
  else if (mode === 'think') { $('thinkOpen').click(); $('thinkInput').value = text; source.value = ''; }
  else say(mode === 'open' ? 'Text imported. Choose an action.' : 'Text imported. Select ' + mode + ' when ready.');
}
async function importHandoff() {
  if(!handoffId || handoffInFlight) return;
  if(shortcutBlocked()){shortcutFallback('Finish or save your current work, then tap Retry transfer.');return;}
  if(!token){openSettings(()=>void importHandoff());return;}
  if(importWouldDiscardWork() && !confirm('Start a new task with the imported text? Copy your draft or save your discussion first if needed.')){shortcutFallback('Current work preserved. Tap Retry transfer when ready.');return;}
  const id=handoffId; const attempt=++shortcutAttempt;
  handoffInFlight=true; lock(true);
  try {
    const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'handoff_take',id}),cache:'no-store'});
    const d=await readAPIResponse(r);
    if(attempt!==shortcutAttempt || id!==handoffId)return;
    if(typeof d.text!=='string'||!d.text.trim()||d.text.length>20000)throw Error('Invalid transferred text.');
    freshTask();source.value=d.text;lastImportedText=d.text;dismissShortcut();
    lock(false);
    if(d.mode==='answer')$('answer').click();
    else if(d.mode==='think'){$('thinkOpen').click();$('thinkInput').value=d.text;source.value='';}
    else say('Text imported. Choose an action.');
  } catch(e){if(id===handoffId)shortcutFallback(readableException(e));}
  finally{handoffInFlight=false;lock(false);if(handoffId&&handoffId!==id)void importHandoff();}
}
function receiveShortcut() {
  const transfer=location.hash.match(/^#handoff=([a-f0-9-]{36})$/);
  if(transfer){
    history.replaceState(history.state,'',location.pathname+location.search);
    ++shortcutAttempt;shortcutMode=null;handoffId=transfer[1];$('shortcutBanner').hidden=false;
    $('shortcutLabel').textContent='Receiving selected text…';$('shortcutImport').textContent='Retry transfer';
    if(!$('welcomeScreen').hidden)$('welcomeEnter').click();
    void importHandoff();return;
  }
  const match = location.hash.match(/^#adaptiva=(open|answer|rewrite|compose|think)$/);
  if (!match) return;
  history.replaceState(history.state, '', location.pathname + location.search);
  ++shortcutAttempt;handoffId=null;shortcutMode = match[1];$('shortcutImport').textContent='Import copied text';
  $('shortcutBanner').hidden = false;
  $('shortcutLabel').textContent = 'Importing text from another app…';
  if (!$('welcomeScreen').hidden) $('welcomeEnter').click();
  void importShortcutClipboard(true);
}
$('shortcutDismiss').onclick = dismissShortcut;
$('shortcutImport').onclick = () => { if(handoffId)void importHandoff();else void importShortcutClipboard(false); };
window.addEventListener('hashchange', receiveShortcut);
window.addEventListener('pageshow', receiveShortcut);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)receiveShortcut();});
receiveShortcut();

// Keep the active writing controls above the mobile software keyboard.
let keyboardAlignTimers=[];
function alignWritingControls(){
 const field=document.activeElement, vv=window.visualViewport;
 if(!vv || !window.matchMedia('(max-width: 900px) and (pointer: coarse)').matches || !field) return;
 const targets={instructions:['instructionPanel','instructionPanel'],revision:['revision','revise'],thinkInput:['thinkInput','thinkDraft']};
 const ids=targets[field.id]; if(!ids) return;
 document.documentElement.style.setProperty('--keyboard-scroll-space', Math.max(0,window.innerHeight-vv.height)+ 'px');
 const first=$(ids[0]),last=$(ids[1]); if(!first||!last||!first.getClientRects().length) return;
 const a=first.getBoundingClientRect(),b=last.getBoundingClientRect();
 const top=vv.offsetTop+12,bottom=vv.offsetTop+vv.height-16;
 const start=a.top,end=b.bottom;
 if(start>=top && end<=bottom) return;
 const delta=(end-start<=bottom-top)?start-top:(field.getBoundingClientRect().top-top);
 if(Math.abs(delta)>3) window.scrollBy({top:delta,behavior:'instant'});
}
function queueKeyboardAlignment(){
 keyboardAlignTimers.forEach(clearTimeout);
 keyboardAlignTimers=[80,300,650].map(ms=>setTimeout(alignWritingControls,ms));
}
document.addEventListener('focusin',e=>{if(['instructions','revision','thinkInput'].includes(e.target.id))queueKeyboardAlignment();});
window.visualViewport?.addEventListener('resize',queueKeyboardAlignment);

// Local, optional guidance. Never runs on a shortcut handoff or makes API requests.
(()=>{
 const topics=[
 ['Getting started','Your professional workspace','Write, paste or dictate text. Compose creates a message from your ideas; Rewrite improves existing text; Answer responds to an incoming message; Explore develops ideas with you. Clear empties the text field. New task resets the active workspace, with protection for unfinished work.'],
 ['Writing and communication','From message to finished draft','Paste an incoming email and choose Answer. Instructions are optional: leave them blank for an automatic reply. Review the result, enter revision instructions and press Revise, or edit the draft directly. Copy the final text. On iPhone, Copy & Swipe reminds you to swipe right along the bottom edge to return to your previous app, then paste into the original reply.'],
 ['Explore and research','Research, discuss and develop ideas','Open Explore to brainstorm, analyze and develop strategies. Use Discuss for follow-up questions. Enable Official IU sources or Public web when current evidence is needed; review the proposed public query before searching. Research costs extra. Use Create draft with an instruction such as “Turn our conclusions into a proposal.” Save or export important discussions; local saved discussions are not synced or encrypted.'],
 ['Knowledge Library','Build your professional reference library','Open Knowledge to upload supported documents or import text from a website. Review extracted text, add a useful title and save. Include policies, reference materials and writing samples that you are authorized to use. Temporary attachments are for the current task. Check important answers against original sources.'],
 ['Memory and learning','Teach your assistant','Memory holds approved preferences and professional knowledge. Automatic learning selectively proposes new memories; Balanced allows up to 10 analyses per UTC day. To teach a lasting preference, revise a draft or edit it yourself, then choose Learn from my edits and Analyze edits. Review, edit, approve or dismiss suggestions. Manual learning has a separate allowance of 20 per UTC day. Learning updates stored context, not the underlying AI model.'],
 ['iPhone integration','Bring correspondence into Adaptiva','With the configured Open in Adaptiva shortcut, select text, tap Share and choose the shortcut. Alternatively copy the text, then invoke the shortcut using Back Tap or the Action Button configured in Settings. Copy each new selection first. Regular Safari retains credentials more reliably than Private Browsing. The shortcut opens a browser, not necessarily the installed home screen app. Copy & Swipe returns text to your clipboard; you switch apps and paste yourself.'],
 ['Mac integration','Use Adaptiva from your other apps','With the configured Open in Adaptiva shortcut, select text and choose Services > Open in Adaptiva, or use your assigned keyboard shortcut (for example Control + Option + A). The secure transfer opens the main writing box; choose any action. Copy the finished response and paste it into the original application. Shortcut setup is required separately on each device.'],
 ['Troubleshooting and privacy','Keep your workspace working','If authentication fails, check your private application access token in Settings; never enter your OpenAI API key there. Check API billing if credits are exhausted. If an update is not visible, refresh the page after deployment. Do not clear browser storage without exporting important discussions. Review public search queries for private details. Only share documents you are authorized to process.']
 ];
 const dialog=$('guideDialog'),body=$('guideBody'),nav=$('guideNav'),index=$('guideIndex');let mode='index',step=0,returnSettings=false;
 const read=k=>{try{return localStorage.getItem(k)}catch{return null}};const mark=k=>{try{localStorage.setItem(k,'1')}catch{}};
 const tourKey='adaptiva-guide-seen-v1';
 function node(tag,text,cls){const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;}
 function draw(){body.replaceChildren();nav.hidden=mode==='index';index.hidden=mode==='index';$('guideClose').textContent=mode==='tour'?'Skip':'Close';$('guideTitle').textContent=mode==='tour'?'Welcome to Adaptiva':'Help & Tutorials';if(mode==='index'){const start=node('button','Replay introductory tour','full');start.type='button';start.onclick=()=>{mode='tour';step=0;draw()};body.append(start);topics.forEach((t,i)=>{const b=node('button',t[0]+'  ›','secondary guide-topic');b.type='button';b.onclick=()=>{mode='topic';step=i;draw()};body.append(b)});return;}const order=mode==='tour'?[0,3,4,2,5]:topics.map((_,i)=>i);const t=topics[order[step]];body.append(node('p',`${step+1} of ${order.length}`,'hint'),node('h3',t[1]),node('p',t[2],'guide-copy'));$('guideBack').disabled=step===0;$('guideNext').textContent=step===order.length-1?'Done':'Next';dialog.scrollTop=0;}
 function open(m,fromSettings=false){mode=m;step=0;returnSettings=fromSettings;draw();if(!dialog.open)dialog.showModal();}
 function finish(){if(mode==='tour')mark(tourKey);dialog.close();}
 $('guideClose').onclick=finish;$('guideIndex').onclick=()=>{if(mode==='tour')mark(tourKey);mode='index';draw()};$('guideBack').onclick=()=>{if(step>0){step--;draw()}};$('guideNext').onclick=()=>{if(step===(mode==='tour'?4:topics.length-1)){finish()}else{step++;draw()}};
 dialog.addEventListener('cancel',()=>{if(mode==='tour')mark(tourKey)});dialog.addEventListener('close',()=>{if(returnSettings&&config.open)$('helpOpen').focus();});
 $('helpOpen').onclick=()=>open('index',true);
 $('welcomeEnter').addEventListener('click',e=>{if(e.isTrusted&&!read(tourKey)&&!location.hash&&!dialog.open)open('tour')});
 const hints={answer:'Answer: additional instructions are optional.',thinkOpen:'Explore: research, discuss and develop ideas.',thinkDraft:'Create draft: describe the document you want from this discussion.',learn:'Learn from my edits: teach a lasting preference, not a one-time change.',newTask:'New task resets current work, not your saved knowledge.'};
 Object.entries(hints).forEach(([id,text])=>{const el=$(id);if(!el)return;el.addEventListener('click',e=>{if(!e.isTrusted||read('adaptiva-hint-'+id))return;mark('adaptiva-hint-'+id);const target=id==='thinkOpen'||id==='thinkDraft'?$('thinkStatus'):status;if(target&&!target.textContent.trim())target.textContent=text;});});
})();
