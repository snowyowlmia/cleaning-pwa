// 数据与照片只保存在此浏览器；视觉服务只在用户点击时调用本机地址。
const STORAGE='slowTidyState';
const defaults=[{id:'desk',name:'书桌',type:'桌面',done:0,total:8},{id:'wardrobe',name:'衣柜',type:'柜子',done:0,total:10},{id:'entry',name:'玄关',type:'房间',done:0,total:6}];
const cats=['未分类','衣物配件','化妆护肤','文具纸品','电子配件','厨房用品','玩具杂物'];
const NEW_CONTAINER='放入一个新容器';
const SURFACE='留在当前桌面/台面';
const baseDest=['待定（以后再决定）',SURFACE,NEW_CONTAINER];
const defaultHomeRules = [
  { type: 'book', keyword: '', destination: '书架' },
  { type: 'drinkware', keyword: '', destination: '厨房杯子架' }
];
let state;try{state=JSON.parse(localStorage.getItem(STORAGE))||{areas:defaults,active:'desk'}}catch{state={areas:defaults,active:'desk'}}
state.areas||=defaults;state.active||=state.areas[0]?.id;state.memories||=[];state.sessions||=[];state.drafts||={};state.vision||={lastStatus:'未检查'};
let working={before:null,after:null,items:[],source:'manual'},toastTimer,editingSession=null;
const $=s=>document.querySelector(s),uid=()=>Date.now()+'-'+Math.random().toString(36).slice(2,7);
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
if(/iPhone|iPad|iPod/i.test(navigator.userAgent)&&!navigator.standalone)$('#installNote').hidden=false;
const save=()=>{try{localStorage.setItem(STORAGE,JSON.stringify(state));return true}catch(error){setTimeout(()=>toast('本机存储空间不足，当前修改未能保存。可先减少照片记录后重试。'),0);return false}};
const cur=()=>state.areas.find(a=>a.id===state.active)||state.areas[0];
const esc=s=>{let d=document.createElement('div');d.textContent=s||'';return d.innerHTML.replace(/"/g,'&quot;')};
function toast(s){let e=$('#toast');e.textContent=s;e.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove('show'),3300)}
function offerUndo(s,undo){let e=$('#toast');e.textContent=s;let b=document.createElement('button');b.type='button';b.className='undo-button';b.textContent='撤销';b.onclick=()=>{clearTimeout(toastTimer);undo()};e.append(' ',b);e.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove('show'),7000)}
function preview(el,src,label){el.innerHTML=src?'<img src="'+src+'" alt="'+label+'">':'<span>还没有'+label+'</span>';el.classList.toggle('empty',!src)}
function renderAreas(){let a=cur();if(!a)return;state.active=a.id;$('#areaTabs').innerHTML=state.areas.map(x=>'<button class="area-tab '+(x.id===a.id?'active':'')+'" data-id="'+x.id+'">'+esc(x.name)+'<small>'+esc(x.type)+' · '+(x.done||0)+'/'+(x.total||6)+' 小步</small></button>').join('');$('#areaLabel').textContent=a.name+' · '+a.type}
function validContainer(destination){return destination&&destination!==NEW_CONTAINER&&!destination.startsWith('待定')&&!destination.startsWith('留在当前')}
function destFor(item){let exact=state.memories.find(x=>x.item.toLowerCase()===item.name.toLowerCase()&&validContainer(x.destination));if(exact)return exact.destination;let match=state.memories.find(x=>x.category===item.category&&validContainer(x.destination));return match?match.destination:'待定（以后再决定）'}
function suggestionGroups(){return Array.isArray(working.suggestions)?working.suggestions:[]}
function suggestedPlaces(){return [...suggestionGroups().filter(x=>x&&x.name).map(x=>x.name),...working.items.flatMap(x=>Array.isArray(x.placementOptions)?x.placementOptions.map(p=>p?.name):[])].filter(x=>typeof x==='string'&&x&&x!==SURFACE).filter((x,i,a)=>a.indexOf(x)===i)}
function destinations(){return [...baseDest,...suggestedPlaces(),...state.memories.map(x=>x.destination).filter(validContainer)].filter((x,i,a)=>a.indexOf(x)===i)}
function destinationKind(item,destination){if(destination===SURFACE)return 'surface';let option=(item.placementOptions||[]).find(x=>x?.name===destination);if(option)return option.kind;let group=suggestionGroups().find(x=>x?.name===destination);return group?.kind||'container'}
function rememberableContainer(item){return validContainer(item.destination)&&item.destinationKind!=='location'&&item.destinationKind!=='surface'}
function memoryHint(){let m=state.memories.filter(x=>validContainer(x.destination)).slice(-4);$('#memoryBox').innerHTML=m.length?'<strong>我记得你确认过的容器</strong>'+m.map(x=>'“'+esc(x.item)+'” → '+esc(x.destination)).join('　'):'<strong>还没有容器记忆</strong>确认具体容器名后，下次在其他区域遇到相似物品，我会优先建议它。'}
function itemCard(x,i,ds){let choosing=x.destination===NEW_CONTAINER,places=(x.placementOptions||[]).filter(p=>p?.name&&p.name!==x.destination).map(p=>esc(p.name)).join('、'),brandNote=x.brand?(x.brandStatus==='possible'?'可能品牌：':'可见品牌：')+esc(x.brand):'';return '<div class="item-card"><input data-field="name" data-index="'+i+'" value="'+esc(x.name)+'" maxlength="80" aria-label="物品名称或标题" placeholder="具体物品名称或标题"><select data-field="destination" data-index="'+i+'" aria-label="归处">'+ds.map(d=>'<option '+(d===x.destination?'selected':'')+'>'+esc(d)+'</option>').join('')+'</select><button class="remove-item" data-remove="'+i+'">移除</button><select data-field="category" data-index="'+i+'" aria-label="类别">'+cats.map(c=>'<option '+(c===x.category?'selected':'')+'>'+c+'</option>').join('')+'</select><div class="item-detail-fields"><label>照片可见描述<input data-field="description" data-index="'+i+'" value="'+esc(x.description||'')+'" maxlength="180" aria-label="照片可见描述" placeholder="例如：封面文字清楚；蓝色无线键盘"></label><label>品牌（可留空）<input data-field="brand" data-index="'+i+'" value="'+esc(x.brand||'')+'" maxlength="60" aria-label="品牌"></label><label>品牌依据<select data-field="brandStatus" data-index="'+i+'" aria-label="品牌依据"><option value="" '+(!x.brandStatus?'selected':'')+'>未标注</option><option value="visible" '+(x.brandStatus==='visible'?'selected':'')+'>文字/标志可见</option><option value="possible" '+(x.brandStatus==='possible'?'selected':'')+'>可能（外观推测）</option></select></label></div>'+(brandNote?'<p class="brand-note">'+brandNote+'</p>':'')+(places?'<p class="placement-note">也可建议：'+places+'（可改）</p>':'')+(choosing?'<input class="container-name" data-field="containerName" data-index="'+i+'" value="'+esc(x.containerName||'')+'" maxlength="40" placeholder="给这个容器起名，例如：化妆包" aria-label="新容器名称">':'')+'</div>'}
function renderPlan(){let p=$('#planSection');if(!working.before&&!working.items.length&&!working.manualStarted){p.hidden=true;return}p.hidden=false;$('#itemCount').textContent=working.items.length+' 件';let ds=destinations(),groups=suggestionGroups(),used=new Set(),cards=[];for(let group of groups){if(!group||!group.id)continue;let expected=group.kind==='surface'?SURFACE:group.name;let rows=working.items.map((item,index)=>({item,index})).filter(x=>x.item.suggestionGroup===group.id&&x.item.destination===expected);if(!rows.length)continue;rows.forEach(x=>used.add(x.index));let heading=group.kind==='surface'?'建议摆在桌面':group.kind==='location'?'建议放在 '+esc(group.name):esc(group.name);let detail=group.kind==='surface'?'可能方便随手取用；照片无法判断你的实际使用频率，可随时改。':group.kind==='location'?'可修改的归位建议。':'建议准备 1 个收纳件；盒名和物品都可以改。';cards.push('<section class="suggestion-card '+(group.kind==='surface'?'surface-card':'')+'"><div class="suggestion-heading"><div><p class="suggestion-kicker">'+(group.homeRule?'我的归位规则':'Gemini 的建议')+' · 尚未实际整理</p>'+(group.kind==='container'?'<input class="group-name" data-group-name="'+esc(group.id)+'" value="'+esc(group.name)+'" maxlength="40" aria-label="建议收纳盒名称">':'<h3>'+heading+'</h3>')+'<p>'+detail+'</p></div><span>'+rows.length+' 件</span></div><div class="item-list">'+rows.map(x=>itemCard(x.item,x.index,ds)).join('')+'</div></section>')}
let rest=working.items.map((item,index)=>({item,index})).filter(x=>!used.has(x.index));if(rest.length||!cards.length)cards.push('<section class="suggestion-card fallback-card"><div class="suggestion-heading"><div><p class="suggestion-kicker">可自行决定</p><h3>其他物品</h3><p>还没有合适的建议归处；可选待定、桌面或新容器。</p></div><span>'+rest.length+' 件</span></div><div class="item-list">'+rest.map(x=>itemCard(x.item,x.index,ds)).join('')+'</div></section>');$('#itemList').innerHTML='<div class="suggestion-board">'+cards.join('')+'</div>';memoryHint()}
function itemSummary(item){let brand=item.brand?(item.brandStatus==='possible'?'可能品牌：':'品牌：')+item.brand:'';return '<li><strong>'+esc(item.name)+'</strong>'+(item.description?'<small>'+esc(item.description)+'</small>':'')+(brand?'<small>'+esc(brand)+'</small>':'')+'</li>'}
function renderLogs(){let now=Date.now()-6*864e5,w=state.sessions.filter(s=>new Date(s.finishedAt)>=now);$('#completedCount').textContent=w.length+' 次记录';$('#weeklySummary').textContent=w.length?'本周已经留下 '+w.length+' 次收拾记录。不是比赛，每一次都算数。':'每一次回来看，都是在给生活留出一点空间。';$('#logList').innerHTML=state.sessions.slice(0,12).map(s=>'<article class="log-card"><div class="log-title"><span>'+esc(s.areaName)+' · '+s.itemCount+' 件物品</span><small>'+new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric'}).format(new Date(s.finishedAt))+'</small></div><ul class="log-item-details">'+s.items.map(itemSummary).join('')+'</ul><div class="compare"><figure>'+(s.before?'<img src="'+s.before+'" alt="整理前">':'<div class="no-photo">没有前照</div>')+'<figcaption>整理前</figcaption></figure><figure>'+(s.after?'<img src="'+s.after+'" alt="整理后">':'<div class="no-photo">这次没有后照</div>')+'<figcaption>整理后</figcaption></figure></div><div class="log-actions"><button class="text-button" data-edit-session="'+esc(s.id)+'">重新编辑</button><button class="text-button danger-button" data-delete-session="'+esc(s.id)+'">删除这条</button></div></article>').join('')||'<p class="weekly-summary">还没有记录。一次拍照、一个物品、一个小区域都可以成为开始。</p>'}
function persist(){state.drafts[state.active]=structuredClone(working);save()}
function commitSessions(next){let previous=state.sessions;state.sessions=next;if(save())return true;state.sessions=previous;return false}
function recordDestinations(record){return [...baseDest,...state.memories.map(x=>x.destination).filter(validContainer),...(record.items||[]).map(x=>x.destination).filter(validContainer)].filter((x,i,a)=>a.indexOf(x)===i)}
function renderRecordEditor(){if(!editingSession)return;let ds=recordDestinations(editingSession);$('#recordEditList').innerHTML=editingSession.items.map((item,index)=>'<div class="record-edit-item"><input data-record-field="name" data-record-index="'+index+'" value="'+esc(item.name)+'" maxlength="80" aria-label="记录物品名称或标题"><input data-record-field="description" data-record-index="'+index+'" value="'+esc(item.description||'')+'" maxlength="180" aria-label="记录照片可见描述" placeholder="照片可见描述"><input data-record-field="brand" data-record-index="'+index+'" value="'+esc(item.brand||'')+'" maxlength="60" aria-label="记录品牌" placeholder="品牌（可留空）"><select data-record-field="brandStatus" data-record-index="'+index+'" aria-label="记录品牌依据"><option value="" '+(!item.brandStatus?'selected':'')+'>未标注</option><option value="visible" '+(item.brandStatus==='visible'?'selected':'')+'>文字/标志可见</option><option value="possible" '+(item.brandStatus==='possible'?'selected':'')+'>可能（外观推测）</option></select><select data-record-field="category" data-record-index="'+index+'" aria-label="记录物品类别">'+cats.map(c=>'<option '+(c===item.category?'selected':'')+'>'+c+'</option>').join('')+'</select><select data-record-field="destination" data-record-index="'+index+'" aria-label="记录物品归处">'+ds.map(d=>'<option '+(d===item.destination?'selected':'')+'>'+esc(d)+'</option>').join('')+'</select><button type="button" class="remove-item" data-record-remove="'+index+'">移除</button></div>').join('')}
function openRecordEdit(id){let session=state.sessions.find(x=>x.id===id);if(!session)return;editingSession=structuredClone(session);renderRecordEditor();$('#recordDialog').showModal()}
function deleteRecord(id){let index=state.sessions.findIndex(x=>x.id===id);if(index<0)return;let session=state.sessions[index];if(!confirm('删除这条“'+(session.areaName||'')+'”记录吗？其他记录和草稿不会受影响。'))return;let next=state.sessions.slice();next.splice(index,1);if(!commitSessions(next)){renderLogs();return}renderLogs();offerUndo('这条记录已删除。',()=>{if(state.sessions.some(x=>x.id===session.id))return;let restored=state.sessions.slice();restored.splice(Math.min(index,restored.length),0,session);if(!commitSessions(restored)){renderLogs();return}renderLogs();toast('已恢复这条记录。')})}
function load(){let d=state.drafts[state.active];working=d?structuredClone(d):{before:null,after:null,items:[],source:'manual'};preview($('#beforePreview'),working.before,'前照');preview($('#afterPreview'),working.after,'后照');$('#analysisControls').hidden=!working.before;$('#afterSection').hidden=true;renderPlan()}
async function image(file){if(!file)return null;if(!file.type.startsWith('image/'))throw Error('请选择图片文件');if(file.size>15*1024*1024)throw Error('图片请小于 15MB。');let source=await new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(Error('读取照片失败'));r.readAsDataURL(file)});try{let bitmap=await createImageBitmap(file),long=Math.max(bitmap.width,bitmap.height),scale=Math.min(1,1600/long),canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();return canvas.toDataURL('image/jpeg',.82)}catch{return source}}
function finalizeContainers(){for(let i of working.items){if(i.destination===NEW_CONTAINER){let name=(i.containerName||'').trim();if(!name){toast('请先给新容器起个名字，或改选待定。');return false}i.destination=name;i.destinationKind='container';delete i.containerName}}return true}
function finish(){if(!finalizeContainers())return;let a=cur(),when=new Date().toISOString();state.sessions.unshift({id:uid(),areaId:a.id,areaName:a.name,before:working.before,after:working.after,items:working.items,itemCount:working.items.length,finishedAt:when});working.items.forEach(i=>{if(!rememberableContainer(i))return;let m=state.memories.find(x=>x.item.toLowerCase()===i.name.toLowerCase());m?Object.assign(m,{category:i.category,destination:i.destination,updatedAt:when}):state.memories.push({item:i.name,category:i.category,destination:i.destination,updatedAt:when})});a.done=(a.done||0)+1;if(a.done>=a.total)a.total=a.done+4;delete state.drafts[state.active];save();working={before:null,after:null,items:[],source:'manual'};preview($('#beforePreview'),null,'前照');preview($('#afterPreview'),null,'后照');$('#analysisControls').hidden=true;$('#planSection').hidden=true;$('#afterSection').hidden=true;renderAreas();renderLogs();toast('这次成果已经收好。谢谢你为自己留出空间。')}
$('#areaTabs').onclick=e=>{let b=e.target.closest('[data-id]');if(!b)return;persist();state.active=b.dataset.id;save();renderAreas();load()};
$('#beforeInput').onchange=async e=>{try{working.before=await image(e.target.files[0]);preview($('#beforePreview'),working.before,'前照');$('#analysisControls').hidden=false;renderPlan();persist()}catch(x){toast(x.message)}};
$('#afterInput').onchange=async e=>{try{working.after=await image(e.target.files[0]);preview($('#afterPreview'),working.after,'后照');persist()}catch(x){toast(x.message)}};
$('#manualBtn').onclick=()=>{working.manualStarted=true;renderPlan();persist();$('#planSection').scrollIntoView({behavior:'smooth'})};
$('#itemList').oninput=e=>{let t=e.target,i=Number(t.dataset.index);if(t.dataset.groupName){let group=suggestionGroups().find(x=>x.id===t.dataset.groupName),name=t.value.trim().slice(0,40);if(group&&name){let old=group.name;group.name=name;working.items.forEach(item=>{if(item.suggestionGroup===group.id&&item.destination===old)item.destination=name});persist()}return}if(Number.isInteger(i)&&working.items[i]){working.items[i][t.dataset.field]=t.value;memoryHint();persist()}};
$('#itemList').onchange=e=>{let t=e.target,i=Number(t.dataset.index);if(t.dataset.groupName){let group=suggestionGroups().find(x=>x.id===t.dataset.groupName);if(group&&!t.value.trim())toast('盒子名称不能留空；已恢复原来的建议。');renderPlan();persist();return}if(!working.items[i])return;if(t.dataset.field==='destination'){if(t.value!==NEW_CONTAINER)delete working.items[i].containerName;working.items[i].destination=t.value;working.items[i].destinationKind=destinationKind(working.items[i],t.value);renderPlan();persist();return}if(['category','brandStatus'].includes(t.dataset.field)){working.items[i][t.dataset.field]=t.value;persist()}};
$('#itemList').onclick=e=>{let b=e.target.closest('[data-remove]');if(b){working.items.splice(Number(b.dataset.remove),1);renderPlan();persist()}};
$('#addItemForm').onsubmit=e=>{e.preventDefault();let n=$('#manualItemName').value.trim();if(!n)return;let x={id:uid(),name:n,category:$('#manualCategory').value};x.destination=destFor(x);working.items.push(x);$('#manualItemName').value='';renderPlan();persist()};
$('#saveDraftBtn').onclick=()=>{persist();toast('草稿留在这里，随时可以回来。')};
$('#confirmPlanBtn').onclick=()=>{if(!working.items.length){toast('先添加一件看到的东西就好。');return}if(!finalizeContainers())return;persist();renderPlan();$('#afterSection').hidden=false;$('#afterSection').scrollIntoView({behavior:'smooth'});toast('归处已确认。完成时可以留一张后照。')};
$('#finishSessionBtn').onclick=finish;$('#finishWithoutAfterBtn').onclick=finish;
$('#addAreaBtn').onclick=()=>$('#areaDialog').showModal();
$('#areaForm').onsubmit=e=>{e.preventDefault();let n=$('#areaName').value.trim();if(!n)return;persist();let a={id:uid(),name:n,type:$('#areaType').value,done:0,total:6};state.areas.push(a);state.active=a.id;save();$('#areaDialog').close();e.target.reset();renderAreas();load();toast('“'+n+'” 已准备好。')};
function manage(){$('#manageList').innerHTML=state.areas.map(a=>'<div class="manage-item"><span>'+esc(a.name)+' <small>· '+esc(a.type)+'</small></span>'+(state.areas.length>1?'<button class="delete-area" data-delete="'+a.id+'">移除</button>':'')+'</div>').join('')}
$('#manageAreasBtn').onclick=()=>{manage();$('#manageDialog').showModal()};
$('#manageList').onclick=e=>{let b=e.target.closest('[data-delete]');if(!b)return;let a=state.areas.find(x=>x.id===b.dataset.delete);if(!confirm('移除“'+a.name+'”吗？相关草稿也会删除，但已完成日志仍保留。'))return;state.areas=state.areas.filter(x=>x.id!==a.id);delete state.drafts[a.id];if(state.active===a.id)state.active=state.areas[0].id;save();renderAreas();manage();load()};
$('#logList').onclick=e=>{let edit=e.target.closest('[data-edit-session]'),remove=e.target.closest('[data-delete-session]');if(edit)openRecordEdit(edit.dataset.editSession);if(remove)deleteRecord(remove.dataset.deleteSession)};
$('#recordEditList').oninput=e=>{let i=Number(e.target.dataset.recordIndex),field=e.target.dataset.recordField;if(editingSession&&Number.isInteger(i)&&editingSession.items[i]&&['name','description','brand'].includes(field))editingSession.items[i][field]=e.target.value.slice(field==='description'?0:0,field==='description'?180:field==='brand'?60:80)};
$('#recordEditList').onchange=e=>{let i=Number(e.target.dataset.recordIndex),field=e.target.dataset.recordField;if(editingSession&&Number.isInteger(i)&&editingSession.items[i]&&['category','destination','brandStatus'].includes(field))editingSession.items[i][field]=e.target.value};
$('#recordEditList').onclick=e=>{let b=e.target.closest('[data-record-remove]'),i=Number(b?.dataset.recordRemove);if(!b||!editingSession||!Number.isInteger(i))return;if(editingSession.items.length<2){toast('至少留下一件物品；若想移除此记录，请用“删除这条”。');return}editingSession.items.splice(i,1);renderRecordEditor()};
$('#recordAddItem').onclick=()=>{if(!editingSession)return;let name=$('#recordNewItem').value.trim();if(!name)return;editingSession.items.push({id:uid(),name:name.slice(0,80),description:'',brand:'',brandStatus:'',category:$('#recordNewCategory').value,destination:'待定（以后再决定）'});$('#recordNewItem').value='';renderRecordEditor()};
$('#saveRecordBtn').onclick=()=>{if(!editingSession)return;let items=editingSession.items.map(item=>({...item,name:String(item.name||'').trim().slice(0,80),description:String(item.description||'').trim().slice(0,180),brand:String(item.brand||'').trim().slice(0,60),brandStatus:['visible','possible'].includes(item.brandStatus)?item.brandStatus:'',category:cats.includes(item.category)?item.category:'未分类',destination:String(item.destination||'待定（以后再决定）').slice(0,80)})).filter(item=>item.name);if(!items.length){toast('请至少保留一件物品，或选择删除这条记录。');return}let updated={...editingSession,items,itemCount:items.length},next=state.sessions.map(s=>s.id===updated.id?updated:s);if(!commitSessions(next)){renderLogs();return}editingSession=null;$('#recordDialog').close();renderLogs();toast('这条记录已更新。')};
let visionButton=$('#visionStatusBtn');
function homeRules() {
  return Array.isArray(state.homeRules) ? state.homeRules : defaultHomeRules;
}

function normalizedName(text) {
  return (typeof text === 'string' ? text : '').normalize('NFKC').trim().toLowerCase();
}

function homeItemType(item) {
  const name = normalizedName(item.name);
  if (/(保温杯|水杯|茶杯|马克杯|咖啡杯|保温瓶|水壶|玻璃杯|\b(?:mug|tumbler|thermos|water bottle)\b)$/.test(name)) return 'drinkware';
  if (/^(书|书籍|图书|绘本|儿童绘本|小说|漫画)$|(?:绘本|图书|故事书|教科书|漫画书)$/.test(name)) return 'book';
  return ['book', 'drinkware'].includes(item.itemType) ? item.itemType : '';
}

function homeRuleFor(item) {
  const name = normalizedName(item.name);
  const rules = homeRules();
  const specific = rules.filter(rule => rule.type === 'keyword' && name.includes(normalizedName(rule.keyword)));
  specific.sort((a, b) => b.keyword.length - a.keyword.length);
  return specific[0] || rules.find(rule => rule.type === homeItemType(item));
}

function applyHomeSuggestions(plan) {
  const groupsByPlace = new Map();
  for (const item of plan.items) {
    const type = homeItemType(item);
    if (type === 'drinkware') item.category = '厨房用品';
    if (type === 'book') item.category = '文具纸品';
    const rule = homeRuleFor(item);
    const memory = state.memories.find(entry => normalizedName(entry.item) === normalizedName(item.name) && validContainer(entry.destination));
    if (!rule && !memory) continue;
    const previous = { name: item.destination, kind: item.destinationKind };
    if (rule) {
      let group = groupsByPlace.get(rule.destination);
      if (!group) {
        group = { id: uid(), name: rule.destination, kind: 'location', homeRule: true };
        groupsByPlace.set(rule.destination, group);
      }
      Object.assign(item, { destination: group.name, destinationKind: group.kind, suggestionGroup: group.id });
    } else {
      Object.assign(item, { destination: memory.destination, destinationKind: 'container', suggestionGroup: '' });
    }
    item.placementOptions = [{ name: item.destination, kind: item.destinationKind }, previous, ...item.placementOptions]
      .filter((place, index, all) => all.findIndex(other => other.name === place.name) === index).slice(0, 4);
  }
  plan.groups.unshift(...groupsByPlace.values());
  return plan;
}

const rulesDialog = $('#homeRulesDialog');
const rulesList = $('#homeRulesList');
const ruleForm = $('#homeRuleForm');
let ruleIndex = -1;
function renderHomeRules() {
  rulesList.innerHTML = homeRules().map((rule, index) => {
    const label = rule.type === 'book' ? '书籍／绘本' : rule.type === 'drinkware' ? '杯子／保温杯' : rule.keyword;
    return '<li><span>'+esc(label)+' → '+esc(rule.destination)+'</span> <button type="button" class="text-button" data-rule-edit="'+index+'">编辑</button> <button type="button" class="text-button" data-rule-remove="'+index+'">移除</button></li>';
  }).join('');
}
function resetHomeRuleForm() {
  ruleIndex = -1;
  ruleForm.reset();
  $('#homeRuleKeyword').disabled = false;
}
function saveHomeRules(next) {
  const previous = state.homeRules;
  state.homeRules = next;
  if (!save()) {
    state.homeRules = previous;
    $('#homeRuleStatus').textContent = '归位规则未保存，请重试。';
    return;
  }
  resetHomeRuleForm();
  renderHomeRules();
  $('#homeRuleStatus').textContent = '已保存，下次识别时使用。';
}
$('#homeRulesBtn').onclick = () => {
  resetHomeRuleForm();
  renderHomeRules();
  $('#homeRuleStatus').textContent = '';
  rulesDialog.showModal();
};
$('#homeRuleType').onchange = () => {
  $('#homeRuleKeyword').disabled = $('#homeRuleType').value !== 'keyword';
};
rulesList.onclick = event => {
  const edit = event.target.closest('[data-rule-edit]');
  const remove = event.target.closest('[data-rule-remove]');
  if (edit) {
    ruleIndex = Number(edit.dataset.ruleEdit);
    const rule = homeRules()[ruleIndex];
    $('#homeRuleType').value = rule.type;
    $('#homeRuleKeyword').value = rule.keyword;
    $('#homeRuleKeyword').disabled = rule.type !== 'keyword';
    $('#homeRuleDestination').value = rule.destination;
    $('#homeRuleDestination').focus();
  } else if (remove) {
    saveHomeRules(homeRules().filter((_, index) => index !== Number(remove.dataset.ruleRemove)));
  }
};
ruleForm.onsubmit = event => {
  event.preventDefault();
  const type = $('#homeRuleType').value;
  const keyword = type === 'keyword' ? $('#homeRuleKeyword').value.trim() : '';
  const destination = $('#homeRuleDestination').value.trim();
  if (!validContainer(destination) || (type === 'keyword' && !keyword)) {
    $('#homeRuleStatus').textContent = '请填写匹配关键词和具体归处。';
    return;
  }
  const next = homeRules().filter((rule, index) => index !== ruleIndex && !(rule.type === type && normalizedName(rule.keyword) === normalizedName(keyword)));
  saveHomeRules([...next, { type, keyword, destination }]);
};
renderAreas();load();renderLogs();if(visionButton)visionButton.textContent='Gemini：'+(state.vision.lastStatus||'未检查');
