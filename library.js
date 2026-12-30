'use strict';
// Course content never leaves the browser. Store the small reading state separately.
const library=(()=>{
 const stores=['desk','books','states'];
 const ready=new Promise((resolve,reject)=>{
  const r=indexedDB.open('one-page-classroom-desk-v1',1);
  r.onupgradeneeded=()=>stores.forEach(n=>r.result.createObjectStore(n));
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('请关闭其他课堂窗口再试。'));
 });
 async function tx(names,write,run){const db=await ready;return new Promise((resolve,reject)=>{
  const t=db.transaction(names,write?'readwrite':'readonly');let request;
  t.oncomplete=()=>resolve(request?.result);t.onabort=()=>reject(Error('本地保存失败。请检查浏览器存储空间。'));
  try{request=run(n=>t.objectStore(n))}catch(e){t.abort();reject(e)}
 })}
 const read=(n,k)=>tx([n],false,get=>get(n).get(k));
 const list=async()=> (await tx(['desk'],false,get=>get('desk').getAll())).sort((a,b)=>a.date-b.date);
 const save=(id,state)=>tx(['states'],true,get=>get('states').put(state,id));
 const remove=id=>tx(stores,true,get=>{for(const n of stores)get(n).delete(id)});
 async function put(course,state){const {id,name,date}=course;return tx(stores,true,get=>{get('desk').put({id,name,date},id);get('books').put(course,id);if(state)get('states').put(state,id)})}
 async function load(id){const [book,state]=await Promise.all([read('books',id),read('states',id)]);if(!book)throw Error('找不到这门课程。');return {...book,state:state||{}}}
 function fresh(name){return {name:name.slice(0,100),date:Date.now(),id:crypto.randomUUID(),files:[],items:[],images:[]}}
 const isText=t=>typeof t==='string',isLines=x=>Array.isArray(x)&&x.every(isText);
 function checkCourse(b){
  if(!b||!isText(b.name)||!Array.isArray(b.items)||!b.items.length||!Array.isArray(b.files)||!Array.isArray(b.images)||!b.files.every(f=>isText(f.name)))throw Error('课程文件不完整。');
  const seen=new Set();for(const x of b.items){if(![x.ch,x.title,x.src,x.id,x.body].every(isText)||!isLines(x.notes)||!isLines(x.explain)||!Number.isInteger(x.file)||!b.files[x.file]||!Array.isArray(x.pages)||!x.pages.every(n=>Number.isInteger(n)&&n>0)||!Array.isArray(x.cards)||!x.cards.every(isLines)||seen.has(x.id))throw Error('小节数据不完整。');seen.add(x.id);
   if(x.prepared?.questions&&!x.prepared.questions.every(a=>isText(a.q)&&isLines(a.choices)&&Number.isInteger(a.correct)&&a.correct>=0&&a.correct<a.choices.length&&isText(a.why)))throw Error('自测数据不完整。')}
  if(!b.images.every(f=>isText(f.name)&&isLines(f.pages)&&f.pages.every(p=>!(/[^A-Za-z0-9+/=]/.test(p)))))throw Error('课件图像不完整。');return b
 }
 // Only parse JSON values. No script, DOM or external resources from imported HTML are loaded.
 async function fromLesson(file){
  const html=await file.text();function value(key,optional=false){const m='const '+key+'=',i=html.indexOf(m);if(i<0){if(optional)return null;throw Error('请导入一页课堂的定稿 HTML，而非普通网页。')}
   const end=html.indexOf('\n',i);return JSON.parse(html.slice(i+m.length,end<0?html.length:end).trim().replace(/;$/,''))}
  const b=value('snapshot');if(!b?.items?.length)throw Error('此 HTML 未内置课程。请选择笔记与讲解版或原课件。');
  const images=value('images',true)||[],plain=value('explanations',true)||{},course=fresh(b.name);
  course.images=images;course.files=b.files.map(f=>({name:f.name,warnings:[],digest:''}));course.items=b.items.map((x,i)=>({...x,id:'lesson-'+i,file:Number.isInteger(x.file)?x.file:Math.max(0,b.files.findIndex(f=>f.id===x.file)),pages:x.pages||[],explain:plain[x.id]||[x.prepared?.intro,...(x.prepared?.steps||[]),x.prepared?.example].filter(Boolean),cards:x.cards||[]}));return checkCourse(course)
 }
 function explain(x){const ls=x.body.split(/\n/).map(t=>t.trim()).filter(Boolean), result=[];
  if(x.code){for(const s of ls){if(/^for .+ in .+:$/.test(s))result.push(s+'：从列表或范围里依次取值，每次都运行下面缩进的代码。');else if(/^if .+:$/.test(s))result.push(s+'：只有条件成立时才会执行下面缩进的代码。');else if(/^print\(/.test(s))result.push(s+'：把括号里的值显示出来。');else if(/^[A-Za-z_]\w*\s*\+=/.test(s))result.push(s+'：把右边的值加到左边变量原来的值上，再存回去。');else if(/^[A-Za-z_]\w*\s*=([^=]|$)/.test(s))result.push(s+'：先算右边，再把结果存到左边的名字里。')}return result.length?result:['从输入开始，顺着每条语句记录变量的变化，最后核对输出。代码只展示，不执行。']}
  const seq=ls.find(t=>t.includes('→'));if(seq){const parts=seq.replace(/^.{1,12}：/,'').split('→');result.push('这是一串有先后关系的步骤。先从“'+parts[0]+'”开始，最后到“'+parts.at(-1)+'”。中间每一步都要看它给下一步提供了什么。')}
  const pairs=ls.map(l=>l.match(/^([^：:，。]{1,16})(?:：|:|是指)(.{2,})$/)).filter(a=>a&&!/^(举例|例题|例如|案例|如|答案|解)$/.test(a[1]));
  if(pairs.length){for(const [,k,v] of pairs.slice(0,4))result.push(k+'：'+v);if(pairs.length>1)result.push('区分时，把“'+pairs[0][1]+'”和“'+pairs[1][1]+'”放进同一个情境，对照各自的适用条件。')}
  const ex=ls.find(t=>/^(举例|例题|例如|案例|如：)/.test(t));if(ex)result.push(ex);
  if(!result.length)result.push(...ls.slice(0,3));result.push(x.advice);return result.filter(Boolean)
 }
 const sizeLimit=256*1024*1024;
 const allowed=/\.(pdf|docx|pptx|md|txt|py|cpp|c|java|js|sql)$/i;
 function order(f){const s=f.name.match(/第([一二三四五六七八九十百零〇两\d]+)[章讲篇]/);if(!s)return 10000;const x=s[1].replace('两','二'),n=t=>'零一二三四五六七八九'.indexOf(t);if(/^\d+$/.test(x))return +x;if(!x.includes('十'))return n(x);const [a,b]=x.split('十');return (a?n(a):1)*10+(b?n(b):0)}
 async function expand(files){let total=0;const out=[];for(const file of files){if(file.size>sizeLimit)throw Error('单个文件请控制在 256 MB 内。');if(!/\.zip$/i.test(file.name)){out.push(file);continue}
  const data=new Uint8Array(await file.arrayBuffer());const bag=fflate.unzipSync(data,{filter:e=>{if(e.name.includes('__MACOSX/')||!allowed.test(e.name))return false;total+=e.originalSize;if(total>sizeLimit||out.length>500)throw Error('压缩包过大，请按章节导入。');return true}});
  for(let [path,buf] of Object.entries(bag)){if(out.length>=500)throw Error('每批最多 500 个文件。');if(!/[\u4e00-\u9fff]/.test(path)&&/[\x80-\xff]/.test(path)){try{path=new TextDecoder('gb18030',{fatal:true}).decode(Uint8Array.from(path,c=>c.charCodeAt(0)))}catch{}}
   out.push(new File([buf],path.split(/[\\/]/).pop()))}
 }return out.sort((a,b)=>order(a)-order(b)||a.name.localeCompare(b.name,'zh',{numeric:true}))}
 async function importBatch(files,target,report){
  if(files.some(f=>/\.(html?|leaf)$/i.test(f.name))){if(files.length!==1||target)throw Error('已整理的课程请单独从桌面导入。');const f=files[0];if(f.size>sizeLimit)throw Error('课程包超过 256 MB。');report(f.name);if(/\.leaf$/i.test(f.name))return restore(f);const course=await fromLesson(f);await put(course);return {id:course.id,errors:[]}}
  const course=target?await read('books',target):fresh(files[0].name.replace(/\.[^.]+$/,''));const batch=await expand(files),errors=[];let count=0,duplicates=0;
  for(const [i,file] of batch.entries()){
   report(`${i+1} / ${batch.length}　${file.name}`);await new Promise(r=>setTimeout(r,10));
   try{
    if(!allowed.test(file.name))throw Error('不支持此格式。旧版 Office 文件请先另存为 DOCX 或 PPTX。');
    const buf=new Uint8Array(await file.arrayBuffer());const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),v=>v.toString(16).padStart(2,'0')).join('');
    if(course.files.some(f=>f.digest===digest)){duplicates++;continue}
    const {items,info}=await reader.parseFile(file,buf,digest),index=course.files.length;
    const converted=items.map(x=>({...x,file:index,pages:[],explain:explain(x)}));course.items.push(...converted);course.files.push({...info,digest,raw:file});count++;
    if(info.warnings.some(w=>/未读到|空白/.test(w)))errors.push(file.name+'：部分页面未读到文字。');
   }catch(e){errors.push(file.name+'：'+(e.message||'文件解析失败'))}
  }
  if(!count)throw Error(errors.join('\n')||(duplicates?'这些资料已经导入过。':'未找到可读取的课件，请检查压缩包或文件类型。'));
  if(duplicates)errors.push('已跳过 '+duplicates+' 份重复资料。');await put(course);return {id:course.id,errors}
 }
 async function backup(id){const course=await load(id);const zip={};for(let i=0;i<course.files.length;i++){const f=course.files[i];if(f.raw){zip['source'+i]=[new Uint8Array(await f.raw.arrayBuffer()),{level:0}];delete f.raw}}
  zip['course.json']=fflate.strToU8(JSON.stringify(course));return new Blob([fflate.zipSync(zip,{level:1})],{type:'application/octet-stream'})}
 async function restore(file){let size=0;const pack=fflate.unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:e=>{if(!/^(course\.json|source\d+)$/.test(e.name))return false;size+=e.originalSize;if(size>384*1024*1024)throw Error('课程包解压后过大。');return true}});
  if(!pack['course.json'])throw Error('未找到课程数据。');const b=checkCourse(JSON.parse(fflate.strFromU8(pack['course.json'])));const course={...fresh(b.name),items:b.items,images:b.images,files:b.files.map((x,i)=>({name:x.name,warnings:isLines(x.warnings)?x.warnings:[],digest:x.digest,raw:pack['source'+i]?new File([pack['source'+i]],x.name):null}))};
  const state=b.state||{};await put(course,state);return {id:course.id,errors:[]}}
 async function rename(id,name){const b=await read('books',id);if(b){b.name=name.slice(0,100);await put(b)}}
 return {list,save,remove,load,importBatch,backup,rename}
})();
