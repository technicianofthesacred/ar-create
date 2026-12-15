/* Photographs, opened from a subject's page: the photographs he already has, as tiles to choose from, and one press that
   puts the chosen ones with the piece and goes on to placing them among the words. It works on the same collection the
   existing workspace keeps for the piece (the commands study.photos, .select, .add, .update and .available), so what is
   chosen here is what the layout sees, and a caption or credit written here is the one the workspace shows.
   Nothing is saved until he presses: looking, choosing and typing change nothing, and the collection itself is only made
   on that press. Two halves: the pure half (also run under node --test, tests/v3-subject-photos.test.mjs) and the page. */
(function(root){
 'use strict';
 const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
 const NUMBER=['None','One','Two','Three','Four','Five','Six','Seven','Eight','Nine'];

 // ---------- the pure half ----------
 /** Every photograph he can choose here, once each: the ones already with the piece (in their saved order), then the
     subject's own, then any he took from the Library in this visit. `saved`: is it with the piece; `was`: chosen there. */
 function tilesOf({kept=[],own=[],extra=[]}={}){
  // His own photographs keep the order the page shows them in, chosen or not, so a tile never moves when it is saved.
  const seen=new Set(),out=[],with_=new Map(kept.filter(p=>p?.sourceId).map(p=>[p.sourceId,p]));
  const saved=(p,name)=>({id:p.sourceId,name:name||bare(p.name)||'Photograph',saved:true,was:!!p.selected,caption:p.caption||'',credit:p.credit||'',missing:!!p.missing});
  for(const p of own){const id=p?.id;if(!id||seen.has(id))continue;seen.add(id);out.push(with_.has(id)?saved(with_.get(id),p.title):{id,name:p.title||'Photograph',saved:false,was:false,caption:'',credit:'',missing:false});}
  for(const p of with_.values()){if(seen.has(p.sourceId))continue;seen.add(p.sourceId);out.push(saved(p));}
  for(const p of extra){const id=p?.id||p?.sourceId;if(!id||seen.has(id))continue;seen.add(id);out.push({id,name:p.title||bare(p.name)||'Photograph',saved:false,was:false,caption:'',credit:'',missing:false});}
  return out;
 }
 const bare=name=>String(name||'').replace(/\.[a-z0-9]{1,8}$/i,'');
 /** How many are chosen, as the line beside the buttons says it. */
 const chosenSay=n=>n?(NUMBER[n]||String(n))+' chosen':'None chosen';
 /** What one press has to do, in order: photographs to put with the piece, then the ones whose choice or words changed.
     `picked`: the ids chosen now; `words`: id -> {caption, credit} as typed. */
 function planOf(tiles,picked,words={}){
  const add=[],update=[];
  for(const t of tiles){
   const on=picked.has(t.id),w=words[t.id]||{},caption=w.caption??t.caption,credit=w.credit??t.credit,typed=caption!==t.caption||credit!==t.credit;
   if(!t.saved){if(on){add.push(t.id);if(typed)update.push({sourceId:t.id,selected:true,caption,credit});}continue;}
   if(on!==t.was||typed)update.push({sourceId:t.id,selected:on,caption,credit});
  }
  return {add,update,changes:add.length+update.length};
 }
 const pure={tilesOf,chosenSay,planOf};

 // ---------- the page ----------
 /** deps: v2, signal, esc, form (its name: Article), kinds {pri, sec, quiet} (button classes), own() (the subject's own
     photographs: [{id, title}]), find() (the piece's place for photographs, or null when none is made yet), make() (makes it;
     his press only), addFiles(files) (photographs added to the subject itself), place() (go on to placing them), changed(). */
 function mount(node,deps){
  const {v2,signal,esc,kinds}=deps,form=deps.form||'';
  let place=null,kept=null,extra=[],library=null,busy=false,said='',bad=false,ready=false,arriving=null,placing=false;const picked=new Set(),words={},touched=new Set();
  const blob=id=>'/api/sources/blob?id='+encodeURIComponent(id);
  const scope=()=>({projectId:place.projectId,documentId:place.documentId});
  const tiles=()=>tilesOf({kept:kept?.photos||[],own:deps.own()||[],extra});
  // `placing`: the layout is open under the photographs, so the one filled button has done its work until the choice changes.
  /** What is chosen starts as what is saved; a tile he has pressed keeps his choice while the records are read again. */
  const settle=()=>{for(const t of tiles())if(!touched.has(t.id)){if(t.was)picked.add(t.id);else picked.delete(t.id);}};
  const go=form?'Place them in the '+form:'Use these photographs';
  node.classList.add('subj-ph');
  node.innerHTML=`<div class="subj-ph-tiles" data-ph-tiles role="group" aria-label="Photographs to choose from"></div>
   <div class="subj-ph-lib" data-ph-lib hidden></div>
   <details class="subj-ph-words" data-ph-words hidden><summary>Captions and credits</summary><div data-ph-fields></div></details>
   <p class="subj-ph-said" data-ph-said role="status" tabindex="-1"></p>
   <div class="subj-ph-acts"><button type="button" class="${kinds.pri}" data-ph="place" disabled>${esc(go)}</button><button type="button" class="${kinds.sec}" data-ph="add">Add photographs</button><button type="button" class="${kinds.sec}" data-ph="library" aria-expanded="false">Choose from the Library</button><span data-ph-count>None chosen</span></div>
   <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-ph-files tabindex="-1" aria-hidden="true">`;
  const $=s=>node.querySelector(s),last=new Map();
  const put=(n,html)=>{if(last.get(n)===html)return;last.set(n,html);n.innerHTML=html;};
  /** Say how it went, and keep him in the step: the button he pressed may be off now, and focus must not fall off the page. */
  const say=(text,failed=false)=>{said=text||'';bad=failed;paint();if(said&&!node.contains(document.activeElement)||document.activeElement?.disabled)$('[data-ph-said]').focus({preventScroll:true});};
  function paint(){
   if(signal.aborted)return;
   const all=tiles(),plan=planOf(all,picked,words),n=all.filter(t=>picked.has(t.id)).length;
   put($('[data-ph-tiles]'),all.length?all.map(t=>`<button type="button" class="subj-ph-tile" data-ph="pick" data-id="${esc(t.id)}" aria-pressed="${picked.has(t.id)}"${busy?' disabled':''}><span class="pic">${t.missing?'<em>Not found</em>':`<img src="${blob(t.id)}" alt="" loading="lazy">`}<i aria-hidden="true"></i></span><span class="nm">${esc(t.name)}</span></button>`).join('')
    :`<p class="subj-ph-none">${ready?'This subject has no photographs yet. Add some here, or choose from the Library.':'Reading'}</p>`);
   const lib=$('[data-ph-lib]');lib.hidden=!library;
   if(library){const have=new Set(all.map(t=>t.id)),rest=library.filter(p=>!have.has(p.sourceId));
    put(lib,`<div class="subj-ph-libh"><h3>From the Library</h3><button type="button" class="${kinds.quiet}" data-ph="unlibrary">Close</button></div>${rest.length?`<div class="subj-ph-tiles">${rest.map(p=>`<button type="button" class="subj-ph-tile" data-ph="take" data-id="${esc(p.sourceId)}"${busy?' disabled':''} aria-label="${esc('Choose '+bare(p.name))}"><span class="pic"><img src="${esc(p.url||blob(p.sourceId))}" alt="" loading="lazy"></span><span class="nm">${esc(bare(p.name))}</span></button>`).join('')}</div>`:'<p class="subj-ph-none">Every photograph in the Library is already here.</p>'}`);}
   const chosen=all.filter(t=>picked.has(t.id)),box=$('[data-ph-words]');box.hidden=!chosen.length;
   // The fields are drawn again only when the list of chosen photographs changes, so what he is typing is never replaced.
   const key=chosen.map(t=>t.id).join('|');
   if(box.dataset.key!==key){box.dataset.key=key;$('[data-ph-fields]').innerHTML=chosen.map(t=>{const w=words[t.id]||{};return `<fieldset data-id="${esc(t.id)}"><legend>${esc(t.name)}</legend><label>Caption<textarea rows="2" maxlength="2000" data-ph-caption>${esc(w.caption??t.caption)}</textarea></label><label>Credit<input maxlength="300" data-ph-credit value="${esc(w.credit??t.credit)}"></label></fieldset>`;}).join('');}
   for(const f of node.querySelectorAll('[data-ph-fields] fieldset'))f.disabled=busy;
   $('[data-ph-count]').textContent=chosenSay(n);
   const go=$('[data-ph="place"]');go.disabled=busy||!ready||!(plan.changes||n&&!placing);
   for(const b of node.querySelectorAll('[data-ph="add"],[data-ph="library"]'))b.disabled=busy||!ready;
   $('[data-ph="library"]').setAttribute('aria-expanded',String(!!library));
   const s=$('[data-ph-said]');s.textContent=said;s.setAttribute('role',bad?'alert':'status');s.classList.toggle('bad',bad);
  }
  async function read(){
   try{place=await deps.find();if(signal.aborted)return;if(place){kept=await v2.call('study.photos',scope());if(signal.aborted)return;}}
   catch(error){said=error?.message||'The photographs of this piece could not be read.';bad=true;}
   ready=true;settle();paint();
  }
  /** Make the piece's place for photographs if there is none yet. His press only. */
  async function ensure(){if(!place){place=await deps.make();kept=await v2.call('study.photos',scope());}return place;}
  async function save(){
   if(busy)return;busy=true;said='';bad=false;paint();
   try{
    await ensure();kept=await v2.call('study.photos',scope());
    const plan=planOf(tiles(),picked,words);
    for(const sourceId of plan.add)kept=await v2.call('study.photos.add',{...scope(),expectedRevision:kept.revision,sourceId});
    for(const u of plan.update)kept=await v2.call('study.photos.update',{...scope(),expectedRevision:kept.revision,...u});
    for(const k of Object.keys(words))delete words[k];touched.clear();extra=[];settle();
    const n=(kept.photos||[]).filter(p=>p.selected).length;busy=false;
    say(n?(n===1?'One photograph is':(NUMBER[n]||n)+' photographs are')+' chosen'+(form?' for the '+form:'')+'.':'No photograph is chosen now.');
    deps.changed?.();if(n){placing=true;paint();await deps.place?.();}
   }catch(error){
    busy=false;try{if(place)kept=await v2.call('study.photos',scope());}catch{}
    say((error?.message||'That could not be saved.')+' Your choice is still here.',true);
   }
  }
  async function openLibrary(){
   if(busy)return;if(library){library=null;paint();return;}
   busy=true;said='';paint();
   try{await ensure();const r=await v2.call('study.photos.available',scope());library=(r?.photos||[]).filter(p=>p&&typeof p.sourceId==='string');busy=false;paint();}
   catch(error){busy=false;say(error?.message||'The Library could not be read.',true);}
  }
  node.addEventListener('click',e=>{
   const t=e.target.closest('[data-ph]');if(!t||t.disabled)return;e.stopPropagation();
   switch(t.dataset.ph){
    case 'pick':{const id=t.dataset.id;touched.add(id);if(picked.has(id))picked.delete(id);else picked.add(id);said='';paint();node.querySelector(`[data-ph="pick"][data-id="${root.CSS?.escape?root.CSS.escape(id):id}"]`)?.focus({preventScroll:true});return;}
    case 'take':{const p=library.find(x=>x.sourceId===t.dataset.id);if(p){extra.push({id:p.sourceId,name:p.name});touched.add(p.sourceId);picked.add(p.sourceId);said='';paint();}return;}
    case 'place':void save();return;
    case 'add':$('[data-ph-files]').click();return;
    case 'library':void openLibrary();return;
    case 'unlibrary':library=null;paint();$('[data-ph="library"]').focus({preventScroll:true});return;
   }
  });
  node.addEventListener('input',e=>{
   const f=e.target.closest('fieldset[data-id]');if(!f)return;
   words[f.dataset.id]={caption:f.querySelector('[data-ph-caption]').value,credit:f.querySelector('[data-ph-credit]').value};said='';paint();
  });
  $('[data-ph-files]').addEventListener('change',e=>{const files=[...e.target.files];e.target.value='';if(!files.length)return;
   const before=new Set((deps.own()||[]).map(p=>p.id));arriving=before;deps.addFiles(files);say(files.length===1?'Adding it. It appears here when it has arrived.':'Adding them. They appear here as they arrive.');});
  void read();
  return {
   /** The subject's records were read again: a photograph that has just arrived is here, and is chosen. */
   update(){if(signal.aborted||!ready)return;
    if(arriving){for(const p of deps.own()||[])if(!arriving.has(p.id)){arriving.add(p.id);touched.add(p.id);picked.add(p.id);if(/^Adding/.test(said))said='';}}
    paint();},
   destroy(){node.replaceChildren();}};
 }

 const api=Object.freeze({mount,...pure});
 root.ArSubjectPhotos=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
