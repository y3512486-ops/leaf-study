'use strict';
const supported='.pdf,.docx,.pptx,.txt,.md,.py,.c,.cpp,.js,.java,.sql,.zip,.html,.htm,.leaf';
const icons=['M4 5q4-2 8 1 4-3 8-1v14q-4-2-8 1-4-3-8-1ZM12 6v14','M4 18V6m0 12h16M7 14l4-4 3 2 6-7m-5 0h5v5','M6 3v18M3 7h6m1-4v18m4-17 5 15 3-1-5-15z','M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5','M8 6 2 12l6 6m8-12 6 6-6 6M14 4l-4 16','M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5'];
function tile(b,i){return btn('open:'+i,`<span class="cover cover${i%4}">${ico(icons[i%icons.length],31)}</span><span class="caption">${esc(b.name)}</span>`,'courseTile')}
function pick(append){const el=$('#files'),area=$('#drop');el.onchange=()=>{const batch=[...el.files];el.value='';return upload(batch,append)};area.ondragover=e=>{e.preventDefault();area.classList.add('over')};area.ondragleave=()=>area.classList.remove('over');area.ondrop=e=>{e.preventDefault();area.classList.remove('over');upload([...e.dataTransfer.files],append)}}
function picker(append=false){return `<label class="courseTile createTile" id="drop"><span class="cover">${ico('M12 5v14M5 12h14',30)}</span><span class="caption">导入资料</span><input id="files" aria-label="导入资料" type="file" multiple accept="${append?supported.split(',').slice(0,-3).join(','):supported}"></label>`}
async function home(){
 await saveQueue;book=null;document.title='一页课堂';homeList=await library.list();
 const h=`<section class="shelf"><div class="row"><h1>我的课程</h1>${homeList.length?btn('manage','管理'):''}</div><div class="tiles">${homeList.map(tile).join('')}${picker()}</div></section>`;
 layout('home',h,'home','',btn('help','帮助'));pick(false)
}
async function upload(files,append=false){if(uploading||!files.length)return;uploading=true;await saveQueue;
 dlg.innerHTML='<h2>正在整理</h2><p id="filename" class="muted space"></p><small id="readStatus"></small>';if(!dlg.open)dlg.showModal();
 try{const result=await library.importBatch(files,append?book.id:null,t=>{$('#filename').textContent=t;$('#readStatus').textContent=''});dlg.close();await openBook(result.id);if(result.errors.length)modal('导入提示',result.errors.map(t=>`<p class="warn">${esc(t)}</p>`).join(''))}
 catch(e){modal('未导入',`<p class="warn">${esc(e.message||'请检查文件格式和浏览器存储空间。')}</p>`)}finally{uploading=false}
}
function persist(){if(!book)return;const id=book.id,state=structuredClone(S);saveQueue=saveQueue.then(()=>library.save(id,state)).catch(()=>toast('记录未保存，请检查浏览器空间。'));return saveQueue}
async function openBook(id){await saveQueue;book=await library.load(id);document.title=book.name+' · 一页课堂';mode='all';const s=book.state||{};S={marks:Array.isArray(s.marks)?s.marks:[],wrong:Array.isArray(s.wrong)?s.wrong:[],memo:s.memo&&typeof s.memo==='object'?s.memo:{},last:s.last};
 const index=book.items.findIndex(x=>x.id===S.last);learn(Math.max(0,index))}
function learn(i){if(!Number.isInteger(i)||i<0||i>=total())return;ix=i;const x=cur();S.last=x.id;persist();
 const origin=book.files[x.file],address=book.images[x.file];
 const refs=address?`<div class="actions">${x.pages.map(n=>btn('page:'+x.file+','+n,'第 '+n+' 页','select')).join('')}</div>`:`<p class="source">${esc(x.src)}</p>${origin?.raw?btn('file:'+x.file,'原件'):''}`;
 const source=address?`<p class="source">${esc(address.name)}</p>`:'';
 const notes=x.code?`<pre class="code">${esc(x.body)}</pre>`:x.notes.map(t=>`<p>${pretty(t)}</p>`).join('');
 layout('learn',`<article class="reading"><div class="row">${tag(esc(x.ch))}</div><h1>${esc(x.title)}</h1><section class="direct">${notes}</section>
 <details class="sources"><summary>出处</summary>${source+refs}</details>
 ${S.memo[x.id]?`<div class="memo">${esc(S.memo[x.id])}</div>`:''}<div class="tools">${btn('notes','全书笔记')}${btn('slides','课件')}</div><details class="plainLesson"><summary>讲解</summary><div class="plainBody">${x.explain.map((t,n)=>`<p>${n===0?'<strong>'+esc(t)+'</strong>':pretty(t)}</p>`).join('')||'<p>此节没有附带讲解。</p>'}</div></details><div class="lessonActions">${btn('quiz','自测','sub')}${btn('next',i+1===total()?'完成':'下一节','btn')}</div></article>`,'home','课程',btn('toc','目录')+btn('more','更多'))}
function more(){modal('更多',`<nav class="inset">${line('slides','课件')}${line('notes','全书笔记')}${line('memo','笔记')}${line('star',has('marks',cur().id)?'取消收藏':'收藏')}${line('font',big?'标准字':'大字')}${line('review','错题与收藏')}${line('add','添加资料')}${line('backup','导出课程')}${line('rename','重命名')}</nav>`)}
function manage(){modal('管理',homeList.map((x,i)=>`<div class="line"><span>${esc(x.name)}</span>${btn('rename:'+i,'重命名')}${btn('delete:'+i,'删除','danger')}</div>`).join(''))}
function rename(i){const rec=i===undefined?book:homeList[+i];modal('重命名',`<input aria-label="课程名" id="newname" class="space" maxlength="100" value="${esc(rec.name)}">${btn('saveName'+(i===undefined?'':':'+i),'保存','btn full space')}`)}
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name.replace(/[\\/:*?"<>|]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
function material(){const x=cur();if(book.images[x.file])return showPage(x.file,x.pages[0]||1);
 const text=book.items.filter(y=>y.file===x.file).map(y=>`<article class="note"><h3>${esc(y.title)}</h3><div class="words">${esc(y.body)}</div></article>`).join('');
 layout('material',`<h2>${esc(book.files[x.file].name)}</h2>${book.files[x.file].raw?btn('file:'+x.file,'原件'):''}${text}`,'learn','返回')}
function flashCard(c){
 layout('question',`<div class="row">${tag('自测')}<small>${q+1} / ${quiz.length}</small></div><div class="question">${esc(c.prompt)}</div><textarea aria-label="答案" placeholder="答案"></textarea><div class="space" id="flip">${btn('flip','查看答案','btn full')}</div>`,prior,'返回')
 const flip=$('#flip');if(!flip)return;const answer=c.answer;
 flip.querySelector('[data-a="flip"]').onclick=()=>{flip.innerHTML=`<div class="answer">${esc(answer)}</div><div class="actions equal">${btn('bad','加入错题','sub')}${btn('good','记住了','btn')}</div>`}
}
function help(){modal('帮助',`<p class="space">一次选择一门课的资料，也可直接选 ZIP。已有课程从「更多」添加资料。</p><p>支持 PDF、DOCX、PPTX、文本、代码和一页课堂定稿 HTML。普通课件按文字规则整理，扫描件需先做 OCR；已编写的讲解请导入课程 HTML。</p><p>资料仅保存在这个浏览器。换设备前，点「更多 → 导出课程」，用新设备导入 .leaf 文件。</p>`)}
async function act(action){const [a,p]=action.split(':');if(dlg.open&&['slides','notes','review','star','print'].includes(a))dlg.close();switch(a){
 case 'home':return home();case 'open':return openBook(homeList[+p].id);case 'more':more();break;case 'close':if(!uploading)dlg.close();break;case 'help':help();break;
 case 'manage':manage();break;case 'rename':rename(p);break;
 case 'saveName':{const name=$('#newname').value.trim();if(!name)return;const current=p===undefined;await library.rename(current?book.id:homeList[+p].id,name);dlg.close();if(current){book.name=name;document.title=name+' · 一页课堂'}else await home();break}
 case 'delete':{const b=homeList[+p];if(confirm(`删除「${b.name}」及本机笔记和错题？`)){await library.remove(b.id);dlg.close();await home()}break}
 case 'add':modal('添加资料',picker(true));pick(true);break;
 case 'backup':{await saveQueue;const blob=await library.backup(book.id);download(blob,book.name+'.leaf');dlg.close();break}
 case 'file':{const f=book.files[+p];if(f.raw)download(f.raw,f.name);break}
 case 'slides':return material();case 'page':return showPage(...p.split(',').map(Number));case 'zoom':$('#sheet').classList.toggle('enlarge');break;
 case 'notes':mode='all';notes();break;case 'toc':toc();break;case 'learn':learn(p===undefined?ix:+p);break;case 'next':return ix+1<total()?learn(ix+1):home();case 'filter':mode=p;notes($('#query').value);break;
 case 'font':big=!big;document.documentElement.style.setProperty('--size',big?'20px':'17px');if(dlg.open)dlg.close();else document.querySelector('[data-a="font"]').textContent=big?'标准字':'大字';break;
 case 'fold':{const open=!!$('.group[open]');document.querySelectorAll('.group').forEach(d=>d.open=!open);$('[data-a="fold"]').textContent=open?'展开':'折叠';break}
 case 'quiz':cards();break;case 'review':review();break;case 'retry':cards(true);break;
 case 'flip':answerShown=true;$('#flip').innerHTML=`<div class="answer">${esc(quiz[q].answer)}</div><div class="actions equal">${btn('bad','加入错题','sub')}${btn('good','记住了','btn')}</div>`;break;
 case 'good':case 'bad':if(!answerShown)return;answerShown=false;toggle('wrong',quiz[q].id,a==='bad');if(a==='bad')miss++;persist();q++;question();break;
 case 'star':toggle('marks',cur().id);persist();toast(has('marks',cur().id)?'已收藏':'已取消收藏');break;
 case 'memo':modal('笔记',`<textarea class="space" id="memo" maxlength="6000" placeholder="写笔记">${esc(S.memo[cur().id])}</textarea>${btn('savememo','保存','btn full space')}`);break;
 case 'savememo':S.memo[cur().id]=$('#memo').value;dlg.close();learn(ix);break;
 case 'print':mode='all';notes();requestAnimationFrame(()=>window.print());break;
}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.disabled||uploading)return;b.disabled=true;act(b.dataset.a).catch(t=>{if(dlg.open)dlg.close();toast(t.message)}).finally(()=>b.disabled=false)});
dlg.oncancel=e=>{if(uploading)e.preventDefault()};
window.addEventListener('dragover',e=>e.preventDefault());window.addEventListener('drop',e=>e.preventDefault());
home().catch(()=>{app.innerHTML='<main><h1>无法打开课程</h1><p>请允许浏览器使用本地存储，并退出无痕模式后刷新。</p></main>'});
