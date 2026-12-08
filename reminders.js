/* reminders.js — class-due + custom reminders for Health Sentinel.
   Self-contained, offline. Reads teaching sessions from hs_teachsched_v1 and
   batch names from hs_batches_v1; stores custom reminders in hs_reminders_v1.
   Provides a home-page due panel (renderPanel) and desktop notifications
   (initNotify) that fire while the app is open. No network, no server. */
(function(){
  if(window.HSReminders)return;
  var RKEY='hs_reminders_v1', NKEY='hs_rem_notified_v1', TS='hs_teachsched_v1', BK='hs_batches_v1';
  var WEEK_DAYS=7, SOON_MIN=30;   // "this week" horizon; "starting soon" lead

  function readJSON(k,f){try{var v=JSON.parse(localStorage.getItem(k));return v==null?f:v;}catch(e){return f;}}
  function writeJSON(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}
  function esc(s){return (''+(s==null?'':s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  function pad(n){return (n<10?'0':'')+n;}
  function todayStr(){var d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
  function fmtDate(iso){if(!iso)return '';var p=iso.split('-');if(p.length!==3)return iso;var M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];return (+p[2])+' '+M[+p[1]-1];}
  function batchName(id){var a=readJSON(BK,[]);for(var i=0;i<a.length;i++)if(a[i].id===id)return a[i].name;return '';}
  function whenOf(date,time){if(!date)return null;var t=(time&&/^\d{1,2}:\d{2}$/.test(time))?time:'23:59';if(t.length===4)t='0'+t;var d=new Date(date+'T'+t+':00');return isNaN(d)?null:d;}

  function classItems(){
    var st=readJSON(TS,null);if(!st||!st.sessions)return [];
    return st.sessions.filter(function(s){return s.date;}).map(function(s){
      var sub=[batchName(s.batchId),s.type,(s.faculty||''),(s.venue?'@ '+s.venue:'')].filter(Boolean).join(' · ');
      return {kind:'class',id:'cls-'+s.id,date:s.date,time:s.start||'',end:s.end||'',
        title:((s.dept?s.dept+': ':'')+(s.topic||'Session')),sub:sub,done:false};
    });
  }
  function customRaw(){return readJSON(RKEY,[]);}
  function customItems(){return customRaw().map(function(r){return {kind:'custom',id:'rem-'+r.id,rid:r.id,date:r.date,time:r.time||'',title:r.title,sub:r.note||'',done:!!r.done};});}

  function classify(item,now){
    var w=whenOf(item.date,item.time);var td=todayStr();
    if(item.date===td){ // today
      if(w&&w<now&&item.kind==='custom')return 'overdue';
      return 'today';
    }
    if(item.date<td)return item.kind==='custom'?'overdue':'past';
    // future
    var diff=(new Date(item.date+'T00:00:00')-new Date(td+'T00:00:00'))/86400000;
    if(diff<=WEEK_DAYS)return 'week';
    return 'later';
  }

  function collect(){
    var now=new Date();
    var items=classItems().concat(customItems());
    items.forEach(function(it){it._when=whenOf(it.date,it.time);it._bucket=classify(it,now);});
    items=items.filter(function(it){return !it.done;});
    items.sort(function(a,b){var wa=a._when?a._when.getTime():Infinity,wb=b._when?b._when.getTime():Infinity;return wa-wb;});
    return items;
  }

  var API={
    addCustom:function(o){if(!o||!o.title||!o.date)return false;var a=customRaw();a.push({id:Date.now().toString(36)+Math.floor(Math.random()*1e3).toString(36),title:o.title,note:o.note||'',date:o.date,time:o.time||'',done:false});writeJSON(RKEY,a);return true;},
    setDone:function(rid,v){var a=customRaw();a.forEach(function(r){if(r.id===rid)r.done=!!v;});writeJSON(RKEY,a);},
    remove:function(rid){writeJSON(RKEY,customRaw().filter(function(r){return r.id!==rid;}));},
    counts:function(){var b={overdue:0,today:0,week:0};collect().forEach(function(it){if(b[it._bucket]!=null)b[it._bucket]++;});b.badge=b.overdue+b.today;return b;},
    items:collect,

    requestPermission:function(cb){
      if(!('Notification' in window)){cb&&cb('unsupported');return;}
      Notification.requestPermission().then(function(p){cb&&cb(p);}).catch(function(){cb&&cb('denied');});
    },
    checkNotify:function(){
      if(!('Notification' in window)||Notification.permission!=='granted')return;
      var now=new Date(),notified=readJSON(NKEY,{}),changed=false;
      collect().forEach(function(it){
        if(!it._when)return;
        var diffMin=(it._when-now)/60000;
        var fire=false,head='';
        if(diffMin<=SOON_MIN&&diffMin>=0){fire=true;head=it.kind==='class'?'Class starting soon':'Reminder soon';}
        else if(it.kind==='custom'&&diffMin<0&&diffMin>=-720){fire=true;head='Reminder due';}
        if(!fire)return;
        var key=it.id+'|'+it.date+'|'+it.time;
        if(notified[key])return;
        var body=it.title+(it.time?' · '+it.time:'')+(it.sub?'\n'+it.sub:'');
        try{var n=new Notification(head,{body:body,tag:key});n.onclick=function(){window.focus();n.close();};}catch(e){}
        notified[key]=Date.now();changed=true;
      });
      // prune old notified keys (>3 days)
      Object.keys(notified).forEach(function(k){if(Date.now()-notified[k]>3*86400000){delete notified[k];changed=true;}});
      if(changed)writeJSON(NKEY,notified);
    },
    initNotify:function(){
      if(window.__hsRemNotify)return;window.__hsRemNotify=true;
      try{API.checkNotify();}catch(e){}
      setInterval(function(){try{API.checkNotify();}catch(e){}},60000);
    },

    renderPanel:function(host){
      if(!host)return;
      var supported=('Notification' in window);
      var perm=supported?Notification.permission:'unsupported';
      var items=collect();
      var groups={overdue:[],today:[],week:[]};
      items.forEach(function(it){if(groups[it._bucket])groups[it._bucket].push(it);});
      var badge=groups.overdue.length+groups.today.length;
      var C={card:'background:#fff;border:1px solid #d7e8e3;border-radius:14px;padding:14px;margin:14px 0',
        btn:'border:none;border-radius:9px;padding:8px 12px;font-size:13px;font-weight:800;cursor:pointer',
        row:'display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-radius:9px;margin-top:6px'};
      var h='<div style="'+C.card+'">';
      h+='<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'
        +'<span style="font-size:16px;font-weight:800;color:#00695C">🔔 Reminders</span>'
        +(badge?'<span id="remBadge" style="background:#c0392b;color:#fff;font-size:12px;font-weight:800;border-radius:11px;padding:2px 9px">'+badge+' due</span>':'<span id="remBadge" style="background:#e0f2f1;color:#00695C;font-size:12px;font-weight:800;border-radius:11px;padding:2px 9px">All clear</span>')
        +'<span style="flex:1"></span>';
      if(supported&&perm!=='granted')h+='<button id="remNotify" style="'+C.btn+';background:#e0f2f1;color:#00695C">'+(perm==='denied'?'Notifications blocked':'🔔 Enable desktop alerts')+'</button>';
      if(supported&&perm==='granted')h+='<span style="font-size:12px;color:#1e7d52;font-weight:700">Desktop alerts on</span>';
      h+='<button id="remAddToggle" style="'+C.btn+';background:linear-gradient(135deg,#00695C,#004D40);color:#fff">+ Reminder</button></div>';

      // add form (hidden)
      h+='<div id="remForm" style="display:none;margin-top:10px;border-top:1px solid #eef4f2;padding-top:10px">'
        +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
        +'<input id="remT" placeholder="Reminder (e.g. Submit internal marks)" style="flex:2;min-width:160px;padding:8px;border:1.5px solid #d7e8e3;border-radius:8px;font-size:13.5px">'
        +'<input id="remD" type="date" style="flex:1;min-width:120px;padding:8px;border:1.5px solid #d7e8e3;border-radius:8px;font-size:13.5px">'
        +'<input id="remTime" type="time" style="flex:0 0 auto;padding:8px;border:1.5px solid #d7e8e3;border-radius:8px;font-size:13.5px">'
        +'</div>'
        +'<input id="remN" placeholder="Note (optional)" style="width:100%;margin-top:8px;padding:8px;border:1.5px solid #d7e8e3;border-radius:8px;font-size:13.5px">'
        +'<button id="remSave" style="'+C.btn+';background:linear-gradient(135deg,#00695C,#004D40);color:#fff;margin-top:8px">Add reminder</button>'
        +'<span id="remMsg" style="font-size:12.5px;margin-left:8px"></span></div>';

      function rowHTML(it,tone){
        var col=tone==='overdue'?'#c0392b':(tone==='today'?'#b9770e':'#00695C');
        var bg=tone==='overdue'?'#fdecea':(tone==='today'?'#fff8ec':'#f2faf8');
        var tag=it.kind==='class'?'Class':'Reminder';
        var timechip=(it.time?it.time:'—')+(it.end?'–'+it.end:'');
        var right=it.kind==='custom'?'<button class="remDone" data-id="'+it.rid+'" title="Mark done" style="background:none;border:none;color:#1e7d52;font-weight:800;cursor:pointer;font-size:14px">✓</button><button class="remDel" data-id="'+it.rid+'" title="Delete" style="background:none;border:none;color:#c0392b;font-weight:800;cursor:pointer;font-size:14px">✕</button>':'';
        return '<div style="'+C.row+';background:'+bg+'">'
          +'<div style="flex:0 0 auto;text-align:center;min-width:56px"><div style="font-size:12px;font-weight:800;color:'+col+'">'+esc(fmtDate(it.date))+'</div><div style="font-size:11px;color:#5f7b74">'+esc(timechip)+'</div></div>'
          +'<div style="flex:1"><div style="font-weight:700;font-size:13.5px">'+esc(it.title)+' <span style="font-size:10.5px;font-weight:800;color:'+col+';background:#fff;border:1px solid '+col+';border-radius:9px;padding:1px 6px;vertical-align:middle">'+tag+'</span></div>'+(it.sub?'<div style="font-size:12px;color:#5f7b74">'+esc(it.sub)+'</div>':'')+'</div>'
          +'<div style="flex:0 0 auto;display:flex;gap:6px">'+right+'</div></div>';
      }
      function section(title,arr,tone){if(!arr.length)return '';return '<div style="margin-top:12px"><div style="font-size:12px;font-weight:800;color:#5f7b74;text-transform:uppercase;letter-spacing:.03em">'+title+' ('+arr.length+')</div>'+arr.map(function(it){return rowHTML(it,tone);}).join('')+'</div>';}
      var body=section('Overdue',groups.overdue,'overdue')+section('Today',groups.today,'today')+section('This week',groups.week,'week');
      if(!body)body='<div style="font-size:13.5px;color:#5f7b74;margin-top:10px">Nothing due in the next '+WEEK_DAYS+' days. Add a reminder, or schedule classes in the Teaching Schedule Planner.</div>';
      h+=body+'</div>';
      host.innerHTML=h;

      var $=function(id){return host.querySelector('#'+id);};
      var at=$('remAddToggle'),form=$('remForm');
      if(at)at.addEventListener('click',function(){form.style.display=form.style.display==='none'?'block':'none';if(form.style.display==='block'){var d=$('remD');if(d&&!d.value)d.value=todayStr();$('remT').focus();}});
      var save=$('remSave');
      if(save)save.addEventListener('click',function(){
        var t=$('remT').value.trim(),d=$('remD').value,tm=$('remTime').value,n=$('remN').value.trim();
        if(!t||!d){$('remMsg').style.color='#c0392b';$('remMsg').textContent='Enter a title and date.';return;}
        API.addCustom({title:t,date:d,time:tm,note:n});API.renderPanel(host);
      });
      var nb=$('remNotify');
      if(nb&&perm!=='denied')nb.addEventListener('click',function(){API.requestPermission(function(){API.initNotify();API.renderPanel(host);});});
      Array.prototype.forEach.call(host.querySelectorAll('.remDone'),function(b){b.addEventListener('click',function(){API.setDone(b.getAttribute('data-id'),true);API.renderPanel(host);});});
      Array.prototype.forEach.call(host.querySelectorAll('.remDel'),function(b){b.addEventListener('click',function(){if(confirm('Delete this reminder?')){API.remove(b.getAttribute('data-id'));API.renderPanel(host);}});});

      // keep it live: refresh buckets every 60s, and update the browser tab badge
      if(!host.__remTick){host.__remTick=setInterval(function(){if(document.body.contains(host))API.renderPanel(host);},60000);}
      try{var base=document.title.replace(/^\(\d+\)\s*/,'');document.title=(badge?'('+badge+') ':'')+base;}catch(e){}
    }
  };
  window.HSReminders=API;
})();
