'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const uniq=a=>[...new Set(a)], alpha=(a,b)=>a.name.localeCompare(b.name,'en-GB'), sort=a=>[...a].sort(alpha), has=(a,x)=>a.includes(x);
const blank=()=>({version:1,items:[],activities:[],bags:[],rules:[],trips:[],categories:['Other'],notes:[],settings:{showSources:false}});
let selectingTrips=false, selectedTripIds=new Set();
let db=blank(), tab='packing', tripId=null, search='', expanded=new Set(), modalAction=null, storage=null, saveChain=Promise.resolve(), toastTimer;
const by=(arr,x)=>arr.find(v=>v.id===x), aName=x=>by(db.activities,x)?.name||'Unknown activity', tName=r=>by(r.targetType==='bag'?db.bags:db.items,r.targetId)?.name||'Missing item';
const activityOptions=()=>sort(db.activities); const activeTrip=()=>by(db.trips,tripId);
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200)}
function openStorage(){return new Promise((resolve,reject)=>{if(!globalThis.indexedDB)return reject(Error('IndexedDB unavailable'));const req=indexedDB.open('pack-and-go-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('app');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Storage is blocked'));})}
function readStorage(){return new Promise((resolve,reject)=>{const r=storage.transaction('app').objectStore('app').get('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function writeStorage(data){return new Promise((resolve,reject)=>{const tx=storage.transaction('app','readwrite');tx.objectStore('app').put(data,'state');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Save aborted'))})}
function persist(){const snapshot=JSON.stringify(db);$('#storageStatus').textContent='Saving…';saveChain=saveChain.catch(()=>{}).then(async()=>{try{if(storage)await writeStorage(JSON.parse(snapshot));else localStorage.setItem('pack-and-go-v1',snapshot);$('#storageStatus').textContent='Saved on device'}catch(e){$('#storageStatus').textContent='Not saved';toast('Storage failed. Export a backup before closing.')}});return saveChain}
function changed(message){syncCategories();persist();render();if(message)toast(message)}
function selectedClosure(selected){const seen=new Set(selected);let prev;do{prev=seen.size;for(const x of [...seen])for(const y of by(db.activities,x)?.implies||[])seen.add(y)}while(prev!==seen.size);return seen}
function applies(r,sel,review){return (!r.review||review)&&r.all.every(x=>sel.has(x))&&!r.none.some(x=>sel.has(x))}
function reason(r){return r.all.map(aName).join(' + ')+(r.none.length?' (except '+r.none.map(aName).join(', ')+')':'')}
function generate(selected,includeReview){const sel=selectedClosure(selected), map=new Map(), activeBags=new Map();
 function add(item,source,review,bag,amount){if(!item)return;const qty=amount??item.defaultQty??1;let e=map.get(item.id);if(!e){e={itemId:item.id,name:item.name,category:item.category||'Other',qty,generatedQty:qty,packed:false,manual:false,sources:[],review:true,bagId:null,bagName:null};map.set(item.id,e)}else{e.qty=Math.max(e.qty,qty);e.generatedQty=e.qty}e.sources=uniq([...e.sources,source]);e.review=e.review&&!!review;if(bag&&!e.bagId){e.bagId=bag.id;e.bagName=bag.name;e.bagCategory=bag.category||'Bags'}}
 for(const r of db.rules.filter(r=>applies(r,sel,includeReview))){if(r.targetType==='item')add(by(db.items,r.targetId),reason(r),r.review,null,r.qty);else{const b=by(db.bags,r.targetId);if(b){const existing=activeBags.get(b.id)||[];existing.push(r);activeBags.set(b.id,existing)}}}
 for(const [bid,rs] of activeBags){const b=by(db.bags,bid);for(const m of b.members.filter(m=>applies(m,sel,includeReview)))for(const r of rs)add(by(db.items,m.itemId),b.name+' · '+reason(r)+(m.all.length||m.none.length?' · '+reason(m):''),r.review||m.review,b,m.qty)}
 return [...map.values()];}
function regenerate(t){const old=new Map(t.entries.map(e=>[e.itemId,e]));const fresh=generate(t.selected,t.includeReview).filter(e=>!t.removed.includes(e.itemId)).map(e=>{const o=old.get(e.itemId);if(!o)return e;const override=o.qtyOverride===true||(o.generatedQty===undefined&&o.qty!==1);const qty=override?o.qty:e.qty;return {...e,packed:o.packed&&qty===o.qty,qty,qtyOverride:override,manual:o.manual||false}});for(const e of t.entries)if(e.manual&&!fresh.some(x=>x.itemId===e.itemId))fresh.push(e);t.entries=fresh;t.selectedNames=t.selected.map(aName);t.updatedAt=new Date().toISOString()}
function progress(t){return [t.entries.filter(e=>e.packed).length,t.entries.length]}
function bar(n,total){return `<div class="progress" role="progressbar" aria-valuenow="${n}" aria-valuemin="0" aria-valuemax="${Math.max(total,1)}"><div style="width:${total?100*n/total:0}%"></div></div>`}
const pill=(s,cls='')=>`<span class="pill ${cls}">${esc(s)}</span>`;
const btn=(label,action,extra='',cls='secondary')=>`<button type="button" class="${cls}" data-act="${action}" ${extra}>${label}</button>`;
const attr=(key,v)=>`data-${key}="${esc(v)}"`;
function choices(name,options,selected=[],labeler=o=>o.name){return `<div class="choices">${options.length?options.map(o=>`<label class="option"><input type="checkbox" name="${name}" value="${esc(o.id)}" ${has(selected,o.id)?'checked':''}><span>${esc(labeler(o))}</span></label>`).join(''):'<p class="muted">Nothing to select yet.</p>'}</div>`}
function field(label,name,value='',required=true){return `<div class="field"><label for="f-${name}">${esc(label)}</label><input id="f-${name}" name="${name}" type="text" value="${esc(value)}" ${required?'required':''} autocomplete="off"></div>`}
function textArea(label,name,value=''){return `<div class="field"><label for="f-${name}">${esc(label)}</label><textarea id="f-${name}" name="${name}">${esc(value)}</textarea></div>`}
function optionSelect(name,opts,value='',required=true){return `<select name="${name}" ${required?'required':''}>${opts.map(([k,v])=>`<option value="${esc(k)}" ${k===value?'selected':''}>${esc(v)}</option>`).join('')}</select>`}

function categoryRecords(data=db){return [...data.items,...data.bags,...data.trips.flatMap(t=>t.entries)]}
function categoryList(data=db){
 const names=uniq([...(Array.isArray(data.categories)?data.categories:[]),...categoryRecords(data).map(x=>x.category),...data.trips.flatMap(t=>t.entries.map(e=>e.bagCategory))].filter(x=>typeof x==='string'&&x.trim()));
 return (names.length?names:['Other']).sort((a,b)=>a.localeCompare(b,'en-GB'));
}
function syncCategories(data=db){data.categories=categoryList(data);return data}
function categoryField(label,current){
 const cats=categoryList(),selected=cats.includes(current)?current:cats.includes('Other')?'Other':cats[0];
 return '<div class="field"><label for="f-category">'+esc(label)+'</label><select name="category" id="f-category">'+cats.map(c=>'<option value="'+esc(c)+'" '+(c===selected?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select><label for="f-category-new" class="muted">Or create a category</label><input id="f-category-new" name="categoryNew" type="text" maxlength="1000" placeholder="New category (optional)" autocomplete="off"></div>';
}
function categoryValue(f){
 const name=req(value(f,'categoryNew')||value(f,'category'),'Choose or enter a category.');
 req(name.length<=1000,'Category name is too long.');
 return categoryList().find(c=>c.toLowerCase()===name.toLowerCase())||name;
}
function categoryUsage(name){return {items:db.items.filter(i=>i.category===name).length,bags:db.bags.filter(b=>b.category===name).length,entries:db.trips.reduce((n,t)=>n+t.entries.filter(e=>e.category===name||e.bagCategory===name).length,0)}}
function moveCategory(from,to){
 for(const record of categoryRecords())if(record.category===from)record.category=to;
 for(const t of db.trips)for(const e of t.entries)if(e.bagCategory===from)e.bagCategory=to;
 db.categories=uniq([...categoryList().filter(c=>c!==from),to]);
}
function categoryManager(){
 const cats=categoryList();
 modal('Manage categories',btn('+ New category','add-category','','primary')+'<p class="muted">Tap a category to view and edit its contents, or rename and reassign categories.</p><div class="panel tight">'+cats.map(c=>{
 const u=categoryUsage(c);
 return '<div class="catalogue-row category-manager-row"><button type="button" class="category-open grow" data-act="category-contents" '+attr('id',c)+'><strong>'+esc(c)+'</strong><span class="muted">'+u.items+' items · '+u.bags+' containers</span><span class="category-open-link">View contents ›</span></button>'+btn('Rename','rename-category',attr('id',c),'secondary mini')+(cats.length>1?btn('Delete','delete-category',attr('id',c),'danger mini'):'')+'</div>';
 }).join('')+'</div>',()=>{},'Done');
}
function categoryContents(name){
 req(categoryList().includes(name),'Category not found.');
 const items=sort(db.items.filter(i=>i.category===name)),bags=db.bags.filter(b=>b.category===name);
 const itemRows=items.map(i=>{
 const activities=db.rules.filter(r=>r.targetType==='item'&&r.targetId===i.id).length;
 const containers=db.bags.filter(b=>b.members.some(m=>m.itemId===i.id)).length;
 return '<div class="catalogue-row"><div class="grow"><strong>'+esc(i.name)+'</strong><div class="muted">Default × '+(i.defaultQty??1)+' · '+activities+' '+(activities===1?'rule':'rules')+(containers?' · '+containers+' '+(containers===1?'container':'containers'):'')+'</div></div>'+btn('Edit','category-edit-item',attr('id',i.id)+' '+attr('category',name),'secondary mini')+'</div>';
 }).join('');
 const bagRows=sort(bags).map(b=>'<div class="catalogue-row"><div class="grow"><strong>'+esc(b.name)+'</strong><div class="muted">'+uniq(b.members.map(m=>m.itemId)).length+' contents</div></div>'+btn('Edit contents','category-edit-bag',attr('id',b.id)+' '+attr('category',name),'secondary mini')+'</div>').join('');
 modal(name+' — contents',
 btn('‹ Categories','manage-categories','','ghost category-back')+
 '<div class="row wrap category-content-actions">'+btn('+ New item','category-new-item',attr('category',name),'primary')+btn('Move existing items here','category-move-in',attr('category',name),'secondary')+'</div>'+
 '<p class="muted">Edit an item to change its details or move it to another category. Category changes do not remove items from activities or containers.</p>'+
 '<div class="row spread category-section"><h3>Items</h3><span class="muted">'+items.length+'</span></div><div class="panel tight">'+(itemRows||'<div class="empty">No items in this category.</div>')+'</div>'+
 '<div class="row spread category-section"><h3>Containers</h3>'+btn('+ Container','category-new-bag',attr('category',name),'secondary mini')+'</div><div class="panel tight">'+(bagRows||'<div class="empty">No containers in this category.</div>')+'</div>',()=>{},'Done');
}
function assignCatalogueCategory(type,record,to){
 const from=record.category;
 record.category=to;
 if(from===to)return;
 for(const t of db.trips)for(const e of t.entries){
 if(type==='item'&&e.itemId===record.id)e.category=to;
 if(type==='bag'&&e.bagId===record.id)e.bagCategory=to;
 }
}
function moveIntoCategory(name,itemIds,bagIds){
 req(categoryList().includes(name),'Category not found.');
 const items=uniq(itemIds).map(i=>by(db.items,i)),bags=uniq(bagIds).map(i=>by(db.bags,i));
 req(items.length+bags.length>0,'Select at least one item or container.');
 req([...items,...bags].every(Boolean),'An item or container no longer exists.');
 for(const i of items)assignCatalogueCategory('item',i,name);
 for(const b of bags)assignCatalogueCategory('bag',b,name);
 return items.length+bags.length;
}
function categoryMoveIn(name){
 const items=sort(db.items.filter(i=>i.category!==name)),bags=sort(db.bags.filter(b=>b.category!==name));
 const label=x=>x.name+' — '+x.category;
 modal('Move into '+name,btn('‹ Category contents','category-contents',attr('id',name),'ghost category-back')+
 '<p>Choose items or containers to move from other categories. Each still belongs to its existing activities and containers.</p>'+
 '<div class="field"><span class="field-label">Items</span>'+choices('move-items',items,[],label)+'</div>'+
 '<div class="field"><span class="field-label">Containers</span>'+choices('move-bags',bags,[],label)+'</div>',f=>{
 const count=moveIntoCategory(name,f.getAll('move-items'),f.getAll('move-bags'));
 changed(count+' '+(count===1?'entry':'entries')+' moved');categoryContents(name);
 },'Move selected');
}
function categoryForm(old){
 modal(old===undefined?'New category':'Rename category',field('Category name','name',old||'')+(old!==undefined?'<p class="muted">All items, containers and saved packing entries in this category will use the new name.</p>':''),f=>{
 const name=req(value(f,'name'),'Enter a category name.');
 req(name.length<=1000,'Category name is too long.');
 req(!categoryList().some(c=>c!==old&&c.toLowerCase()===name.toLowerCase()),'That category already exists. To merge categories, delete one and choose the other as its replacement.');
 if(old!==undefined)moveCategory(old,name);else db.categories=uniq([...categoryList(),name]);
 changed(old===undefined?'Category added':'Category renamed');
 });
}
function deleteCategory(name){
 const others=categoryList().filter(c=>c!==name);
 req(others.length,'Keep at least one category. You can rename this one.');
 const u=categoryUsage(name),used=u.items+u.bags+u.entries;
 modal('Delete '+name,used?'<p>Move '+u.items+' catalogue items, '+u.bags+' containers and '+u.entries+' saved packing entries to another category. No items will be deleted.</p><div class="field"><span class="field-label">Move to</span>'+optionSelect('replacement',others.map(c=>[c,c]),others.includes('Other')?'Other':others[0])+'</div>':'<p>This category is empty. Delete it?</p>',f=>{
 if(used){const replacement=req(value(f,'replacement'),'Choose a replacement category.');req(others.includes(replacement),'Choose an existing category.');moveCategory(name,replacement)}
 else db.categories=others;
 changed('Category deleted');
 },'Delete category');
}
function isQty(n){return Number.isInteger(n)&&n>=1&&n<=999}
function qtyField(label,name,amount,optional=false){
 return '<div class="field"><label for="f-'+name+'">'+esc(label)+'</label><input id="f-'+name+'" type="number" inputmode="numeric" name="'+name+'" min="1" max="999" step="1" value="'+esc(amount??'')+'" '+(optional?'placeholder="Use default"':'required')+'></div>';
}
function readQty(f,name,fallback){const raw=value(f,name);if(!raw)return fallback;const n=Number(raw);req(isQty(n),'Quantity must be a whole number between 1 and 999.');return n}
const reviewChoice=v=>`<label class="option"><input type="checkbox" name="review" ${v?'checked':''}> Provisional — needs review</label>`;
const conditionFields=(r,allowEmpty=false)=>`<div class="field"><span class="field-label">Require ${allowEmpty?'all of these (or none for unconditional membership)':'all of these activities / contexts'}</span>${choices('all',activityOptions(),r.all||[])}</div><div class="field"><span class="field-label">Exclude if any of these are selected</span>${choices('none',activityOptions(),r.none||[])}</div>${reviewChoice(r.review)}`;
function formData(form){return new FormData(form)}
function modal(title,body,callback,save='Save'){modalAction=callback;$('#modalTitle').textContent=title;$('#modalBody').onclick=null;$('#modalBody').onchange=null;$('#modalBody').innerHTML=body;$('#modalError').textContent='';$('#modalSave').textContent=save;if(!$('#dialog').open)$('#dialog').showModal()}
function req(v,msg){if(!v)throw Error(msg);return v}const value=(f,k)=>String(f.get(k)||'').trim();
function checkUnique(arr,name,except){req(!arr.some(v=>v.id!==except&&v.name.trim().toLowerCase()===name.toLowerCase()),'That name already exists. Select the existing record instead.')}
function checkConditions(all,none,allowEmpty=false){req(allowEmpty||all.length,'Select at least one required activity.');req(!all.some(x=>none.includes(x)),'An activity cannot be both required and excluded.')}
function render(){if(tab!=='packing'||activeTrip())clearTripSelection();document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-current',b.dataset.tab===tab?'page':'false')});let html='';if(tab==='packing')html=activeTrip()?renderTrip(activeTrip()):renderTrips();if(tab==='items')html=renderItems();if(tab==='activities')html=renderActivities();if(tab==='settings')html=renderSettings();$('#main').innerHTML=html}

function latestActivityTrip(aid){
 return db.trips.filter(t=>!t.archived&&t.selected.length===1&&t.selected[0]===aid).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
}
function quickPack(aid){
 const a=req(by(db.activities,aid),'Activity not found.');
 const existing=latestActivityTrip(aid);
 tab='packing';search='';expanded=new Set();
 if(existing){tripId=existing.id;render();return}
 const now=new Date().toISOString();
 const t={id:id(),name:a.name,selected:[a.id],selectedNames:[],entries:[],removed:[],archived:false,includeReview:false,createdAt:now,updatedAt:now};
 regenerate(t);db.trips.push(t);tripId=t.id;changed('Packing list created');
}
function renderQuickActivities(){
 if(!db.activities.length)return '';
 return '<h3 class="section">Quick pack</h3><p class="muted">Tap an activity to start or resume its own checklist. Use + New to combine activities or create a fresh instance.</p><div class="quick-grid">'+activityOptions().map(a=>{
 const t=latestActivityTrip(a.id),n=t?progress(t):null,partial=[...selectedClosure([a.id])].some(x=>by(db.activities,x)?.status==='partial');
 return '<button type="button" class="quick-card" data-act="quick-pack" '+attr('id',a.id)+'><strong>'+esc(a.name)+'</strong><span class="muted">'+(n?'Resume · '+n[0]+'/'+n[1]+' packed':generate([a.id],false).length+' items · Start')+(partial?' · Partial':'')+'</span></button>';
 }).join('')+'</div>';
}
function currentTrips(){return db.trips.filter(t=>!t.archived).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))}
function clearTripSelection(){selectingTrips=false;selectedTripIds.clear()}
function selectedCurrentTrips(){return currentTrips().filter(t=>selectedTripIds.has(t.id))}
function toggleTripSelection(tripId,checked){
 if(!selectingTrips||!currentTrips().some(t=>t.id===tripId))return;
 if(checked)selectedTripIds.add(tripId);else selectedTripIds.delete(tripId);
 render();
}
function bulkDeleteTrips(){
 if(!selectingTrips)return;
 const targets=selectedCurrentTrips(),count=targets.length;
 if(!count)return;
 const ids=new Set(targets.map(t=>t.id)), noun=count===1?'packing list':'packing lists';
 modal('Delete '+count+' '+noun+'?',`<p>This permanently deletes only the selected packing instances and their packing progress. Your reusable activities, items, categories, bags and archived lists are unaffected.</p><div class="panel bulk-delete-names">${targets.slice(0,12).map(t=>`<div class="bulk-delete-name">${esc(t.name)}</div>`).join('')}${count>12?`<p class="muted">And ${count-12} more.</p>`:''}</div>`,()=>{
 const before=db.trips.length;
 db.trips=db.trips.filter(t=>t.archived||!ids.has(t.id));
 const deleted=before-db.trips.length;
 if(tripId&&!by(db.trips,tripId))tripId=null;
 clearTripSelection();
 changed(deleted+' packing '+(deleted===1?'list':'lists')+' deleted');
 },'Delete '+count);
}
function renderTrips(){
 const active=currentTrips(),arch=db.trips.filter(t=>t.archived).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 const activeIds=new Set(active.map(t=>t.id));
 for(const id of selectedTripIds)if(!activeIds.has(id))selectedTripIds.delete(id);
 if(!active.length)clearTripSelection();
 const count=selectedTripIds.size, allSelected=active.length>0&&count===active.length;
 const card=t=>{
 const [n,total]=progress(t);
 return `<button class="trip-card" data-act="open-trip" ${attr('id',t.id)}><div class="row spread"><strong>${esc(t.name)}</strong><span class="muted">${n}/${total} packed</span></div><div>${t.selectedNames.map(s=>pill(s)).join('')}</div>${bar(n,total)}</button>`;
 };
 const selectableCard=t=>{
 const [n,total]=progress(t),checked=selectedTripIds.has(t.id);
 return `<label class="trip-card trip-select${checked?' selected':''}"><input type="checkbox" data-check="select-trip" ${attr('id',t.id)} ${checked?'checked':''} aria-label="Select ${esc(t.name)}"><span class="grow trip-select-body"><span class="row spread"><strong>${esc(t.name)}</strong><span class="muted">${n}/${total} packed</span></span><span class="trip-select-activities">${t.selectedNames.map(s=>pill(s)).join('')}</span><span class="progress" role="progressbar" aria-valuenow="${n}" aria-valuemin="0" aria-valuemax="${Math.max(total,1)}"><span style="width:${total?100*n/total:0}%"></span></span></span></label>`;
 };
 const selectionControls=selectingTrips?`<div class="bulk-select-controls"><div class="row spread wrap"><strong aria-live="polite">${count} selected</strong>${btn(allSelected?'Deselect all':'Select all',allSelected?'deselect-all-trips':'select-all-trips','','secondary mini')}</div><div class="row wrap">${btn('Delete selected'+(count?' ('+count+')':''),'delete-selected-trips',count?'':'disabled','danger bulk-delete-button')}</div></div>`:'';
 return `<div class="row spread"><div><h2>Packing</h2><p>Make a checklist for what you're doing.</p></div>${btn('+ New','new-trip','','primary')}</div>${!db.activities.length?`<div class="panel hero"><h3>Set up your own lists</h3><p>Import your personal JSON seed, or create your own items and activities. Nothing is uploaded.</p>${btn('Import personal data','import','','primary')} ${btn('Create an activity','add-activity')}</div>`:''}${renderQuickActivities()}<section class="current-lists"><div class="section current-list-tools${selectingTrips?' selecting':''}"><div class="row spread"><h3>Current packing lists</h3>${active.length?btn(selectingTrips?'Cancel':'Select',selectingTrips?'cancel-trip-selection':'start-trip-selection','','secondary mini'):''}</div>${selectionControls}</div>${active.length?active.map(selectingTrips?selectableCard:card).join(''):'<div class="panel empty">No active packing lists.</div>'}</section>${arch.length?`<details><summary>Archived lists (${arch.length})</summary>${arch.map(card).join('')}</details>`:''}`;
}
function tripForm(t){const opts=activityOptions();modal(t?'Edit packing instance':'New packing instance',field('Name','name',t?.name||'')+`<div class="field"><span class="field-label">Select activities and contexts</span>${choices('selected',opts,t?.selected||[],a=>a.name+' · '+a.kind+(a.status==='partial'?' · incomplete historical list':''))}</div><label class="option"><input type="checkbox" name="includeReview" ${t?.includeReview?'checked':''}> Include provisional links</label><p class="muted">Some historical definitions are incomplete. Include provisional links to see reconstructed items, then confirm the appropriate rules in Activities. With this off, the list contains only confirmed links and may be incomplete.</p>${t?'<p class="muted">Saving here regenerates this packing list, preserving ticks and one-off changes where possible.</p>':''}`,f=>{const selected=f.getAll('selected');req(selected.length,'Select at least one activity or context.');const name=req(value(f,'name'),'Enter a name.');let obj=t||{id:id(),name,selected,selectedNames:[],entries:[],removed:[],archived:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};obj.name=name;obj.selected=selected;obj.includeReview=f.has('includeReview');regenerate(obj);if(!t)db.trips.push(obj);tab='packing';tripId=obj.id;changed(t?'Packing list updated':'Packing list created')},t?'Update list':'Create list')}
function entryRow(e,t){return `<div class="check-row ${e.packed?'packed':''}"><label><input type="checkbox" data-check="entry" ${attr('id',e.itemId)} ${e.packed?'checked':''}><span class="grow"><span class="item-name">${esc(e.name)}</span>${e.review?' '+pill('Review','review'):''}${db.settings.showSources?`<div class="muted">${esc(e.sources.join(' · '))}</div>`:''}</span></label>${btn('× '+e.qty,'entry-menu',attr('id',e.itemId)+' aria-label="Edit quantity and options for '+esc(e.name)+'"','secondary mini qty-button')}</div>`}
function renderTrip(t){const [n,total]=progress(t);const items=t.entries.filter(e=>!e.bagId),bags=new Map();for(const e of t.entries.filter(e=>e.bagId)){if(!bags.has(e.bagId))bags.set(e.bagId,[]);bags.get(e.bagId).push(e)}const groups=new Map();for(const e of items){if(!groups.has(e.category))groups.set(e.category,[]);groups.get(e.category).push(e)}const order=(a,b)=>Number(a.packed)-Number(b.packed)||a.name.localeCompare(b.name,'en-GB');let content='';for(const [cat,entries] of [...groups].sort((a,b)=>a[0].localeCompare(b[0]))){content+=`<div class="category">${esc(cat)}</div><div class="panel tight">${entries.sort(order).map(e=>entryRow(e,t)).join('')}</div>`}for(const [bid,entries] of bags){const complete=entries.every(e=>e.packed),pc=entries.filter(e=>e.packed).length;content+=`<div class="panel tight"><div class="bag-head row"><label><input type="checkbox" data-check="bag" ${attr('id',bid)} ${complete?'checked':''} ${pc&&!complete?'data-partial="true"':''}><span>${esc(entries[0].bagName)}<div class="muted">${pc}/${entries.length} packed</div></span></label>${btn(expanded.has(bid)?'Show':'Hide','toggle-bag',attr('id',bid),'ghost mini')}</div><div class="bag-body" ${expanded.has(bid)?'hidden':''}>${entries.sort(order).map(e=>entryRow(e,t)).join('')}</div></div>`}
 return `<div class="row spread">${btn('‹ All lists','back','','ghost')}${t.archived?pill('Archived','neutral'):''}</div><div class="panel hero"><div class="row spread"><div class="grow"><h2>${esc(t.name)}</h2><div>${t.selectedNames.map(s=>pill(s)).join('')}</div></div>${btn('Edit','edit-trip','','secondary mini')}</div><div class="row spread"><strong>${n} of ${total} packed</strong><span class="muted">${total?Math.round(n/total*100):0}%</span></div>${bar(n,total)}${t.includeReview?'<div class="notice">Provisional items are included. Check the Review labels.</div>':([...selectedClosure(t.selected)].some(a=>by(db.activities,a)?.status==='partial')?'<div class="notice">One or more historical definitions are incomplete. Provisional items are currently excluded. Use Edit to include and review them.</div>':'')}</div><div class="row wrap">${btn('+ Item','add-trip-item','','primary')}${btn('Copy list','copy-trip')}${btn('Options','trip-options')}</div><label class="option"><input type="checkbox" data-check="sources" ${db.settings.showSources?'checked':''}> Show why each item is included</label>${content||'<div class="panel empty">Nothing matches these activities. Add items or edit the activity links.</div>'}${t.removed.length?`<p class="muted">${t.removed.length} excluded from this packing instance. ${btn('Restore exclusions','restore-exclusions','','ghost mini')}</p>`:''}`}
function renderItems(){const matches=sort(db.items).filter(i=>(i.name+' '+i.category).toLowerCase().includes(search.toLowerCase()));const rows=matches.map(i=>{const rs=db.rules.filter(r=>r.targetType==='item'&&r.targetId===i.id),bs=db.bags.filter(b=>b.members.some(m=>m.itemId===i.id));return `<div class="catalogue-row"><div class="grow"><strong>${esc(i.name)}</strong><div class="muted">${esc(i.category)} · Default × ${i.defaultQty??1} · ${rs.length} rule${rs.length===1?'':'s'}${bs.length?' · '+esc(bs.map(b=>b.name).join(', ')):''}</div></div>${btn('Edit','edit-item',attr('id',i.id),'secondary mini')}</div>`}).join('');return `<div class="row spread"><div><h2>Items</h2><p>Each item is stored once.</p></div><div class="row wrap">${btn('Categories','manage-categories','','secondary mini')}${btn('+ Item','add-item','','primary')}</div></div><div class="row wrap container-shortcut">${btn('Containers ('+db.bags.length+')','manage-containers','','secondary')}</div><input id="search" type="search" placeholder="Search items" value="${esc(search)}" aria-label="Search items"><p class="muted">${matches.length} of ${db.items.length} items</p><div id="catalogue" class="panel tight">${rows||'<div class="empty">No matching items.</div>'}</div>`}
function itemForm(item,initialCategory,returnCategory){const direct=db.rules.filter(r=>r.targetType==='item'&&r.targetId===item?.id&&r.all.length===1&&!r.none.length&&!r.review);modal(item?'Edit item':'New item',field('Item name','name',item?.name||'')+categoryField('Category',item?.category||initialCategory||'Other')+qtyField('Default quantity','defaultQty',item?.defaultQty??1)+`<div class="field"><span class="field-label">Always include for these activities (simple confirmed links)</span>${choices('direct',activityOptions(),direct.map(r=>r.all[0]))}</div><p class="muted">Conditional rules and provisional links are managed separately.</p>${item?`<div class="row wrap">${btn('View rules','item-rules',attr('id',item.id),'secondary mini')}${btn('Delete item','delete-item',attr('id',item.id),'danger mini')}</div>`:''}`,f=>{const name=req(value(f,'name'),'Enter an item name.');checkUnique(db.items,name,item?.id);const obj=item||{id:id()};const category=categoryValue(f),defaultQty=readQty(f,'defaultQty',1);obj.name=name;assignCatalogueCategory('item',obj,category);obj.defaultQty=defaultQty;if(!item)db.items.push(obj);const wanted=f.getAll('direct');db.rules=db.rules.filter(r=>!(r.targetType==='item'&&r.targetId===obj.id&&r.all.length===1&&!r.none.length&&!r.review&&!wanted.includes(r.all[0])));for(const aid of wanted)ensureDirect('item',obj.id,aid);changed('Item saved');if(returnCategory!==undefined)categoryContents(returnCategory)})}
function ensureDirect(type,target,aid){if(!db.rules.some(r=>r.targetType===type&&r.targetId===target&&r.all.length===1&&r.all[0]===aid&&!r.none.length&&!r.review))db.rules.push({id:id(),targetType:type,targetId:target,all:[aid],none:[],review:false})}
function renderActivities(){const aRows=sort(db.activities).map(a=>{const rs=db.rules.filter(r=>r.all.includes(a.id));return `<div class="catalogue-row"><div class="grow"><strong>${esc(a.name)} ${a.status==='partial'?pill('Partial','review'):''}</strong><div class="muted">${esc(a.kind)} · ${rs.length} rule${rs.length===1?'':'s'}${a.implies.length?' · includes '+esc(a.implies.map(aName).join(', ')):''}</div></div>${btn('Pack','quick-pack',attr('id',a.id),'primary mini')}${btn('Edit','edit-activity',attr('id',a.id),'secondary mini')}</div>`}).join('');return `<div class="row spread"><div><h2>Activities</h2><p>Manage reusable contexts and their items.</p></div>${btn('+ Activity','add-activity','','primary')}</div><div class="panel tight">${aRows||'<div class="empty">Create your first activity.</div>'}</div><div class="section row spread"><h3>Containers</h3>${btn('+ Bag','add-bag','','secondary mini')}</div><div class="panel tight">${renderContainerRows(db.bags)}</div><div class="section row spread"><h3>Inclusion rules</h3>${btn('+ Rule','add-rule','','secondary mini')}</div><p class="muted">Conditional links, exclusions and provisional items. Tap a rule to edit or confirm it.</p>${renderRules(db.rules)}`}
function renderRules(rules){return `<div class="panel tight">${[...rules].sort((a,b)=>tName(a).localeCompare(tName(b))).map(r=>`<div class="catalogue-row"><div class="grow"><strong>${esc(tName(r))} ${r.review?pill('Review','review'):''}</strong><span class="muted">${esc(reason(r))}${r.targetType==='item'&&r.qty?' · × '+r.qty:''}</span></div>${btn('Edit','edit-rule',attr('id',r.id),'secondary mini')}</div>`).join('')||'<div class="empty">No rules.</div>'}</div>`}
function activityDraftItem(draft,name,category,qty){
 name=String(name||'').trim();req(name&&name.length<=1000,'Enter a new item name (up to 1000 characters).');
 req(![...db.items,...draft.values()].some(i=>i.name.trim().toLowerCase()===name.toLowerCase()),'That item already exists. Select it from the existing items instead.');
 req(categoryList().includes(category),'Choose a category.');
 req(isQty(qty),'Quantity must be a whole number between 1 and 999.');
 const item={id:id(),name,category,defaultQty:qty};draft.set(item.id,item);return item;
}
function commitActivityDraft(a,draft,f){
 const name=req(value(f,'name'),'Enter a name.');checkUnique(db.activities,name,a?.id);
 req(name.length<=1000,'Activity name is too long.');
 const implies=uniq(f.getAll('implies')),kind=value(f,'kind'),wanted=uniq(f.getAll('direct'));
 req(['Activity','Context','Preset'].includes(kind),'Invalid activity type.');
 req(implies.every(x=>by(db.activities,x)),'An included activity no longer exists.');
 if(a)req(!selectedClosure(implies).has(a.id),'This would create a circular activity relationship.');
 req(wanted.every(i=>by(db.items,i)||draft.has(i)),'A selected item no longer exists.');
 const created=[...draft.values()].filter(i=>wanted.includes(i.id));
 for(const i of created)checkUnique(db.items,i.name);
 const obj=a||{id:id()};
 Object.assign(obj,{name,kind,notes:value(f,'notes'),status:f.has('partial')?'partial':'confirmed',implies});
 db.items.push(...created);if(!a)db.activities.push(obj);
 db.rules=db.rules.filter(r=>!(r.targetType==='item'&&r.targetId&&r.all.length===1&&r.all[0]===obj.id&&!r.none.length&&!r.review&&!wanted.includes(r.targetId)));
 for(const iid of wanted)ensureDirect('item',iid,obj.id);
 return obj;
}
function activityForm(a){
 const draft=new Map(),direct=db.rules.filter(r=>r.targetType==='item'&&r.all.length===1&&r.all[0]===a?.id&&!r.none.length&&!r.review);
 const cats=categoryList(),defaultCat=cats.includes('Other')?'Other':cats[0];
 modal(a?'Edit activity':'New activity',field('Name','name',a?.name||'')+
 '<div class="field"><span class="field-label">Type</span>'+optionSelect('kind',[['Activity','Activity'],['Context','Context'],['Preset','Preset']],a?.kind||'Activity')+'</div>'+
 textArea('Notes / provenance','notes',a?.notes||'')+
 '<label class="option"><input type="checkbox" name="partial" '+(a?.status==='partial'?'checked':'')+'> Historical definition incomplete</label>'+
 '<div class="field"><span class="field-label">Also include these activities / contexts</span>'+choices('implies',activityOptions().filter(x=>x.id!==a?.id),a?.implies||[])+'</div>'+
 '<div class="field"><span class="field-label">Confirmed direct items</span><p class="muted">Select existing items or create new ones below.</p>'+choices('direct',sort(db.items),direct.map(r=>r.targetId))+'</div>'+
 '<details class="bag-create-item" open><summary>+ Create new item</summary><div class="field"><label for="activity-item-name">Item name</label><input id="activity-item-name" type="text" maxlength="1000" autocomplete="off" placeholder="New item name"></div>'+
 '<div class="field"><label for="activity-item-category">Category</label><select id="activity-item-category">'+cats.map(c=>'<option value="'+esc(c)+'" '+(c===defaultCat?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select></div>'+
 '<div class="field"><label for="activity-item-qty">Default quantity</label><input id="activity-item-qty" type="number" inputmode="numeric" min="1" max="999" step="1" value="1"></div>'+
 '<button type="button" class="secondary" data-activity-action="add">+ Add to activity</button><p class="muted">New items are saved to your catalogue when you save this activity. You can add several without leaving this screen.</p><div id="activity-draft-items"></div></details>'+
 (a?'<div class="row wrap">'+btn('View linked rules','activity-rules',attr('id',a.id),'secondary mini')+btn('Delete activity','delete-activity',attr('id',a.id),'danger mini')+'</div>':''),
 f=>{
 req(!$('#activity-item-name').value.trim(),'You have an unfinished new item. Tap + Add to activity or clear its name before saving.');
 commitActivityDraft(a,draft,f);changed('Activity saved');
 },'Save activity');
 const body=$('#modalBody'),list=$('#activity-draft-items');
 body.onclick=e=>{
 const b=e.target.closest('[data-activity-action]');if(!b)return;e.preventDefault();
 const error=$('#modalError');error.textContent='';
 try{
 if(b.dataset.activityAction==='add'){
 const name=$('#activity-item-name'),cat=$('#activity-item-category'),qty=$('#activity-item-qty');
 const item=activityDraftItem(draft,name.value,cat.value,Number(qty.value));
 list.insertAdjacentHTML('beforeend','<div class="row spread bag-member"><label class="option grow"><input type="checkbox" name="direct" value="'+esc(item.id)+'" checked><span>'+esc(item.name)+' · × '+item.defaultQty+'<span class="muted"> · '+esc(item.category)+'</span></span></label><button type="button" class="danger mini" data-activity-action="remove" '+attr('id',item.id)+'>Remove</button></div>');
 name.value='';qty.value='1';name.focus();
 }else if(b.dataset.activityAction==='remove'){draft.delete(b.dataset.id);b.closest('.bag-member').remove()}
 }catch(err){error.textContent=err.message;error.scrollIntoView?.({block:'nearest'})}
 };
}
function renderContainerRows(bags){
 return sort(bags).map(b=>{
 const names=sort(uniq(b.members.map(m=>m.itemId)).map(i=>by(db.items,i)).filter(Boolean)).map(i=>i.name);
 return '<div class="catalogue-row container-catalogue"><div class="grow"><strong>'+esc(b.name)+'</strong><div class="muted">'+names.length+' '+(names.length===1?'item':'items')+'</div>'+(names.length?'<div class="muted container-preview">'+esc(names.slice(0,4).join(', '))+(names.length>4?' · +'+(names.length-4)+' more':'')+'</div>':'')+'</div>'+btn('Edit contents','edit-bag',attr('id',b.id),'secondary mini')+'</div>';
 }).join('')||'<div class="empty">No containers yet.</div>';
}
function containerManager(category){
 const bags=category===undefined?db.bags:db.bags.filter(b=>b.category===category);
 modal(category===undefined?'Containers':'Containers: '+category,
 btn('+ New container','add-bag',category===undefined?'':attr('category',category),'primary')+'<p class="muted">Open a container to see and change what belongs in it.</p><div class="panel tight">'+renderContainerRows(bags)+'</div>',()=>{},'Done');
}
function bagDraft(b){
 return {members:new Map((b?.members||[]).map(m=>[m.id,{...m,all:[...m.all],none:[...m.none]}])),newItems:new Map()};
}
function draftItem(d,iid){return by(db.items,iid)||d.newItems.get(iid)}
function draftAdd(d,iid,template){
 req(draftItem(d,iid),'Select an item first.');
 if(!template)req(![...d.members.values()].some(m=>m.itemId===iid),'This item is already in the container. Edit its existing membership.');
 const m=template?{...template,id:id(),all:[...template.all],none:[...template.none]}:{id:id(),itemId:iid,all:[],none:[],review:false};
 d.members.set(m.id,m);return m;
}
function draftNewItem(d,name,category){
 name=String(name||'').trim();
 req(name&&name.length<=1000,'Enter an item name (up to 1000 characters).');
 req(![...db.items,...d.newItems.values()].some(i=>i.name.trim().toLowerCase()===name.toLowerCase()),'That item already exists. Add it from the existing items list instead.');
 req(categoryList().includes(category),'Choose an existing category.');
 const item={id:id(),name,category,defaultQty:1};
 d.newItems.set(item.id,item);return draftAdd(d,item.id);
}
function bagMemberSummary(m,item){
 const condition=(m.all.length?'Requires '+m.all.map(aName).join(' + '):'Always included')+(m.none.length?' · Except '+m.none.map(aName).join(', '):'')+(m.review?' · Provisional':'');
 return '× '+(m.qty??item?.defaultQty??1)+' · '+condition;
}
function bagMemberFields(m,item){
 const key='member-'+m.id;
 return '<div class="bag-member" '+attr('member',m.id)+'><div class="row spread bag-member-heading"><div class="grow"><strong>'+esc(item?.name||'Missing item')+'</strong><div class="muted" data-member-summary>'+esc(bagMemberSummary(m,item))+'</div></div><button type="button" class="danger mini" data-bag-action="remove" '+attr('id',m.id)+' aria-label="Remove '+esc(item?.name||'item')+' from container">Remove</button></div><details class="bag-member-details"><summary>Edit quantity &amp; conditions</summary>'+qtyField('Quantity in this container (blank uses default × '+(item?.defaultQty??1)+')',key+'-qty',m.qty,true)+'<div class="field"><span class="field-label">Include when all of these are selected (leave empty for always)</span>'+choices(key+'-all',activityOptions(),m.all)+'</div><div class="field"><span class="field-label">Exclude if any of these are selected</span>'+choices(key+'-none',activityOptions(),m.none)+'</div><label class="option"><input type="checkbox" name="'+esc(key+'-review')+'" '+(m.review?'checked':'')+'> Provisional — needs review</label><button type="button" class="secondary mini" data-bag-action="another" '+attr('id',m.id)+'>Add another condition for this item</button></details></div>';
}
function readBagMember(m,f){
 const key='member-'+m.id,all=f.getAll(key+'-all'),none=f.getAll(key+'-none');
 checkConditions(all,none,true);
 req([...all,...none].every(a=>by(db.activities,a)),'Unknown activity in container condition.');
 const qty=readQty(f,key+'-qty',undefined),out={...m,all,none,review:f.has(key+'-review')};
 if(qty===undefined)delete out.qty;else out.qty=qty;
 return out;
}
function commitBagDraft(b,d,f){
 const name=req(value(f,'name'),'Enter a container name.');checkUnique(db.bags,name,b?.id);
 req(name.length<=1000,'Container name is too long.');
 const category=categoryValue(f),members=[...d.members.values()].map(m=>readBagMember(m,f));
 const used=new Set(members.map(m=>m.itemId));
 req(members.every(m=>draftItem(d,m.itemId)),'A container item no longer exists.');
 const created=[...d.newItems.values()].filter(i=>used.has(i.id));
 for(const i of created)checkUnique(db.items,i.name);
 const obj=b||{id:id(),members:[]};
 Object.assign(obj,{name,members});assignCatalogueCategory('bag',obj,category);
 db.items.push(...created);if(!b)db.bags.push(obj);
 return obj;
}
function bagForm(b,initialCategory,returnCategory){
 const d=bagDraft(b),initial=[...d.members.values()].sort((a,b)=>String(draftItem(d,a.itemId)?.name||'').localeCompare(String(draftItem(d,b.itemId)?.name||''),'en-GB'));
 const cats=categoryList(),defaultCat=cats.includes('Other')?'Other':cats[0];
 modal(b?'Edit '+b.name:'New container',field('Container name','name',b?.name||'')+categoryField('Category',b?.category||initialCategory||'Bags')+
 '<div class="row spread bag-contents-heading"><h3>Contents</h3><span class="muted" id="bag-draft-count"></span></div><p class="muted">These are the actual items in this container. Expand an item to edit its quantity and inclusion conditions.</p><div class="panel tight bag-members-panel" id="bag-draft-members">'+initial.map(m=>bagMemberFields(m,draftItem(d,m.itemId))).join('')+'</div><p id="bag-draft-empty" class="muted">This container is empty.</p>'+
 '<div class="field"><label for="bag-draft-existing">Add an existing item</label><select id="bag-draft-existing" aria-label="Choose an item to add"></select><button type="button" class="secondary" data-bag-action="add">+ Add item</button></div>'+
 '<details class="bag-create-item"><summary>Create and add a new item</summary><div class="field"><label for="bag-new-name">New item name</label><input id="bag-new-name" type="text" maxlength="1000" autocomplete="off" placeholder="Item name"></div><div class="field"><label for="bag-new-category">Item category</label><select id="bag-new-category">'+cats.map(c=>'<option value="'+esc(c)+'" '+(c===defaultCat?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select></div><button type="button" class="secondary" data-bag-action="create">Create &amp; add</button></details>'+
 '<p class="muted">Changes take effect when you tap Save container. Removing an item here only removes it from this container. Existing packing instances keep their saved contents until regenerated.</p>'+
 (b?'<div class="row wrap">'+btn('Delete container','delete-bag',attr('id',b.id),'danger mini')+'</div>':''),f=>{commitBagDraft(b,d,f);changed('Container saved');if(returnCategory!==undefined)categoryContents(returnCategory)},'Save container');
 const body=$('#modalBody'),rows=$('#bag-draft-members');
 function refresh(){
 const members=[...d.members.values()],used=new Set(members.map(m=>m.itemId)),available=sort([...db.items,...d.newItems.values()]).filter(i=>!used.has(i.id)),select=$('#bag-draft-existing');
 const current=select.value;
 select.innerHTML='<option value="">Choose an item</option>'+available.map(i=>'<option value="'+esc(i.id)+'">'+esc(i.name)+' · '+esc(i.category)+'</option>').join('');
 if(available.some(i=>i.id===current))select.value=current;
 select.disabled=!available.length;
 $('#bag-draft-count').textContent=used.size+' '+(used.size===1?'item':'items')+(members.length>used.size?' · '+members.length+' rules':'');
 $('#bag-draft-empty').hidden=members.length>0;rows.hidden=!members.length;
 }
 function insert(m,open=false){
 rows.insertAdjacentHTML('beforeend',bagMemberFields(m,draftItem(d,m.itemId)));
 if(open)rows.lastElementChild.querySelector('details').open=true;
 refresh();
 }
 body.onclick=e=>{
 const button=e.target.closest('[data-bag-action]');if(!button)return;
 e.preventDefault();
 const action=button.dataset.bagAction,mid=button.dataset.id,error=$('#modalError');error.textContent='';
 try{
 if(action==='add'){insert(draftAdd(d,$('#bag-draft-existing').value))}
 else if(action==='create'){const m=draftNewItem(d,$('#bag-new-name').value,$('#bag-new-category').value);insert(m);$('#bag-new-name').value=''}
 else if(action==='remove'){req(d.members.has(mid),'Item not found.');d.members.delete(mid);button.closest('.bag-member').remove();refresh()}
 else if(action==='another'){const m=req(d.members.get(mid),'Item not found.');const copy=readBagMember(m,formData($('#modalForm')));insert(draftAdd(d,m.itemId,copy),true)}
 }catch(err){error.textContent=err.message;error.scrollIntoView?.({block:'nearest'})}
 };
 body.onchange=e=>{
 const row=e.target.closest('[data-member]');if(!row)return;
 const m=d.members.get(row.dataset.member);if(!m)return;
 try{row.querySelector('[data-member-summary]').textContent=bagMemberSummary(readBagMember(m,formData($('#modalForm'))),draftItem(d,m.itemId))}catch{}
 };
 refresh();
}
function memberList(b){return bagForm(b)}
function memberForm(b,m){modal(m?'Edit container content':'Add container content',`<div class="field"><span class="field-label">Item</span>${optionSelect('itemId',[['','Select an item'],...sort(db.items).map(i=>[i.id,i.name])],m?.itemId||'')}</div>${qtyField('Quantity override (optional)','qty',m?.qty,true)}${conditionFields(m||{},true)}${m?btn('Remove this membership','delete-member',attr('bag',b.id)+' '+attr('id',m.id),'danger mini'):''}`,f=>{const all=f.getAll('all'),none=f.getAll('none');checkConditions(all,none,true);const obj=m||{id:id()};Object.assign(obj,{itemId:req(value(f,'itemId'),'Select an item.'),all,none,review:f.has('review')});const qty=readQty(f,'qty',undefined);if(qty===undefined)delete obj.qty;else obj.qty=qty;if(!m)b.members.push(obj);changed('Container content saved')})}
function ruleForm(r,defaults={}){const opts=[['','Choose an item or container'],...sort(db.items).map(i=>['item:'+i.id,i.name+' (item)']),...sort(db.bags).map(b=>['bag:'+b.id,b.name+' (container)'])];modal(r?'Edit inclusion rule':'New inclusion rule',`<div class="field"><span class="field-label">Include</span>${optionSelect('target',opts,r?r.targetType+':'+r.targetId:defaults.target||'')}</div>${qtyField('Quantity override for an item (optional)','qty',r?.qty,true)}<p class="muted">If several activities require the same item, the highest applicable quantity is used. Containers use their individual contents quantities.</p>${conditionFields(r||defaults)}${r?btn('Delete rule','delete-rule',attr('id',r.id),'danger mini'):''}`,f=>{const [targetType,targetId]=req(value(f,'target'),'Choose a target.').split(':');const all=f.getAll('all'),none=f.getAll('none');checkConditions(all,none);const obj=r||{id:id()};const qty=readQty(f,'qty',undefined);req(targetType==='item'||qty===undefined,'Set quantities for individual contents instead of a container.');Object.assign(obj,{targetType,targetId,all,none,review:f.has('review')});if(qty===undefined)delete obj.qty;else obj.qty=qty;if(!r)db.rules.push(obj);changed('Rule saved')})}
function addTripItem(t){const available=sort(db.items).filter(i=>!t.entries.some(e=>e.itemId===i.id));modal('Add to packing list',`<div class="field"><span class="field-label">Existing item (optional)</span>${optionSelect('existing',[['','Create a new item instead'],...available.map(i=>[i.id,i.name])],'',false)}</div>${field('New item name (if not using an existing item)','name','',false)}${categoryField('Category for a new item','Other')+qtyField('Quantity for this list (optional)','qty',undefined,true) }<div class="field"><span class="field-label">Keep for future use?</span>${optionSelect('mode',[['once','This packing instance only'],['catalogue','Save to item catalogue'],['permanent','Always include for selected activities']],'once')}</div><div class="field"><span class="field-label">For permanent inclusion, choose activities</span>${choices('permanent',activityOptions(),[])}</div>`,f=>{let item=by(db.items,value(f,'existing'));const mode=value(f,'mode'),permanent=f.getAll('permanent');if(mode==='permanent')req(permanent.length,'Choose at least one activity for permanent inclusion.');if(!item){const name=req(value(f,'name'),'Enter a new item name or select an existing item.');const existing=db.items.find(i=>i.name.toLowerCase()===name.toLowerCase());item=existing||{id:id(),name,category:categoryValue(f),defaultQty:readQty(f,'qty',1)};}req(!t.entries.some(e=>e.itemId===item.id||e.name.toLowerCase()===item.name.toLowerCase()),'That item is already in this packing list.');if(mode!=='once'&&!by(db.items,item.id))db.items.push(item);if(mode==='permanent'){if(!by(db.items,item.id))db.items.push(item);for(const aid of permanent)ensureDirect('item',item.id,aid)}const qty=readQty(f,'qty',item.defaultQty??1);t.removed=t.removed.filter(x=>x!==item.id);t.entries.push({itemId:item.id,name:item.name,category:item.category,qty,qtyOverride:true,packed:false,manual:true,sources:[mode==='permanent'?'Added to reusable activities':'Added for this packing instance'],review:false,bagId:null,bagName:null});changed('Item added')})}
function entryMenu(t,e){const item=by(db.items,e.itemId);modal(e.name,`<div class="field"><label>Quantity <input type="number" name="qty" min="1" max="999" value="${e.qty}" required></label></div><p class="muted">${esc(e.sources.join(' · '))}</p><div class="stack">${btn('Remove from this packing instance','remove-entry',attr('id',e.itemId),'danger')}${item?btn('Edit reusable item','edit-item',attr('id',item.id)):''}</div>`,f=>{const qty=readQty(f,'qty',1);if(e.qty!==qty)e.packed=false;e.qty=qty;e.qtyOverride=true;changed('Quantity saved')})}
function tripOptions(t){modal('Packing options',`<div class="stack">${btn('Regenerate from master lists','regenerate')}${btn('Duplicate packing list','duplicate-trip')}${btn(t.archived?'Restore to current lists':'Archive this list','archive-trip')}${btn('Delete this packing list','delete-trip','','danger')}</div><p class="muted">Existing lists are snapshots. Regeneration keeps manual additions, exclusions, quantities and ticks for matching items.</p>`,()=>{},'Done')}
function renderSettings(){return `<h2>Settings</h2><p>Your catalogue and packing history stay on this device.</p><div class="panel"><h3>Categories</h3><p>Add, rename or merge your packing categories.</p>${btn('Manage categories','manage-categories')}</div><div class="panel"><h3>Data and backups</h3><p>Export everything to JSON, including your personal data and packing history. Importing replaces the current data.</p><div class="row wrap">${btn('Export backup','export','','primary')}${btn('Import JSON','import')}${btn('Reset all data','reset','','danger mini')}</div></div><div class="panel"><h3>Install on your iPhone</h3><p>Once hosted over HTTPS, open in Safari and use Share → Add to Home Screen. The app caches itself for offline use after a successful initial visit.</p><p class="muted">No account, AI or automatic sync. Export a backup regularly. Clearing browser or website data may remove your lists.</p>${btn('Request persistent storage','persist-storage')}</div><p class="muted">Pack &amp; Go · Version 1.1.5</p>`}
function deleteConfirm(label,fn){modal('Delete '+label,`<p>This is permanent for your current catalogue or packing instance. Export a backup first if needed.</p>`,()=>{fn();changed('Deleted')},'Delete')}
function closeModal(){if($('#dialog').open)$('#dialog').close()}
function download(data,filename,type='application/json'){const blob=new Blob([data],{type});const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}
async function copyTrip(t){const groups=new Map();for(const e of t.entries){const group=e.bagName||e.category;if(!groups.has(group))groups.set(group,[]);groups.get(group).push(e.name+(e.qty>1?' × '+e.qty:''))}const txt=t.name+'\n\n'+[...groups].map(([g,rows])=>g+'\n'+rows.join('\n')).join('\n\n');try{await navigator.clipboard.writeText(txt);toast('Copied — ready for Apple Notes')}catch{modal('Copy packing list',`<textarea rows="12" readonly>${esc(txt)}</textarea><p>Select and copy the text.</p>`,()=>{},'Done')}}
function validate(data){const arr=(v,n)=>{req(Array.isArray(v),n+' must be an array.');return v},str=(v,n)=>req(typeof v==='string'&&v.length>0&&v.length<=1000,n+' is invalid.');req(data&&data.version===1,'Unsupported backup version.');for(const k of ['items','activities','bags','rules','trips']){arr(data[k],k);const ids=new Set();for(const x of data[k]){req(x&&typeof x==='object','Invalid '+k+' record.');str(x.id,'ID');req(!ids.has(x.id),'Duplicate '+k+' ID.');ids.add(x.id)}}const ais=new Set(data.activities.map(a=>a.id)),iis=new Set(data.items.map(i=>i.id)),bis=new Set(data.bags.map(b=>b.id));const refs=(list,set,n)=>arr(list,n).forEach(x=>req(set.has(x),'Unknown '+n+' reference.'));const conditions=r=>{refs(r.all,ais,'required activity');refs(r.none,ais,'excluded activity');req(!r.all.some(x=>r.none.includes(x)),'Conflicting conditions.');req(typeof r.review==='boolean','Invalid review flag.');req(r.qty===undefined||isQty(r.qty),'Invalid quantity override.')};for(const i of data.items){str(i.name,'Item name');str(i.category,'Category');req(i.defaultQty===undefined||isQty(i.defaultQty),'Invalid default quantity.')}for(const a of data.activities){str(a.name,'Activity name');req(['Activity','Context','Preset'].includes(a.kind),'Invalid activity type.');refs(a.implies,ais,'included activity');req(!a.implies.includes(a.id),'Circular activity.');}for(const a of data.activities){const seen=new Set(),visit=x=>{if(seen.has(x))return;seen.add(x);for(const y of by(data.activities,x).implies)visit(y)};for(const x of a.implies)visit(x);req(!seen.has(a.id),'Circular activity relationships.')}for(const b of data.bags){str(b.name,'Bag name');arr(b.members,'Bag members');const ids=new Set();for(const m of b.members){str(m.id,'Membership ID');req(!ids.has(m.id),'Duplicate membership.');ids.add(m.id);req(iis.has(m.itemId),'Unknown container item.');conditions(m)}}for(const r of data.rules){req(r.targetType==='item'?iis.has(r.targetId):r.targetType==='bag'&&bis.has(r.targetId),'Unknown rule target.');conditions(r);req(r.all.length,'Rule requires an activity.')}for(const t of data.trips){str(t.name,'Packing name');arr(t.selected,'Selected activities');arr(t.selectedNames,'Activity names').forEach(n=>str(n,'Activity name'));arr(t.removed,'Excluded items');str(t.updatedAt,'Updated date');arr(t.entries,'Packing entries');const seen=new Set();for(const e of t.entries){str(e.itemId,'Packing item ID');req(!seen.has(e.itemId),'Duplicate packing entry.');seen.add(e.itemId);str(e.name,'Packing item');str(e.category,'Packing category');req(Number.isInteger(e.qty)&&e.qty>0&&e.qty<=999,'Invalid quantity.');req(typeof e.packed==='boolean','Invalid packing flag.');arr(e.sources,'Sources').forEach(s=>str(s,'Source'));}}data.notes=Array.isArray(data.notes)?data.notes.filter(n=>typeof n==='string'):[];data.settings={showSources:!!data.settings?.showSources};return syncCategories(data)}
function importData(data){validate(data);modal('Import personal data',`<p>This file contains ${data.items.length} items, ${data.activities.length} activities, ${data.bags.length} containers and ${data.trips.length} packing instances.</p><p><strong>Import replaces all existing data on this device.</strong> Export a backup first if you need to keep it.</p>`,()=>{db=data;tripId=null;tab='packing';search='';changed('Personal data imported')},'Import')}
$('#modalForm').addEventListener('submit',e=>{e.preventDefault();try{const callback=modalAction;callback?.(formData(e.currentTarget));if(callback===modalAction)closeModal()}catch(err){$('#modalError').textContent=err.message}});
$('#importFile').addEventListener('change',async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{req(file.size<=10*1024*1024,'The backup is too large.');importData(JSON.parse(await file.text()))}catch(err){toast('Import failed: '+err.message)}});
function openRuleView(title,rules){modal(title,renderRules(rules),()=>{},'Done')}
function action(act,d){const t=activeTrip();const getItem=()=>by(db.items,d.id),getActivity=()=>by(db.activities,d.id),getBag=()=>by(db.bags,d.id),getRule=()=>by(db.rules,d.id);switch(act){
case 'start-trip-selection':selectingTrips=true;selectedTripIds.clear();render();return;case 'cancel-trip-selection':clearTripSelection();render();return;case 'select-all-trips':if(selectingTrips){selectedTripIds=new Set(currentTrips().map(t=>t.id));render()}return;case 'deselect-all-trips':selectedTripIds.clear();render();return;case 'delete-selected-trips':return bulkDeleteTrips();case 'quick-pack':return quickPack(d.id);case 'manage-categories':return categoryManager();case 'category-contents':return categoryContents(d.id);case 'category-move-in':return categoryMoveIn(d.category);case 'category-new-item':return itemForm(undefined,d.category,d.category);case 'category-edit-item':return itemForm(getItem(),d.category,d.category);case 'category-new-bag':return bagForm(undefined,d.category,d.category);case 'category-edit-bag':return bagForm(getBag(),d.category,d.category);case 'add-category':return categoryForm();case 'rename-category':return categoryForm(d.id);case 'delete-category':return deleteCategory(d.id);case 'new-trip':return tripForm();case 'open-trip':tripId=d.id;expanded=new Set();render();return;case 'back':tripId=null;render();return;case 'edit-trip':return tripForm(t);case 'add-trip-item':return addTripItem(t);case 'copy-trip':return copyTrip(t);case 'trip-options':return tripOptions(t);case 'toggle-bag':expanded.has(d.id)?expanded.delete(d.id):expanded.add(d.id);render();return;case 'entry-menu':return entryMenu(t,t.entries.find(e=>e.itemId===d.id));case 'remove-entry':t.removed=uniq([...t.removed,d.id]);t.entries=t.entries.filter(e=>e.itemId!==d.id);changed('Removed from this packing list');return;case 'restore-exclusions':t.removed=[];regenerate(t);changed('Exclusions restored');return;case 'regenerate':regenerate(t);changed('Packing list regenerated');return;case 'duplicate-trip':{const copy=JSON.parse(JSON.stringify(t));copy.id=id();copy.name=t.name+' (copy)';copy.entries.forEach(e=>e.packed=false);copy.archived=false;copy.createdAt=copy.updatedAt=new Date().toISOString();db.trips.push(copy);tripId=copy.id;changed('Packing list duplicated');return}case 'archive-trip':t.archived=!t.archived;tripId=null;changed(t.archived?'Archived':'Restored');return;case 'delete-trip':return deleteConfirm(t.name,()=>{db.trips=db.trips.filter(x=>x.id!==t.id);tripId=null});
case 'add-item':return itemForm();case 'edit-item':return itemForm(getItem());case 'add-activity':return activityForm();case 'edit-activity':return activityForm(getActivity());case 'manage-containers':return containerManager(d.category);case 'add-bag':return bagForm(undefined,d.category);case 'edit-bag':return bagForm(getBag());case 'add-rule':return ruleForm();case 'edit-rule':return ruleForm(getRule());case 'bag-members':return memberList(getBag());case 'add-member':return memberForm(by(db.bags,d.bag));case 'edit-member':return memberForm(by(db.bags,d.bag),by(by(db.bags,d.bag).members,d.id));case 'delete-member':return deleteConfirm('membership',()=>{const b=by(db.bags,d.bag);b.members=b.members.filter(m=>m.id!==d.id)});case 'item-rules':return openRuleView('Rules: '+getItem().name,db.rules.filter(r=>r.targetType==='item'&&r.targetId===d.id));case 'activity-rules':return openRuleView('Rules: '+getActivity().name,db.rules.filter(r=>r.all.includes(d.id)||r.none.includes(d.id)));case 'delete-rule':return deleteConfirm('rule',()=>db.rules=db.rules.filter(r=>r.id!==d.id));case 'delete-item':return deleteConfirm(getItem().name,()=>{db.items=db.items.filter(i=>i.id!==d.id);db.rules=db.rules.filter(r=>r.targetType!=='item'||r.targetId!==d.id);for(const b of db.bags)b.members=b.members.filter(m=>m.itemId!==d.id)});case 'delete-bag':return deleteConfirm(getBag().name,()=>{db.bags=db.bags.filter(b=>b.id!==d.id);db.rules=db.rules.filter(r=>r.targetType!=='bag'||r.targetId!==d.id)});case 'delete-activity':return deleteConfirm(getActivity().name,()=>{db.activities=db.activities.filter(a=>a.id!==d.id);for(const a of db.activities)a.implies=a.implies.filter(x=>x!==d.id);db.rules=db.rules.filter(r=>!r.all.includes(d.id)&&!r.none.includes(d.id));for(const b of db.bags)b.members=b.members.filter(m=>!m.all.includes(d.id)&&!m.none.includes(d.id));});
case 'import':return $('#importFile').click();case 'export':download(JSON.stringify(db,null,2),'pack-and-go-backup-'+new Date().toISOString().slice(0,10)+'.json');toast('Backup exported');return;case 'reset':return deleteConfirm('all data',()=>{db=blank();tripId=null;tab='packing'});case 'persist-storage':return (async()=>{try{toast(await navigator.storage?.persist?.()?'Persistent storage granted':'Browser did not grant persistent storage. Keep backups.')}catch{toast('Persistent storage unavailable. Keep backups.')}})();}}
document.addEventListener('click',e=>{const close=e.target.closest('[data-close]');if(close){closeModal();return}const n=e.target.closest('[data-tab]');if(n){if(n.dataset.tab==='packing'&&tab==='packing'){tripId=null;expanded=new Set()}clearTripSelection();tab=n.dataset.tab;search='';render();return}const b=e.target.closest('[data-act]');if(b){if(b.closest('dialog'))closeModal();try{action(b.dataset.act,b.dataset)}catch(err){toast(err.message)}}});
document.addEventListener('change',e=>{const c=e.target;if(!c.matches('[data-check]'))return;if(c.dataset.check==='select-trip'){toggleTripSelection(c.dataset.id,c.checked);return}const t=activeTrip();if(c.dataset.check==='sources')db.settings.showSources=c.checked;else if(c.dataset.check==='entry'){const entry=t.entries.find(x=>x.itemId===c.dataset.id);if(entry)entry.packed=c.checked}else if(c.dataset.check==='bag'){t.entries.filter(x=>x.bagId===c.dataset.id).forEach(x=>x.packed=c.checked)}changed();});
document.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;const pos=e.target.selectionStart;render();$('#search').focus();try{$('#search').setSelectionRange(pos,pos)}catch{}}});
const originalRender=render;render=function(){originalRender();document.querySelectorAll('[data-partial]').forEach(el=>el.indeterminate=true)};
async function init(){let fallbackAvailable=false;if(globalThis.PERSONAL_SEED)db=validate(globalThis.PERSONAL_SEED);try{storage=await openStorage();const saved=await readStorage();if(saved)db=validate(saved);else if(globalThis.PERSONAL_SEED)await writeStorage(db)}catch(err){storage=null;try{const saved=localStorage.getItem('pack-and-go-v1');if(saved)db=validate(JSON.parse(saved));localStorage.setItem('pack-and-go-v1',JSON.stringify(db));fallbackAvailable=true}catch{} }$('#storageStatus').textContent=storage?'Saved on device':fallbackAvailable?'Local storage':'Not saved';render();if(location.protocol==='https:'||location.hostname==='localhost'){if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});}}
init();
