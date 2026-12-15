/* 极乐迪斯科文案库：所有游戏文案均来自 data/，脚本不生成或补写台词。 */
(function () {
  "use strict";
  var C = window.DE_CORE;
  if (!C) {
    document.getElementById("main").innerHTML = "数据文件加载失败，请确认 data/core.js 与本文件位于同一站点目录。";
    return;
  }
  var main = document.getElementById("main");
  var sidebar = document.getElementById("sidebar");
  var APP_BASE = window.DE_APP_BASE || "";
  var STATIC_ROUTE = window.DE_STATIC_ROUTE || "";
  if (main.classList.contains("static-ssr")) {
    main.classList.remove("static-ssr");
    sidebar.classList.remove("static-ssr");
    document.documentElement.classList.remove("js-ssr");
  }
  var searchInput = document.getElementById("searchInput");
  var statusText = document.getElementById("statusText");
  var statusCount = document.getElementById("statusCount");
  var actorById = new Map(C.actors.map(function (a) { return [String(a.id), a]; }));
  var actorByArticy = new Map(C.actors.map(function (a) { return [a.articy, a]; }));
  var convById = new Map(C.conversations.map(function (c) { return [String(c.id), c]; }));
  var thoughtByKey = new Map(C.thoughts.map(function (x) { return [x.key, x]; }));
  var itemByKey = new Map(C.items.map(function (x) { return [x.key, x]; }));
  var favRegistry = {};
  var searchSignature = "";
  var searchResults = [];
  var searchLoading = false;
  var searchPromise = null;
  var UI_SCALES = { small: 1, standard: 1.08, larger: 1.18, large: 1.3 };
  var FONT_SCALES = { small: 1, standard: 1.15, larger: 1.3, large: 1.45 };
  var prefs = readStore("disco-prefs", { en: true, ids: true, ui: "standard", font: "standard" });
  var favorites = readStore("disco-favorites", {});
  var historyRows = readStore("disco-history", []);

  function readStore(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function writeStore(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (s) {
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[s];
    });
  }
  function display(pair) { return pair && (pair.zh || pair.en) || ""; }
  function english(pair) { return pair && pair.en || ""; }
  function countLabel(c) {
    if (c.groupType === "hidden") return "内部占位";
    if (c.entryCount) return c.entryCount + " 条";
    if (c.groupType === "easteregg") return "1 条说明";
    if (c.groupType === "orb") return "检视说明";
    return "0 条";
  }
  function routeLink(route, label, cls) { return '<a class="' + (cls || "") + '" href="#' + esc(route) + '">' + esc(label) + '</a>'; }
  function pairHtml(pair, cls) {
    pair = pair || {zh:"",en:""};
    return '<div class="game-text zh ' + (cls || "") + '">' + esc(pair.zh) + '</div>' +
      '<div class="game-text en ' + (cls || "") + '">' + esc(pair.en) + '</div>';
  }
  function image(path, cls, alt) {
    if (!path) return "";
    return '<img class="' + cls + '" src="' + esc(APP_BASE + path) + '" alt="' + esc(alt || "") + '" onerror="this.style.display=\'none\'">';
  }
  function status(text, count) { statusText.textContent = text || "就绪"; statusCount.textContent = count == null ? "" : "条目：" + Number(count).toLocaleString("zh-CN"); }
  function applyPrefs() {
    if (!UI_SCALES[prefs.ui]) prefs.ui = "standard";
    if (!FONT_SCALES[prefs.font]) prefs.font = "standard";
    var root = document.documentElement;
    var uiScale = UI_SCALES[prefs.ui];
    root.setAttribute("data-ui-size", prefs.ui);
    root.setAttribute("data-font-size", prefs.font);
    root.style.setProperty("--ui-scale", uiScale);
    /* window 使用 zoom 调整界面；字体按比例抵消 zoom，确保两项设置互不干扰。 */
    root.style.setProperty("--font-ratio", FONT_SCALES[prefs.font] / uiScale);
    document.body.classList.toggle("hide-en", !prefs.en);
    document.body.classList.toggle("hide-id", !prefs.ids);
  }
  function applyTheme(t) {
    if (t === "default") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    document.getElementById("themeSelect").value = t;
    try { localStorage.setItem("disco-theme", t); } catch (e) {}
  }
  function currentRoute() {
    var raw = location.hash.replace(/^#/, "") || STATIC_ROUTE || "home";
    var parts = raw.split("?");
    var path = parts[0];
    var query = new URLSearchParams(parts[1] || "");
    return {raw:raw, path:path, parts:path.split("/"), name:path.split("/")[0], query:query};
  }
  function go(route) { if (location.hash === "#" + route) render(); else location.hash = route; }
  function hashWith(route, key, value) {
    var r = route.split("?"); var q = new URLSearchParams(r[1] || ""); q.set(key, value);
    return r[0] + "?" + q.toString();
  }
  function pageOf(r) { return Math.max(1, parseInt(r.query.get("p") || "1", 10) || 1); }
  function pager(total, per, page, route) {
    var pages = Math.max(1, Math.ceil(total / per)); page = Math.min(page, pages);
    if (pages <= 1) return "";
    var html = '<div class="pager">';
    html += page > 1 ? '<a href="#' + esc(hashWith(route,"p",page-1)) + '">上一页</a>' : '<a class="disabled">上一页</a>';
    var candidates = new Set([1,2,pages-1,pages,page-2,page-1,page,page+1,page+2]);
    var list = Array.from(candidates).filter(function(x){return x>=1&&x<=pages;}).sort(function(a,b){return a-b;});
    var last = 0;
    list.forEach(function(p){ if(last && p-last>1) html += '<a class="disabled">…</a>'; html += '<a class="'+(p===page?'cur':'')+'" href="#'+esc(hashWith(route,'p',p))+'">'+p+'</a>'; last=p; });
    html += page < pages ? '<a href="#' + esc(hashWith(route,"p",page+1)) + '">下一页</a>' : '<a class="disabled">下一页</a>';
    return html + '</div>';
  }
  function slicePage(items, per, page) { var pages=Math.max(1,Math.ceil(items.length/per)); page=Math.min(page,pages); return {rows:items.slice((page-1)*per,page*per),page:page}; }
  function crumb(items) { return '<div class="breadcrumb">'+items.map(function(x){return x.route?routeLink(x.route,x.label):esc(x.label);}).join(" &gt; ")+'</div>'; }
  function heading(title, subtitle) { return '<h1 class="page-title">'+esc(title)+'</h1>'+(subtitle?'<div class="page-subtitle">'+esc(subtitle)+'</div>':'')+'<hr class="rule">'; }
  function favButton(key, snapshot) {
    favRegistry[key] = snapshot;
    return '<span class="fav" data-fav="'+esc(key)+'" title="收藏或取消收藏">'+(favorites[key]?'★ 已收藏':'☆ 收藏')+'</span>';
  }
  function saveHistory(route, title) {
    if (["history","favorites","options"].indexOf(route.name)>=0) return;
    historyRows = historyRows.filter(function(x){return x.route!==route.raw;});
    historyRows.unshift({route:route.raw,title:title||document.title,time:Date.now()});
    historyRows = historyRows.slice(0,100); writeStore("disco-history",historyRows);
  }
  function renderSidebar(active) {
    sidebar.classList.add('nav-mode');
    var topLocs=C.locations.slice().sort(function(a,b){return a.gameOrder-b.gameOrder;}).filter(function(l){return l.entryCount&&display(l.name)!=='未分类对话';}).slice(0,3);
    var topActors=C.actors.filter(function(a){return a.category==='character';}).sort(function(a,b){return a.gameOrder-b.gameOrder;}).slice(0,3);
    function sideLink(route,label,cls){
      var selected=currentRoute().path===route.split('?')[0];
      return routeLink(route,label,(cls||'')+(selected?' active':''));
    }
    function category(route,icon,title,count,links,activeNames,portrait){
      var selected=activeNames.indexOf(active)>=0;
      return '<section class="cat'+(selected?' active':'')+'"><a class="catname" href="#'+esc(route)+'"><span class="cat-icon'+(portrait?' portrait':'')+'"><img src="'+esc(APP_BASE+icon)+'" alt=""></span><span class="cat-label">'+esc(title)+'</span></a><div class="links">'+links+'</div></section>';
    }
    var html='<div class="col-title">选择一个类别</div>',links='';
    topLocs.forEach(function(l){var label=display(l.name)+(english(l.name)&&english(l.name)!==display(l.name)?' · '+english(l.name):'');links+=sideLink('location/'+encodeURIComponent(l.name.en),label);});
    links+=sideLink('locations','（共 '+C.locations.length+' 组）…','more')+sideLink('conversations','全部会话')+sideLink('orbs','场景交互点（'+C.orbs.length+' 组）');
    html+=category('locations','assets/items/map_of_martinaise.png','对话 · 按地点',C.locations.length,links,['locations','location','conversations','conv','orbs','orb']);
    links=sideLink('tasks','任务说明与子任务')+sideLink('areas','地点名称（'+C.stats.areas+'）');
    html+=category('tasks','assets/items/lieutenants_notebook.png','任务 · Tasks',C.stats.tasks,links,['tasks']);
    links='';topActors.forEach(function(a){var label=display(a.name)+(english(a.name)&&english(a.name)!==display(a.name)?' · '+english(a.name):'');links+=sideLink('actor/'+a.id,label);});
    links+=sideLink('actors','（共 '+C.stats.characters+' 人）…','more')+sideLink('interactables','可对话物体（'+C.stats.interactables+'）')+sideLink('other-actors','其他（'+C.stats.otherActors+'）');
    html+=category('actors','assets/portraits/portrait_you.png','角色 · Characters',C.stats.characters,links,['actors','actor','interactables','other-actors','empty-actors'],true);
    links=sideLink('skills','24 个技能')+sideLink('attributes','4 个属性');
    html+=category('skills','assets/portraits/portrait_logic.png','技能 · Skills',C.skills.length+C.attributes.length,links,['skills','attributes'],true);
    links=sideLink('thoughts','全部思维与加成');
    html+=category('thoughts','assets/thoughts/remote_viewer_icon.png','思维阁 · Thought Cabinet',C.stats.thoughts,links,['thoughts','thought']);
    links=sideLink('items','物品名称与描述');
    html+=category('items','assets/items/neck_tie.png','物品 · Items',C.stats.items,links,['items','item']);
    links=sideLink('newspapers','结局报刊（17）')+sideLink('archetypes','人物原型（4）')+sideLink('eastereggs','彩蛋文本（'+C.stats.easterEggs+'）')+sideLink('code-groups','内部代码对话（'+C.codeGroups.length+' 组）','more')+sideLink('orphans','语言包独立词条（'+C.orphans.length+'）','more');
    html+=category('other','assets/items/book_codex_urik.png','其他叙事 · Archive',null,links,['other','newspapers','archetypes','orphans','code-groups','codegroup','eastereggs']);
    sidebar.innerHTML=html;
  }
  function record(title, subtitle, route, img, count) {
    return '<a class="record" data-route="'+esc(route)+'" href="#'+esc(route)+'">'+(img||'')+'<div class="record-main"><div class="record-title">'+esc(title)+'</div><div class="record-sub">'+esc(subtitle||'')+'</div></div>'+(count!=null?'<span class="record-count">'+esc(count)+'</span>':'')+'</a>';
  }
  function home() {
    var s=C.stats;
    var html=crumb([{label:'主页'}])+heading('极乐迪斯科文案库','The Final Cut · 游戏原始文本 · 官方简体中文与英文对照');
    html+='<div class="notice home-notice"><img class="notice-icon" src="'+APP_BASE+'assets/icons/xp-warning.svg" alt=""><div class="notice-text">馆藏文案来源于游戏数据库与官方语言包。该网站仅用于收录、查找思维、对话、物品等文案，不提供游戏攻略帮助。<br>总而言之，如果你还不希望被剧透，请先不要访问此网站。</div></div>';
    html+='<div class="stat-grid">';
    html+=stat('地点名称',s.areas,'areas')+stat('任务',s.tasks,'tasks')+stat('对话组',s.locations,'locations')+stat('场景交互点',s.orbGroups,'orbs')+stat('角色',s.characters,'actors')+stat('可对话物体',s.interactables,'interactables')+stat('其他',s.otherActors,'other-actors')+stat('技能',s.skills,'skills')+stat('思维',s.thoughts,'thoughts')+stat('物品',s.items,'items')+stat('结局报刊',s.newspapers,'newspapers')+stat('彩蛋文本',s.easterEggs,'eastereggs')+'</div>';
    html+='<div class="rblock"><div class="rh">浏览馆藏</div><div class="task-list">';
    html+=task('tasks','按任务浏览说明与子任务')+task('locations','按对话组浏览会话')+task('orbs','浏览场景交互点（含检视说明）')+task('eastereggs','浏览彩蛋文本')+task('actors','按角色浏览')+task('interactables','浏览可对话物体与环境文本')+task('other-actors','浏览其他游戏记录')+task('conversations','查看全部会话')+task('thoughts','查看思维描述与全部加成')+task('items','查看物品文案')+task('search','全文搜索中文与英文')+'</div></div>';
    html+='<div class="rblock"><div class="rh">数据导出</div><div class="notice"><a href="'+APP_BASE+'export/core.json">分类索引与结构化文案（JSON）</a><br><a href="'+APP_BASE+'export/dialogues.jsonl.gz">全部对话文本（JSONL，gzip 压缩）</a></div></div>';
    main.innerHTML=html;status('就绪',s.dialogueEntries+s.conversations+s.actors+s.thoughts+s.items);
  }
  function stat(label,value,route){return '<a class="stat-card" data-route="'+route+'" href="#'+esc(route)+'"><strong>'+Number(value).toLocaleString('zh-CN')+'</strong><span>'+esc(label)+'</span></a>';}
  function task(route,label){return '<a class="task" data-route="'+route+'" href="#'+esc(route)+'"><span class="g">▶</span><span>'+esc(label)+'</span></a>';}
  function sortMenu(r,modes){
    var current=r.query.get('sort')||modes[0][0];
    return '<label class="list-sort">排序：<select data-route-sort>'+modes.map(function(m){return '<option value="'+esc(m[0])+'" '+(current===m[0]?'selected':'')+'>'+esc(m[1])+'</option>';}).join('')+'</select></label>';
  }
  function orderedRows(rows,r,modes,comparators){
    var mode=r.query.get('sort')||modes[0][0];var copy=rows.slice();
    if(comparators[mode])copy.sort(comparators[mode]);return copy;
  }
  function byName(a,b){return display(a.name||a.title).localeCompare(display(b.name||b.title),'zh-CN');}
  function byGame(a,b){return (a.gameOrder||0)-(b.gameOrder||0)||byName(a,b);}
  function encounterNote(){return '<div class="sort-note">“游戏内首次出现”按游戏数据中首次登场的先后排列；网状叙事并无唯一的通关顺序。</div>';}
  function indexPage(){
    var html=crumb([{label:'主页',route:'home'},{label:'索引'}])+heading('全部文案索引','按内容类别编排');
    var groups=[['会话与任务',[['areas','地点名称',C.stats.areas],['locations','对话组',C.stats.locations],['orbs','场景交互点',C.stats.orbGroups],['tasks','任务',C.stats.tasks],['conversations','全部会话',C.stats.conversations],['code-groups','内部代码对话',C.stats.codeGroups],['orphans','语言包独立词条',C.orphans.length]]],['人物与能力',[['actors','角色',C.stats.characters],['interactables','可对话物体',C.stats.interactables],['other-actors','其他',C.stats.otherActors],['skills','技能',C.stats.skills],['attributes','属性',C.stats.attributes],['archetypes','人物原型',C.stats.archetypes]]],['物品与叙事',[['thoughts','思维阁',C.stats.thoughts],['items','物品',C.stats.items],['newspapers','结局报刊',C.stats.newspapers],['eastereggs','彩蛋文本',C.stats.easterEggs]]]];
    html+='<div class="index-columns">'+groups.map(function(g){return '<div class="rblock"><div class="rh">'+g[0]+'</div>'+g[1].map(function(x){return task(x[0],x[1]+'（'+x[2]+'）');}).join('')+'</div>';}).join('')+'</div>';
    main.innerHTML=html;status('索引');
  }
  function locations(){
    var r=currentRoute(),modes=[['game','游戏内首次出现'],['count','文本数量'],['name','名称']];
    var rows=orderedRows(C.locations,r,modes,{game:byGame,count:function(a,b){return b.entryCount-a.entryCount||byGame(a,b);},name:byName});
    var sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:'主页',route:'home'},{label:'会话'},{label:'对话组'}])+heading('对话组','依游戏内会话标题所标地点分卷，收录含对白正文的会话，共 '+C.locations.length+' 组；组名沿用游戏内通行称法。场景交互点与内部代码对话另见专目')+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div>'+encounterNote()+'<div class="sort-note">任务说明、无对白条目与测试记录，请在“任务”或“全部会话”中查阅；场景交互点、内部代码对话各有专目。</div><div class="record-list">';
    sliced.rows.forEach(function(l){html+=record(display(l.name),english(l.name),'location/'+encodeURIComponent(l.name.en),'',l.conversationCount+' 个会话 / '+l.entryCount+' 条');});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status('对话组',rows.length);
  }
  function locationDetail(key){
    var loc=C.locations.find(function(l){return l.name.en===key;});if(!loc)return notFound();
    var rows=C.conversations.filter(function(c){return c.location.en===key&&c.entryCount>0;});var r=currentRoute(),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:'主页',route:'home'},{label:'对话组',route:'locations'},{label:display(loc.name)}])+heading(display(loc.name),english(loc.name))+'<div class="record-list">';
    sliced.rows.forEach(function(c){html+=record(display(c.title),english(c.title),'conv/'+c.id,'',c.entryCount+' 条');});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(display(loc.name),rows.length);
  }
  function groupConfig(kind){
    if(kind==='orbs')return {title:'场景交互点（ORB）',route:'orbs',detail:'orb',type:'orb',list:C.orbs,note:'场景交互点的检视说明与提示、触发文本，按所在区域编排；亦收录无对白的检视条目。区域名称沿用游戏内通行译名，无对应译名时保留英文代码。'};
    return {title:'内部代码对话',route:'code-groups',detail:'codegroup',type:'code',list:C.codeGroups,note:'仅有内部区域或流程代码、暂无对应中文名的对话组，名称沿用英文代码。'};
  }
  function groupList(kind){
    var cfg=groupConfig(kind),r=currentRoute(),rows=cfg.list.slice().sort(byGame),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:'主页',route:'home'},{label:'对话组',route:'locations'},{label:cfg.title}])+heading(cfg.title,cfg.note)+'<div class="record-list">';
    sliced.rows.forEach(function(g){var sub=cfg.type==='code'?'内部流程代码':english(g.name);var count=cfg.type==='orb'?(g.conversationCount+' 个会话 / '+(g.entryCount+g.descriptionCount)+' 条文本'):(g.conversationCount+' 个会话 / '+g.entryCount+' 条');html+=record(display(g.name),sub,cfg.detail+'/'+encodeURIComponent(g.name.en),'',count);});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(cfg.title,rows.length);
  }
  function groupDetail(kind,key){
    var cfg=groupConfig(kind),group=cfg.list.find(function(l){return l.name.en===key;});if(!group)return notFound();
    var rows=C.conversations.filter(function(c){return c.groupType===cfg.type&&c.location.en===key&&(cfg.type==='orb'||c.entryCount>0);});var r=currentRoute(),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:'主页',route:'home'},{label:'对话组',route:'locations'},{label:cfg.title,route:cfg.route},{label:display(group.name)}])+heading(display(group.name),english(group.name))+'<div class="record-list">';
    sliced.rows.forEach(function(c){html+=record(display(c.title),english(c.title),'conv/'+c.id,'',countLabel(c));});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(display(group.name),rows.length);
  }
  function easterEggs(){
    var r=currentRoute(),rows=C.conversations.filter(function(c){return c.groupType==='easteregg';}).sort(byGame),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:'主页',route:'home'},{label:'其他叙事',route:'other'},{label:'彩蛋文本'}])+heading('彩蛋文本','游戏内彩蛋流程的说明与对白文本，共 '+rows.length+' 条')+'<div class="record-list">';
    sliced.rows.forEach(function(c){html+=record(display(c.title),english(c.title),'conv/'+c.id,'',countLabel(c));});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status('彩蛋文本',rows.length);
  }
  function conversations(taskOnly){
    var r=currentRoute(),modes=[['game','游戏内首次出现'],['name','名称'],['count','文本数量']];
    var source=taskOnly?C.conversations.filter(function(c){return c.isTask;}):C.conversations;
    var rows=orderedRows(source,r,modes,{game:byGame,name:byName,count:function(a,b){return b.entryCount-a.entryCount||byGame(a,b);}});
    var sliced=slicePage(rows,60,pageOf(r));var label=taskOnly?'任务':'全部会话';
    var html=crumb([{label:'主页',route:'home'},{label:label}])+heading(label,taskOnly?'游戏内任务的说明与子任务，共 '+rows.length+' 项':'游戏内会话的标题、说明与对白正文；仅具说明的任务条目一并收入')+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div>'+encounterNote()+'<div class="record-list">';
    sliced.rows.forEach(function(c){var parts=[display(c.location),english(c.title)];if(taskOnly&&c.subtasks.length)parts.push(c.subtasks.length+' 个子任务');var sub=parts.filter(function(x,i){return x&&x!==display(c.title)&&parts.indexOf(x)===i;}).join(' · ');html+=record(display(c.title),sub,'conv/'+c.id,'',countLabel(c));});main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(label,rows.length);
  }
  function loadScript(src){
    return new Promise(function(resolve,reject){var s=document.createElement('script');s.src=APP_BASE+src;s.onload=function(){resolve();};s.onerror=function(){reject(new Error(src));};document.head.appendChild(s);});
  }
  function dialogueNodes(rows){
    var nodes=[],byId=new Map();
    rows.forEach(function(row){
      var node=byId.get(String(row.id));
      if(!node){node=Object.assign({},row,{variants:[]});byId.set(String(row.id),node);nodes.push(node);}
      var variant=node.variants.find(function(v){return v.zh===row.zh&&v.en===row.en;});
      if(variant){variant.fields.push(row.field);}
      else{node.variants.push({zh:row.zh,en:row.en,fields:[row.field]});}
    });
    return nodes;
  }
  function conversation(id,r){
    var c=convById.get(String(id));if(!c)return notFound();
    var groupRoute=c.groupType==='dialogue'?'location/'+encodeURIComponent(c.location.en):c.groupType==='orb'?'orb/'+encodeURIComponent(c.location.en):c.groupType==='easteregg'?'eastereggs':c.groupType==='code'?'codegroup/'+encodeURIComponent(c.location.en):'';
    var groupLabel=c.groupType==='easteregg'?'彩蛋文本':display(c.location);
    var crumbs=[{label:'主页',route:'home'}];
    if(groupRoute)crumbs.push({label:groupLabel,route:groupRoute});else if(display(c.location)&&display(c.location)!==display(c.title)&&c.groupType!=='hidden')crumbs.push({label:display(c.location)});
    crumbs.push({label:display(c.title)});
    var headingEn=c.titleFromDescription&&c.originalTitle?english(c.originalTitle):english(c.title);
    main.innerHTML=crumb(crumbs)+heading(display(c.title),headingEn)+'<div class="search-progress">正在载入对话文本…</div>';status('正在载入');
    loadScript(c.file).then(function(){
      if(currentRoute().parts[1]!==String(id))return;
      var rows=window.DE_DIALOGUES[String(id)]||[];var nodes=dialogueNodes(rows);var nodeById=new Map(nodes.map(function(x){return[String(x.id),x];}));
      var nodesByBranch=new Map(),branchInfo=new Map();
      nodes.forEach(function(node){if(!nodesByBranch.has(node.branchId))nodesByBranch.set(node.branchId,[]);nodesByBranch.get(node.branchId).push(node);if(node.branchStart)branchInfo.set(node.branchId,node);});
      var mainNodes=nodesByBranch.get(0)||[];var mainUnits=mainNodes.map(function(node){return{node:node};});
      Array.from(branchInfo.values()).filter(function(node){return node.branchId!==0&&node.branchParent==null;}).forEach(function(node){mainUnits.push({branchId:node.branchId});});

      function optionText(node){
        var variant=node&&node.variants.find(function(v){return display(v).trim();});
        var text=variant?display(variant).replace(/\s+/g,' ').trim():'';
        if(!text)text='entry '+(node?node.id:'');
        return text.length>120?text.slice(0,120)+'…':text;
      }
      function nodeSpeaker(node){var actor=node&&actorById.get(String(node.actor));return actor?display(actor.name):'';}
      function returnLink(choice){
        var speaker=nodeSpeaker(choice),text=optionText(choice);
        return '<a class="branch-return" href="#conv/'+c.id+'?entry='+choice.id+'" title="'+esc((speaker?speaker+'：':'')+text)+'"><span class="return-kind">'+(choice.isMerge?'汇合至':'转至')+'</span><span class="return-text">'+esc((speaker?speaker+'：':'')+text)+'</span><span class="return-id">entry '+choice.id+'</span></a>';
      }
      function branchContinuation(hub){
        return '<div class="branch-continuation"><span>此处连接 '+hub.choices.length+' 个后续分支。</span>'+routeLink('conv/'+c.id+'?hub='+hub.id,'查看后续分支','xp-btn')+'</div>';
      }
      function renderBranch(branchId){
        var html='<div class="branch-sequence">';
        (nodesByBranch.get(branchId)||[]).forEach(function(node){html+=dialogueEntry(node,c);if(node.choices&&node.choices.length)html+=branchContinuation(node);});
        return html+'</div>';
      }
      function branchOption(choice,hub,index){
        if(!choice.branchStart||String(choice.branchParent)!==String(hub.id))return returnLink(choice);
        var label=choice.branchRejoins?'汇合分支':'独立后续';
        return '<details class="branch-option '+(choice.branchRejoins?'rejoins':'independent')+'" data-branch="'+choice.branchId+'"><summary><span class="option-text">'+esc(optionText(choice))+'</span><span class="option-number">选项 '+index+' / '+hub.choices.length+'</span><span class="option-kind">'+label+'</span></summary><div class="branch-option-body">'+renderBranch(choice.branchId)+'</div></details>';
      }
      function branchCluster(hub){
        var choices=hub.choices.map(function(choiceId){return nodeById.get(String(choiceId));}).filter(Boolean);
        var direct=choices.filter(function(choice){return choice.branchStart&&String(choice.branchParent)===String(hub.id);});
        var shared=direct.filter(function(choice){return choice.branchRejoins;});
        var independent=direct.filter(function(choice){return !choice.branchRejoins;});
        var returns=choices.filter(function(choice){return direct.indexOf(choice)<0;});
        var html='<div class="branch-cluster"><div class="branch-cluster-title">'+(hub.branchKind==='choice'?'主角选项分支':'条件分支')+' · 共 '+choices.length+' 项<span>点击选项展开后续</span></div>';
        if(shared.length){html+='<div class="branch-shared"><div class="branch-shared-title">可汇合的分支</div>';shared.forEach(function(choice){html+=branchOption(choice,hub,hub.choices.indexOf(choice.id)+1);});html+='</div>';}
        if(independent.length){html+='<div class="branch-independent-list"><div class="branch-shared-title">独立后续</div>';independent.forEach(function(choice){html+=branchOption(choice,hub,hub.choices.indexOf(choice.id)+1);});html+='</div>';}
        if(returns.length){html+='<div class="branch-return-list"><div class="branch-shared-title">汇合或转至已有段落</div>';returns.forEach(function(choice){html+=returnLink(choice);});html+='</div>';}
        return html+'</div>';
      }
      function renderUnit(unit){
        if(unit.node){var node=unit.node;return dialogueEntry(node,c)+(node.choices&&node.choices.length?branchCluster(node):'');}
        var branch=nodesByBranch.get(unit.branchId)||[],first=branch[0];
        return '<div class="branch-cluster orphan-branch"><div class="branch-cluster-title">未接入主流程的独立段落</div><details class="branch-option independent"><summary><span class="option-text">'+esc(optionText(first))+'</span><span class="option-number">分支 '+unit.branchId+'</span><span class="option-kind">独立段落</span></summary><div class="branch-option-body">'+renderBranch(unit.branchId)+'</div></details></div>';
      }

      var target=r.query.get('entry'),targetNode=nodeById.get(String(target));
      var focusBranchId=r.query.has('branch')?Number(r.query.get('branch')):null;
      if(targetNode&&targetNode.branchId!==0)focusBranchId=targetNode.branchId;
      var hub=!targetNode&&focusBranchId==null&&r.query.has('hub')?nodeById.get(String(r.query.get('hub'))):null;
      var units=mainUnits,focusNote='';
      if(focusBranchId!=null&&focusBranchId!==0&&nodesByBranch.has(focusBranchId)){
        units=(nodesByBranch.get(focusBranchId)||[]).map(function(node){return{node:node};});
        var info=branchInfo.get(focusBranchId),parent=info&&info.branchParent!=null?nodeById.get(String(info.branchParent)):null;
        var backRoute=parent?'conv/'+c.id+'?hub='+parent.id:'conv/'+c.id;
        focusNote='<div class="branch-focus-note"><div><strong>正在查看独立分支：</strong>'+esc(optionText(info||units[0]&&units[0].node))+'</div><span class="focus-actions">'+routeLink('conv/'+c.id,'回到开头','xp-btn')+routeLink(backRoute,'返回上一级','xp-btn')+'</span></div>';
      }else if(hub){
        units=[{node:hub}];
        var parentRoute=hub.branchId===0?'conv/'+c.id+'?entry='+hub.id:'conv/'+c.id+'?branch='+hub.branchId;
        focusNote='<div class="branch-focus-note"><div><strong>正在查看后续分支：</strong>'+esc(optionText(hub))+'</div><span class="focus-actions">'+routeLink('conv/'+c.id,'回到开头','xp-btn')+routeLink(parentRoute,'返回上一级','xp-btn')+'</span></div>';
      }

      var page=pageOf(r);
      if(target){var idx=units.findIndex(function(u){return u.node&&String(u.node.id)===String(target);});if(idx>=0)page=Math.floor(idx/40)+1;}
      var sliced=slicePage(units,40,page);var html=crumb(crumbs)+heading(display(c.title),headingEn);
      var noticeMain,noticeHint;
      if(c.groupType==='hidden'){noticeMain='内部占位文本（不列入导航与搜索） · 会话 ID '+c.id;noticeHint='此为开发阶段的占位、未完成记录或备注，仅收于“全部会话”与导出文件。';}
      else if(!c.entryCount){noticeMain=(display(c.location)||'说明文本')+' · 检视说明 · 会话 ID '+c.id;noticeHint='此条无对白，内容为游戏内的检视说明。';}
      else {noticeMain=display(c.location)+' · '+nodes.length+' 个条目 · '+rows.length+' 条文本 · 会话 ID '+c.id;noticeHint='正文按游戏内顺序排列；选项可展开阅读，后续分支可单独打开。';}
      html+='<div class="notice">'+esc(noticeMain)+'<br>'+esc(noticeHint)+'</div>'+focusNote;
      if(c.description.zh||c.description.en)html+='<div class="conversation-desc">'+pairHtml(c.description)+'</div>';
      if(c.subtasks.length){html+='<div class="bonus-section"><h3>子任务标题</h3>'+c.subtasks.map(function(s){return pairHtml(s.text);}).join('')+'</div>';}
      if(!c.entryCount&&c.titleFromDescription&&c.originalTitle&&c.originalTitle.en)html+='<div class="sort-note">游戏内原始标题：'+esc(c.originalTitle.en)+'</div>';
      var fav=favButton('conv:'+c.id,{title:display(c.title),zh:c.description.zh,en:c.description.en,route:'conv/'+c.id});
      if(c.entryCount){
        html+='<div class="toolbar-row"><span>本页 '+sliced.rows.length+' 个条目</span><span class="spacer"></span>'+fav+'</div><div class="main-sequence">';
        sliced.rows.forEach(function(unit){html+=renderUnit(unit);});
        html+='</div>'+pager(units.length,40,sliced.page,r.raw);
      }else{
        html+='<div class="toolbar-row"><span>'+(c.groupType==='hidden'?'内部占位':(c.groupType==='easteregg'?'彩蛋文本':'检视说明'))+'</span><span class="spacer"></span>'+fav+'</div>';
      }
      main.innerHTML=html;status(display(c.title),c.entryCount||((c.description.zh||c.description.en)?1:0));
      if(target){var el=document.getElementById('entry-'+target);if(el)setTimeout(function(){el.scrollIntoView({block:'center'});},0);}
    }).catch(function(){main.innerHTML+='<div class="notice yellow">对话文件加载失败：'+esc(c.file)+'</div>';});
  }
  function fieldLabel(fields){
    return fields.map(function(f){return f==='Dialogue Text'?'正文':f==='Menu Text'?'菜单文本':f.replace('Alternate','条件变体 ');}).join(' / ');
  }
  function dialogueEntry(row,c){
    var actor=actorById.get(String(row.actor));var skill=actorByArticy.get(row.skill);var speaker=actor?display(actor.name):'';var enSpeaker=actor?english(actor.name):'';
    if(skill&&skill!==actor)speaker+=(speaker?' · ':'')+display(skill.name);
    var route='conv/'+c.id+'?entry='+row.id;var key='line:'+c.id+':'+row.id+':'+row.field;
    var html='<div class="entry '+(row.isPlayerOption?'player-option':'')+'" id="entry-'+row.id+'"><div class="entry-top">'+(actor?image('assets/portraits/'+actor.portrait,'entry-avatar',speaker):'')+'<div class="speaker">'+esc(speaker)+(enSpeaker&&prefs.en?' <span class="mono">'+esc(enSpeaker)+'</span>':'')+'</div>';
    if(row.isPlayerOption)html+='<span class="branch-tag choice">主角选项</span>';else if(row.isPlayer)html+='<span class="branch-tag">主角台词</span>';
    if(row.isMerge)html+='<span class="branch-tag merge">分支汇合</span>';
    html+=favButton(key,{title:speaker||display(c.title),zh:row.zh,en:row.en,route:route})+'</div><div class="eid">'+esc(row.articy)+' · entry '+row.id+'</div>';
    row.variants.forEach(function(v){
      html+='<div class="text-variant">'+((row.variants.length>1||v.fields[0]!=='Dialogue Text')?'<div class="variant-tag">'+esc(fieldLabel(v.fields))+'</div>':'')+pairHtml(v)+'</div>';
    });
    return html+'</div>';
  }
  function actorList(skillMode){
    var variants=C.actors.filter(function(a){return a.category==='skill-variant';});
    var source=skillMode==='skills'?C.skills.concat(variants):skillMode==='attributes'?C.attributes:skillMode==='interactables'?C.actors.filter(function(a){return a.category==='interactable';}):C.actors.filter(function(a){return a.category==='character';});
    var r=currentRoute(),modes=[['game','游戏内首次出现'],['count','台词数量'],['name','名称']];
    var rows=orderedRows(source,r,modes,{game:byGame,count:function(a,b){return b.dialogueCount-a.dialogueCount||byGame(a,b);},name:byName});
    var sliced=slicePage(rows,60,pageOf(r));var label=skillMode==='skills'?'技能':skillMode==='attributes'?'属性':skillMode==='interactables'?'可对话物体':'角色';
    var subtitle=skillMode==='skills'?'24 项技能，另含 '+variants.length+' 条技能台词变体':skillMode==='attributes'?'4 项基础属性':skillMode==='interactables'?'可对话物体、书刊与环境的交互文本及关联台词':'人物名称、说明与关联台词数量；可对话物体及其他记录另列';
    var html=crumb([{label:'主页',route:'home'},{label:label}])+heading(label,subtitle)+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div>'+encounterNote()+'<div class="record-list">';
    sliced.rows.forEach(function(a){var sub=english(a.name);if(a.category==='skill-variant')sub+=' · 技能台词变体';if(a.firstConversation)sub+=' · 首次：会话 '+a.firstConversation+' / entry '+a.firstEntry;html+=record(display(a.name),sub,'actor/'+a.id,image('assets/portraits/'+a.portrait,'thumb',display(a.name)),a.dialogueCount+' 条');});main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status(label,rows.length);
  }
  function otherActors(){
    var source=C.actors.filter(function(a){return a.category==='other';});var r=currentRoute(),modes=[['original','游戏数据原顺序'],['name','名称']];
    var rows=orderedRows(source,r,modes,{original:function(a,b){return a.id-b.id;},name:byName});var sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:'主页',route:'home'},{label:'其他'}])+heading('其他','无对白正文的其他人物与物件记录，共 '+source.length+' 条')+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div><div class="record-list">';
    sliced.rows.forEach(function(a){var sub=english(a.name)+' · Actor '+a.id+' · '+(a.isNPC?'NPC 标记':'非 NPC')+' · 源名：'+a.sourceName;html+=record(display(a.name),sub,'actor/'+a.id,image('assets/portraits/'+a.portrait,'thumb',display(a.name)),'0 条');});
    main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status('其他',rows.length);
  }
  function actorDetail(id){
    var a=actorById.get(String(id));if(!a)return notFound();
    var section=a.category==='interactable'?{label:'可对话物体',route:'interactables'}:a.category==='other'?{label:'其他',route:'other-actors'}:(a.category==='skill'||a.category==='skill-variant')?{label:'技能',route:'skills'}:a.category==='attribute'?{label:'属性',route:'attributes'}:{label:'角色',route:'actors'};
    var html=crumb([{label:'主页',route:'home'},{label:section.label,route:section.route},{label:display(a.name)}]);
    if(a.category==='other')html+='<div class="notice">该记录在游戏中没有对白正文。</div>';
    html+='<div class="detail-head">'+image('assets/portraits/'+a.portrait,'thumb large',display(a.name))+'<div class="detail-title"><h1>'+esc(display(a.name))+'</h1><div class="english-name">'+esc(english(a.name))+'</div><div class="mono articy">'+esc(a.articy)+'</div><div class="toolbar-row">'+routeLink('search?actor='+a.id,'查看 '+a.dialogueCount+' 条关联台词','xp-btn')+favButton('actor:'+a.id,{title:display(a.name),zh:a.description.zh,en:a.description.en,route:'actor/'+a.id})+'</div></div></div>';
    if(a.description.zh||a.description.en)html+='<div class="bonus-section"><h3>说明</h3>'+pairHtml(a.description)+'</div>';
    if(a.longDescription.zh||a.longDescription.en)html+='<div class="bonus-section"><h3>完整描述</h3>'+pairHtml(a.longDescription)+'</div>';
    if(a.abilityDescription)html+='<div class="bonus-section"><h3>属性说明</h3>'+pairHtml(a.abilityDescription)+'</div>';
    main.innerHTML=html;status(display(a.name),a.dialogueCount);
  }
  function thoughtList(){
    var r=currentRoute(),modes=[['original','游戏数据原顺序'],['name','名称']];var rows=orderedRows(C.thoughts,r,modes,{name:byName});
    var html=crumb([{label:'主页',route:'home'},{label:'思维阁'}])+heading('思维阁','53 个思维 · 研究描述、完成描述及全部加成')+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div><div class="record-list">';
    rows.forEach(function(t){html+=record(display(t.name),english(t.name),'thought/'+t.key,image('assets/thoughts/'+t.icon,'thumb square',display(t.name)),(t.researchBonuses.length+t.completionBonuses.length)+' 条加成');});main.innerHTML=html+'</div>';status('思维阁',rows.length);
  }
  function thoughtDetail(key){
    var t=thoughtByKey.get(key);if(!t)return notFound();var html=crumb([{label:'主页',route:'home'},{label:'思维阁',route:'thoughts'},{label:display(t.name)}]);
    html+='<div class="detail-head">'+image('assets/thoughts/'+t.icon,'thumb thought',display(t.name))+'<div class="detail-title"><h1>'+esc(display(t.name))+'</h1><div class="english-name">'+esc(english(t.name))+'</div>'+favButton('thought:'+t.key,{title:display(t.name),zh:t.description.zh,en:t.description.en,route:'thought/'+t.key})+'</div></div>';
    html+='<div class="bonus-section"><h3>研究描述</h3>'+pairHtml(t.description)+'</div><div class="bonus-section"><h3>完成描述</h3>'+pairHtml(t.completionDescription)+'</div>';
    html+=bonusSection('研究加成',t.researchBonuses)+bonusSection('完成加成',t.completionBonuses);main.innerHTML=html;status(display(t.name),t.researchBonuses.length+t.completionBonuses.length);
  }
  function bonusSection(label,rows){var html='<div class="bonus-section"><h3>'+label+'（'+rows.length+'）</h3>';rows.forEach(function(b){html+='<div class="bonus-row"><div class="bonus-effect">'+esc(b.effect)+'</div>'+pairHtml(b.text)+'</div>';});return html+'</div>';}
  function itemList(){
    var r=currentRoute(),modes=[['original','游戏数据原顺序'],['name','名称']];var rows=orderedRows(C.items,r,modes,{name:byName}),sliced=slicePage(rows,60,pageOf(r));
    var html=crumb([{label:'主页',route:'home'},{label:'物品'}])+heading('物品','物品名称、描述与装备台词（不含数值效果与加成）')+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div><div class="record-list">';
    sliced.rows.forEach(function(i){html+=record(display(i.name),english(i.name),'item/'+i.key,image('assets/items/'+i.icon,'thumb square',display(i.name)));});main.innerHTML=html+'</div>'+pager(rows.length,60,sliced.page,r.raw);status('物品',rows.length);
  }
  function itemDetail(key){
    var i=itemByKey.get(key);if(!i)return notFound();var html=crumb([{label:'主页',route:'home'},{label:'物品',route:'items'},{label:display(i.name)}]);
    html+='<div class="detail-head">'+image('assets/items/'+i.icon,'thumb thought',display(i.name))+'<div class="detail-title"><h1>'+esc(display(i.name))+'</h1><div class="english-name">'+esc(english(i.name))+'</div>'+favButton('item:'+i.key,{title:display(i.name),zh:i.description.zh,en:i.description.en,route:'item/'+i.key})+'</div></div><div class="bonus-section"><h3>物品描述</h3>'+pairHtml(i.description)+'</div>';
    if(i.quipLine.zh||i.quipLine.en)html+='<div class="bonus-section"><h3>装备台词</h3>'+pairHtml(i.quipLine)+'</div>';main.innerHTML=html;status(display(i.name));
  }
  function simpleList(type){
    var config={newspapers:['结局报刊',C.newspapers,'title'],areas:['地点名称',C.areas,'name'],archetypes:['人物原型',C.archetypes,'name']}[type];var field=config[2];
    var r=currentRoute(),modes=[['original','游戏数据原顺序'],['name','名称']];var indexed=config[1].map(function(x,i){return{x:x,index:i};});
    var rows=orderedRows(indexed,r,modes,{name:function(a,b){return display(a.x[field]).localeCompare(display(b.x[field]),'zh-CN');}});
    var sub=type==='areas'?'同一地点的多场景名称合并列示；地点名称与对话组各自成目':type==='newspapers'?'各结局的报刊原文':'人物原型说明';
    var html=crumb([{label:'主页',route:'home'},{label:config[0]}])+heading(config[0],sub)+'<div class="toolbar-row">'+sortMenu(r,modes)+'</div><div class="record-list">';
    rows.forEach(function(row){var sub=english(row.x[field]),img='';if(type==='areas'&&row.x.sourceKeys.length>1)sub+=' · 含 '+row.x.sourceKeys.length+' 个场景条目';if(type==='newspapers')img=image('assets/newspapers/'+row.x.image,'thumb newspaper',display(row.x.title));html+=record(display(row.x[field]),sub,type+'/'+row.index,img);});main.innerHTML=html+'</div>';status(config[0],rows.length);
  }
  function simpleDetail(type,index){
    var config={newspapers:['结局报刊',C.newspapers,'title','description'],areas:['地点名称',C.areas,'name',null],archetypes:['人物原型',C.archetypes,'name','description']}[type];var x=config[1][Number(index)];if(!x)return notFound();
    var html=crumb([{label:'主页',route:'home'},{label:config[0],route:type},{label:display(x[config[2]])}])+heading(display(x[config[2]]),english(x[config[2]]));
    if(config[3])html+='<div class="bonus-section">'+pairHtml(x[config[3]])+'</div>';
    if(type==='areas'&&x.sourceKeys.length>1)html+='<div class="notice">该地点包含 '+x.sourceKeys.length+' 个游戏场景。</div>';
    main.innerHTML=html;status(display(x[config[2]]));
  }
  function orphans(){
    var r=currentRoute(),sliced=slicePage(C.orphans,80,pageOf(r));var html=crumb([{label:'主页',route:'home'},{label:'语言包独立词条'}])+heading('语言包独立词条','官方语言包中的独立中文词条，暂无英文对照')+'<div class="record-list">';
    sliced.rows.forEach(function(o){html+='<div class="entry"><div class="eid">'+esc(o.term)+'</div><div class="game-text zh">'+esc(o.zh)+'</div></div>';});main.innerHTML=html+'</div>'+pager(C.orphans.length,80,sliced.page,r.raw);status('语言包独立词条',C.orphans.length);
  }
  function options(){
    function sizeOptions(current){return [['small','较小'],['standard','标准'],['larger','较大'],['large','大']].map(function(x){return '<option value="'+x[0]+'" '+(current===x[0]?'selected':'')+'>'+x[1]+'</option>';}).join('');}
    var html=crumb([{label:'主页',route:'home'},{label:'选项'}])+heading('选项','显示、界面与搜索设置保存在本机浏览器')+
      '<div class="filter-panel"><h3>界面与字体</h3>'+
      '<div class="size-setting"><label for="uiSize">界面大小</label><select id="uiSize" data-size-pref="ui">'+sizeOptions(prefs.ui)+'</select><span>调整导航、图标、间距与整体布局。</span></div>'+
      '<div class="size-setting"><label for="fontSize">字体大小</label><select id="fontSize" data-size-pref="font">'+sizeOptions(prefs.font)+'</select><span>仅调整文字大小，不改变界面布局。</span></div>'+
      '<div class="size-note">界面与字体各分较小、标准、较大、大四档，默认为“标准”；更改即时生效，并保存在本机浏览器中。</div></div>'+
      '<div class="filter-panel"><h3>显示选项</h3><label class="checkbox"><input type="checkbox" data-pref="en" '+(prefs.en?'checked':'')+'>显示英文对照</label><label class="checkbox"><input type="checkbox" data-pref="ids" '+(prefs.ids?'checked':'')+'>显示条目 ID</label></div><div class="filter-panel"><h3>主题</h3><div class="rbody">可使用顶部工具栏右侧的主题选择器切换 Luna 蓝、橄榄绿、银色、Windows 经典和 XP Embedded。</div></div>';main.innerHTML=html;status('选项');
  }
  function support(){
    var s=C.stats;var html=crumb([{label:'主页',route:'home'},{label:'支持'}])+heading('数据与来源','站内游戏文案均取自游戏原始文件');
    html+='<table class="about-table"><tr><td>对话英文源</td><td>DialogueDatabase（dialoguebundle）</td></tr><tr><td>对话中文源</td><td>DialoguesLockitChinese（官方简体中文）</td></tr><tr><td>通用英文源</td><td>GeneralLockitEnglish</td></tr><tr><td>通用中文源</td><td>GeneralLockitChinese（官方简体中文）</td></tr><tr><td>条目对应</td><td>按游戏内部文本编号逐条对应（Articy ID / I2 Localization Term）</td></tr><tr><td>未收录内容</td><td>物品数值效果与加成、界面按钮、设置说明、操作教程、字体资源</td></tr><tr><td>思维与单列文本</td><td>53 个思维的研究描述与完成描述、'+s.thoughtBonuses+' 条研究/完成加成；'+C.orphans.length+' 条语言包独立词条</td></tr></table>';
    html+='<div class="notice">对话中文词条覆盖：'+s.chineseDialogueTermsMatched.toLocaleString('zh-CN')+' / '+s.chineseDialogueTermsTotal.toLocaleString('zh-CN')+'。仅呈现游戏提供的语言版本，缺失处留空。</div><div class="toolbar-row"><a class="xp-btn" href="'+APP_BASE+'export/core.json">打开结构化数据</a><a class="xp-btn" href="'+APP_BASE+'export/dialogues.jsonl.gz">下载对话 JSONL（gzip）</a></div>';main.innerHTML=html;status('数据与来源');
  }
  function favoritesPage(){
    var rows=Object.keys(favorites).map(function(k){return favorites[k];});var html=crumb([{label:'主页',route:'home'},{label:'收藏夹'}])+heading('收藏夹','保存在本机浏览器');
    if(!rows.length)html+='<div class="empty">尚无收藏。可点击文案条目右上角的“☆ 收藏”。</div>';
    rows.forEach(function(x){html+='<a class="result" data-route="'+esc(x.route)+'" href="#'+esc(x.route)+'"><div class="speaker">'+esc(x.title)+'</div><div class="game-text zh">'+esc(x.zh)+'</div><div class="game-text en">'+esc(x.en)+'</div></a>';});main.innerHTML=html;status('收藏夹',rows.length);
  }
  function historyPage(){
    var html=crumb([{label:'主页',route:'home'},{label:'历史'}])+heading('历史','最近浏览的页面');
    if(!historyRows.length)html+='<div class="empty">暂无浏览历史。</div>';else html+='<div class="record-list">'+historyRows.map(function(x){return record(x.title,new Date(x.time).toLocaleString('zh-CN'),x.route);}).join('')+'</div>';main.innerHTML=html;status('历史',historyRows.length);
  }
  function loadSearch(){
    if(searchPromise)return searchPromise;
    var files=window.DE_SEARCH_MANIFEST.files;var loaded=0;
    status('正在加载全文索引');searchPromise=files.reduce(function(p,file){return p.then(function(){return loadScript(file).then(function(){loaded++;var el=document.querySelector('.search-progress');if(el)el.textContent='正在加载全文索引 '+loaded+' / '+files.length+'…';});});},Promise.resolve());return searchPromise;
  }
  function coreMatches(q,scope){
    if(!q)return[];var out=[];function match(){var text=Array.prototype.slice.call(arguments).join('\n').toLowerCase();return text.indexOf(q)>=0;}
    function add(type,obj,text,route,subtype,extra){if(match(obj.zh,obj.en,text.zh,text.en))out.push(Object.assign({type:subtype||type,title:display(obj),zh:text.zh,en:text.en,route:route},extra||{}));}
    if(scope==='all'||scope==='thoughts')C.thoughts.forEach(function(t){add('思维',t.name,t.description,'thought/'+t.key);if(t.completionDescription.zh.toLowerCase().indexOf(q)>=0||t.completionDescription.en.toLowerCase().indexOf(q)>=0)add('思维',t.name,t.completionDescription,'thought/'+t.key,'思维完成描述');});
    if(scope==='all'||scope==='items')C.items.forEach(function(i){add('物品',i.name,i.description,'item/'+i.key);});
    if(scope==='all'||scope==='actors')C.actors.forEach(function(a){if(a.category==='character')add('角色',a.name,a.longDescription,'actor/'+a.id,null,{actorOrder:a.gameOrder});});
    if(scope==='all'||scope==='interactables')C.actors.forEach(function(a){if(a.category==='interactable')add('可对话物体',a.name,a.longDescription,'actor/'+a.id,null,{actorOrder:a.gameOrder});});
    if(scope==='all'||scope==='skills')C.actors.forEach(function(a){if(a.category==='skill'||a.category==='skill-variant')add('技能',a.name,a.longDescription,'actor/'+a.id,a.category==='skill-variant'?'技能台词变体':'技能',{actorOrder:a.gameOrder});});
    if(scope==='all'||scope==='locations'){
      C.locations.forEach(function(l){if(match(l.name.zh,l.name.en))out.push({type:'对话组',title:display(l.name),zh:'',en:'',route:'location/'+encodeURIComponent(l.name.en),location:display(l.name),locationOrder:l.gameOrder});});
      C.orbs.forEach(function(l){if(match(l.name.zh,l.name.en))out.push({type:'场景交互点',title:display(l.name),zh:'',en:'',route:'orb/'+encodeURIComponent(l.name.en),location:display(l.name),locationOrder:l.gameOrder});});
      C.codeGroups.forEach(function(l){if(match(l.name.zh,l.name.en))out.push({type:'内部代码对话',title:display(l.name),zh:'',en:'',route:'codegroup/'+encodeURIComponent(l.name.en),location:display(l.name),locationOrder:l.gameOrder});});
      C.areas.forEach(function(a,i){if(match(a.name.zh,a.name.en))out.push({type:'地点名称',title:display(a.name),zh:'',en:'',route:'areas/'+i});});
    }
    if(scope==='all'||scope==='tasks')C.conversations.forEach(function(c){if(c.isTask)add('任务',c.title,c.description,'conv/'+c.id,null,{location:display(c.location),conversation:display(c.title),gameOrder:c.gameOrder,locationOrder:c.gameOrder});});
    if(scope==='all'||scope==='other'){
      C.newspapers.forEach(function(n,i){add('报刊',n.title,n.description,'newspapers/'+i);});
      C.archetypes.forEach(function(a,i){add('人物原型',a.name,a.description,'archetypes/'+i);});
      C.actors.forEach(function(a){if(a.category==='other')add('其他',a.name,a.longDescription,'actor/'+a.id,null,{actorOrder:a.gameOrder});});
      C.orphans.forEach(function(o,i){if(o.zh.toLowerCase().indexOf(q)>=0)out.push({type:'语言包独立词条',title:o.term,zh:o.zh,en:'',route:'orphans?p='+(Math.floor(i/80)+1)});});
    }return out;
  }
  function searchKey(r){var q=new URLSearchParams(r.query);q.delete('p');return r.path+'?'+q.toString();}
  function dedupeResults(rows){
    var seen=new Map(),out=[];
    rows.forEach(function(x){
      var key=x.dialogueResult?('dialogue\0'+x.convId+'\0'+x.actorId+'\0'+x.zh+'\0'+x.en):(x.route+'\0'+x.zh+'\0'+x.en);
      if(seen.has(key)){var existing=seen.get(key);existing.occurrences=(existing.occurrences||1)+1;return;}
      x.occurrences=1;seen.set(key,x);out.push(x);
    });return out;
  }
  function sortSearchResults(rows,mode){
    function locOrder(x){return x.locationOrder==null?1000000000:x.locationOrder;}
    function gameOrder(x){return x.gameOrder==null?1000000000:x.gameOrder;}
    rows.sort(function(a,b){
      if(mode==='actor')return (a.actorOrder==null?1000000000:a.actorOrder)-(b.actorOrder==null?1000000000:b.actorOrder)||String(a.title).localeCompare(String(b.title),'zh-CN')||locOrder(a)-locOrder(b)||gameOrder(a)-gameOrder(b)||(a.entryOrder||0)-(b.entryOrder||0);
      if(!!a.dialogueResult!==!!b.dialogueResult)return a.dialogueResult?1:-1;
      return locOrder(a)-locOrder(b)||gameOrder(a)-gameOrder(b)||(a.entryOrder||0)-(b.entryOrder||0)||String(a.type).localeCompare(String(b.type),'zh-CN');
    });
  }
  function performSearch(r){
    var q=(r.query.get('q')||'').trim();var query=q.toLowerCase();var scope=r.query.get('scope')||'all';var actor=r.query.get('actor')||'';var skill=r.query.get('skill')||'';var loc=r.query.get('loc')||'';
    var signature=searchKey(r);if(signature===searchSignature)return Promise.resolve();searchSignature=signature;searchResults=[];searchLoading=true;renderSearchShell(r,'正在检索…');
    var needsDialogue=scope==='all'||scope==='dialogue'||scope==='examine'||scope==='other';var loader=needsDialogue?loadSearch():Promise.resolve();
    return loader.then(function(){
      var out=coreMatches(query,scope);
      if(needsDialogue){window.DE_SEARCH.forEach(function(row){
        var conv=convById.get(String(row[0]));if(!conv)return;var isDesc=row[4]==='Description';
        if(scope==='dialogue'&&isDesc)return;
        if(scope==='other'&&conv.groupType!=='easteregg')return;
        if(scope==='examine'&&!isDesc&&conv.groupType!=='easteregg')return;
        if(actor&&String(row[2])!==actor)return;if(skill&&row[3]!==skill)return;if(loc&&conv.location.en!==loc)return;
        var zh=row[5]||'',en=row[6]||'';if(query&&zh.toLowerCase().indexOf(query)<0&&en.toLowerCase().indexOf(query)<0)return;
        var a=actorById.get(String(row[2]));var location=C.locations.find(function(l){return l.name.en===conv.location.en;})||C.orbs.find(function(l){return l.name.en===conv.location.en;});
        if(isDesc){out.push({type:conv.groupType==='easteregg'?'彩蛋文本':'场景交互点文本',title:display(conv.title),zh:zh,en:en,route:'conv/'+conv.id,location:conv.groupType==='easteregg'?'彩蛋文本':display(conv.location),conversation:display(conv.title),field:'Description',dialogueResult:false,convId:conv.id,actorId:0,gameOrder:conv.gameOrder,entryOrder:0,locationOrder:location?location.gameOrder:conv.gameOrder,actorOrder:1000000000});return;}
        out.push({type:conv.groupType==='easteregg'?'彩蛋文本':row[8]?'主角选项':row[4]==='Menu Text'?'菜单文本':'对话',title:a?display(a.name):display(conv.title),zh:zh,en:en,route:'conv/'+row[0]+'?entry='+row[1],location:display(conv.location),conversation:display(conv.title),field:row[4],articy:row[1],dialogueResult:true,convId:conv.id,actorId:row[2],gameOrder:conv.gameOrder,entryOrder:row[7]||0,locationOrder:location?location.gameOrder:conv.gameOrder,actorOrder:a?a.gameOrder:1000000000});
      });}
      out=dedupeResults(out);sortSearchResults(out,r.query.get('sort')||'game');
      searchResults=out;searchLoading=false;if(searchKey(currentRoute())===signature)renderSearchResults(currentRoute());
    }).catch(function(e){searchLoading=false;main.innerHTML+='<div class="notice yellow">全文索引加载失败，请检查 data/search 目录。</div>';});
  }
  function searchFilters(r){
    var scope=r.query.get('scope')||'all',actor=r.query.get('actor')||'',skill=r.query.get('skill')||'',loc=r.query.get('loc')||'';
    function options(rows,value,label){return rows.map(function(x){return '<option value="'+esc(x[0])+'" '+(value===String(x[0])?'selected':'')+'>'+esc(x[1])+'</option>';}).join('');}
    return '<div class="filter-panel"><h3>搜索选项</h3><div class="filter-group"><label class="fg">搜索范围</label><select data-search-filter="scope">'+options([['all','全部文案'],['dialogue','仅对话正文'],['examine','仅场景交互点与彩蛋文本'],['tasks','仅任务'],['locations','地点与对话组'],['thoughts','仅思维'],['items','仅物品'],['actors','仅角色'],['interactables','仅可对话物体'],['skills','仅技能'],['other','报刊与其他']],scope)+'</select></div><div class="filter-group"><label class="fg">按说话者筛选</label><select data-search-filter="actor"><option value="">全部说话者</option>'+options(C.actors.filter(function(a){return a.dialogueCount>0;}).map(function(a){return[a.id,display(a.name)];}),actor)+'</select></div><div class="filter-group"><label class="fg">按技能筛选</label><select data-search-filter="skill"><option value="">全部技能</option>'+options(C.skills.map(function(a){return[a.articy,display(a.name)];}),skill)+'</select></div><div class="filter-group"><label class="fg">按对话组筛选</label><select data-search-filter="loc"><option value="">全部对话组</option>'+options(C.locations.map(function(l){return[l.name.en,display(l.name)];}).concat(C.orbs.map(function(l){return[l.name.en,'交互点 · '+display(l.name)];})),loc)+'</select></div><label class="checkbox"><input type="checkbox" data-pref="en" '+(prefs.en?'checked':'')+'>显示英文对照</label><label class="checkbox"><input type="checkbox" data-pref="ids" '+(prefs.ids?'checked':'')+'>显示条目 ID</label><button class="search-btn" data-action="search">重新搜索</button></div>';
  }
  function searchSortOptions(r){var sort=r.query.get('sort')||'game';return '<select data-search-filter="sort"><option value="game" '+(sort==='game'?'selected':'')+'>游戏内顺序</option><option value="location" '+(sort==='location'?'selected':'')+'>按地点归类</option><option value="actor" '+(sort==='actor'?'selected':'')+'>按说话者归类</option></select>';}
  function renderSearchShell(r,message){
    var q=r.query.get('q')||'';main.innerHTML=crumb([{label:'主页',route:'home'},{label:'全文搜索'}])+heading('全文搜索',q?'检索“'+q+'”':'输入关键词，或使用角色/技能/对话组筛选')+'<div class="toolbar-row"><input type="text" id="resultQuery" value="'+esc(q)+'" style="flex:1;min-width:180px">'+searchSortOptions(r)+'<button class="xp-btn" data-action="search">搜索</button></div><div class="search-progress">'+esc(message||'')+'</div>';status('正在搜索');
  }
  function renderSearchResults(r){
    var q=r.query.get('q')||'';var sliced=slicePage(searchResults,50,pageOf(r));var html=crumb([{label:'主页',route:'home'},{label:'全文搜索'}])+heading('全文搜索',q?'检索“'+q+'”':'筛选结果')+'<div class="result-head"><span class="count">共 '+searchResults.length.toLocaleString('zh-CN')+' 条</span><span class="spacer"></span><span class="sort">排序：'+searchSortOptions(r)+'</span></div><div class="sort-note">同一会话、同一说话者的重复语句合并显示，并注明出现次数；对话页保留游戏内全部原始条目。</div>';
    if(!searchResults.length)html+='<div class="empty">没有找到匹配文案。</div>';
    var previousGroup='',sortMode=r.query.get('sort')||'game';
    sliced.rows.forEach(function(x){var group=sortMode==='actor'?x.title:(x.dialogueResult?(x.location+' › '+x.conversation):x.type);if(group!==previousGroup){html+='<div class="search-group">'+esc(group)+'</div>';previousGroup=group;}html+='<a class="result" data-route="'+esc(x.route)+'" href="#'+esc(x.route)+'"><div class="rmeta"><span class="loc">'+esc(x.location||x.type)+'</span><span class="cat">'+esc(x.type)+'</span>'+(x.occurrences>1?'<span class="occurrence-tag">出现 '+x.occurrences+' 次</span>':'')+(x.articy?'<span class="eid">entry '+esc(x.articy)+'</span>':'')+'</div>'+(x.dialogueResult?'<div class="result-context">'+esc(x.conversation)+'</div>':'')+'<div class="speaker">'+esc(x.title)+'</div><div class="game-text zh">'+highlight(x.zh,q)+'</div><div class="game-text en">'+highlight(x.en,q)+'</div></a>';});
    html+=pager(searchResults.length,50,sliced.page,r.raw);main.innerHTML=html;status('搜索完成',searchResults.length);
  }
  function highlight(text,q){var safe=esc(text);if(!q)return safe;var safeQ=esc(q).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');try{return safe.replace(new RegExp(safeQ,'gi'),function(m){return'<mark>'+m+'</mark>';});}catch(e){return safe;}}
  function searchPage(r){
    sidebar.classList.remove('nav-mode');sidebar.innerHTML=searchFilters(r);
    var hasQuery=(r.query.get('q')||'').trim()||r.query.get('actor')||r.query.get('skill')||r.query.get('loc');
    if(!hasQuery){searchSignature='';searchResults=[];main.innerHTML=crumb([{label:'主页',route:'home'},{label:'全文搜索'}])+heading('全文搜索','可检索中文、英文，以及角色、技能、物品、思维、任务、报刊、场景交互点与彩蛋文本')+'<div class="notice">输入关键词后按 Enter 开始搜索，也可按说话者、技能、对话组或场景交互点筛选。</div>';status('全文搜索');return;}
    if(searchSignature===searchKey(r)&&!searchLoading)renderSearchResults(r);else performSearch(r);
  }
  function notFound(){main.innerHTML=heading('未找到条目','未找到该条目，链接可能已失效或不存在');status('未找到');}
  function other(){indexPage();}
  function render(){
    favRegistry={};applyPrefs();var r=currentRoute();renderSidebar(r.name);searchInput.value=r.query.get('q')||searchInput.value;
    var title='瑞瓦肖城档案馆 · 极乐迪斯科文案库';document.getElementById('windowTitle').textContent=title;document.title=title;
    if(r.name==='home')home();else if(r.name==='index')indexPage();else if(r.name==='locations')locations();else if(r.name==='location')locationDetail(decodeURIComponent(r.parts[1]||''));else if(r.name==='orbs'||r.name==='code-groups')groupList(r.name);else if(r.name==='eastereggs')easterEggs();else if(r.name==='orb'||r.name==='codegroup')groupDetail(r.name==='orb'?'orbs':'code-groups',decodeURIComponent(r.parts[1]||''));else if(r.name==='tasks')conversations(true);else if(r.name==='conversations')conversations(false);else if(r.name==='conv')conversation(r.parts[1],r);else if(r.name==='actors')actorList();else if(r.name==='interactables')actorList('interactables');else if(r.name==='other-actors'||r.name==='empty-actors')otherActors();else if(r.name==='skills')actorList('skills');else if(r.name==='attributes')actorList('attributes');else if(r.name==='actor')actorDetail(r.parts[1]);else if(r.name==='thoughts')thoughtList();else if(r.name==='thought')thoughtDetail(r.parts[1]);else if(r.name==='items')itemList();else if(r.name==='item')itemDetail(r.parts[1]);else if(['newspapers','areas','archetypes'].indexOf(r.name)>=0&&r.parts[1]!=null)simpleDetail(r.name,r.parts[1]);else if(['newspapers','areas','archetypes'].indexOf(r.name)>=0)simpleList(r.name);else if(r.name==='orphans')orphans();else if(r.name==='options')options();else if(r.name==='support')support();else if(r.name==='favorites')favoritesPage();else if(r.name==='history')historyPage();else if(r.name==='search')searchPage(r);else if(r.name==='other')other();else notFound();
    var pageHeading=main.querySelector('h1');saveHistory(r,pageHeading?pageHeading.textContent:title);document.querySelector('.rightcol').scrollTop=0;
  }
  function submitSearch(){
    var r=currentRoute();var q=(r.name==='search'&&document.getElementById('resultQuery')?document.getElementById('resultQuery').value:searchInput.value).trim();var params=new URLSearchParams(r.name==='search'?r.raw.split('?')[1]||'':'');
    params.set('q',q);params.delete('p');go('search?'+params.toString());
  }
  document.addEventListener('click',function(e){
    var routeEl=e.target.closest('[data-route]');if(routeEl){if(routeEl.tagName==='A'&&(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey))return;e.preventDefault();go(routeEl.getAttribute('data-route'));return;}
    var fav=e.target.closest('[data-fav]');if(fav){e.stopPropagation();var key=fav.getAttribute('data-fav');if(favorites[key])delete favorites[key];else favorites[key]=favRegistry[key];writeStore('disco-favorites',favorites);render();return;}
    if(e.target.closest('#searchGo')||e.target.closest('[data-action="search"]')){submitSearch();return;}
    if(e.target.closest('#backBtn')){history.back();return;}if(e.target.closest('#forwardBtn')){history.forward();return;}
  });
  document.addEventListener('change',function(e){
    if(e.target.id==='themeSelect'){applyTheme(e.target.value);return;}
    if(e.target.hasAttribute('data-size-pref')){prefs[e.target.getAttribute('data-size-pref')]=e.target.value;writeStore('disco-prefs',prefs);applyPrefs();return;}
    if(e.target.hasAttribute('data-pref')){prefs[e.target.getAttribute('data-pref')]=e.target.checked;writeStore('disco-prefs',prefs);applyPrefs();return;}
    if(e.target.hasAttribute('data-route-sort')){var route=currentRoute(),query=new URLSearchParams(route.query);query.set('sort',e.target.value);query.delete('p');go(route.path+'?'+query.toString());return;}
    if(e.target.hasAttribute('data-search-filter')){var r=currentRoute();if(r.name!=='search')r={path:'search',query:new URLSearchParams()};var q=r.query;q.set(e.target.getAttribute('data-search-filter'),e.target.value);q.delete('p');go(r.path+'?'+q.toString());}
  });
  document.addEventListener('keydown',function(e){if(e.key==='Enter'&&(e.target===searchInput||e.target.id==='resultQuery')){e.preventDefault();submitSearch();}});
  window.addEventListener('hashchange',render);
  var savedTheme='default';try{savedTheme=localStorage.getItem('disco-theme')||'default';}catch(e){}
  applyTheme(savedTheme);applyPrefs();render();window.DE_BOOTED=true;
})();
