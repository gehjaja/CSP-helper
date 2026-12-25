const archiveRefs={
2:"https://blog.siriyang.cn/posts/20191231194316id.html",3:"https://www.cnblogs.com/SiriYang/p/12121169.html",5:"https://www.cnblogs.com/yuhan-blog/p/12308991.html",
7:"https://www.cnblogs.com/whysopt/p/16125491.html",9:"https://www.cnblogs.com/rabbit1103/p/17248366.html",10:"https://developer.aliyun.com/article/1201384",11:"https://blog.51cto.com/u_15786578/5665638",
15:"https://blog.51cto.com/wydxry/3085275",17:"https://blog.51cto.com/u_16173351/6573265",19:"https://www.cnblogs.com/wydxry/p/10732321.html",20:"https://www.cnblogs.com/wydxry/p/10730131.html",21:"https://kaitolab.net/blog/csp-202009-1/"};
function problemRef(q){
  if(q.sourceUrl)return q.sourceUrl;
  if(!q.custom && archiveRefs[q.id])return archiveRefs[q.id];
  const m=(q.source||"").match(/(\d{6})-(\d)/);
  return m ? "https://oj.shumeng.tech/p/CSP"+m[1]+"ABCDE"[Number(m[2])-1] : "";
}
const MOCK_PAPERS={
  "202403":{label:"2024 年 3 月 CSP",names:["词频统计","相似度计算","化学方程式配平","十滴水","文件夹合并"]},
  "202406":{label:"2024 年 6 月 CSP",names:["矩阵重塑（其一）","矩阵重塑（其二）","文本分词","货物调度","哥德尔机"]}
};
let selectedPaperId="202403";
const duration=4*60*60*1000;
function readPaper(raw){
  if(!raw || !Number.isSafeInteger(raw.start)||raw.start<0 || !Array.isArray(raw.scores)||raw.scores.length!==5 ||
    !raw.scores.every(x=>x===null||Number.isInteger(x)&&x>=0&&x<=100))return null;
  const paperId=Object.prototype.hasOwnProperty.call(MOCK_PAPERS,raw.paperId)?raw.paperId:"202403";
  return {paperId,start:raw.start,end:Number.isSafeInteger(raw.end)?raw.end:null,scores:raw.scores.slice()};
}
function renderPaper(){
  const state=DB.paper,root=document.getElementById("paperPanel");
  const running=!!state && state.end===null && Date.now()<state.start+duration;
  const ended=state && !running;
  if(running) selectedPaperId=state.paperId||"202403";
  else if(!Object.prototype.hasOwnProperty.call(MOCK_PAPERS,selectedPaperId)) selectedPaperId="202403";
  const paperId=running ? (state.paperId||"202403") : selectedPaperId;
  const paper=MOCK_PAPERS[paperId];
  const viewingActive=!!state && (state.paperId||"202403")===paperId;
  const counts=[0,0,0,0,0];BANK.forEach(q=>counts[Number(q.source.slice(-1))-1]++);
  const selector='<label class="paper-switch" for="paperSelect"><span class="visually-hidden">选择模拟场次</span><select id="paperSelect"'+(running?' disabled':'')+'>'+
    Object.entries(MOCK_PAPERS).map(([id,meta])=>'<option value="'+id+'"'+(id===paperId?' selected':'')+'>'+meta.label+'</option>').join('')+
    '</select></label>';
  root.innerHTML='<div class="card-title"><span>整套模拟 · '+paper.label+'</span>'+selector+'</div>'+
    '<p class="about">本站收录 '+counts.map((n,i)=>'T'+(i+1)+' '+n+' 题').join(' / ')+'。已完整收录 202403 与 202406 两套五题真题；提交代码需登录曙梦 OJ。</p>'+
    '<div class="paper-list">'+
    paper.names.map((name,i)=>{
      const local=BANK.find(q=>q.source==="CCF CSP "+paperId+"-"+(i+1));
      const title="T"+(i+1)+" "+name;
      const oj="https://oj.shumeng.tech/p/CSP"+paperId+"ABCDE"[i];
      const ac=local && DB.work[local.id]?.verdict==="accepted" ? '<span class="status-pill ok">AC</span>' : '';
      const entry=local ? '<button type="button" class="paper-q-btn" data-paper-question="'+local.id+'">'+esc(title)+' <small>站内练习</small></button>'+ac : '<span>'+esc(title)+' · 仅在 OJ 作答</span>';
      return '<div class="goal-line paper-row"><div class="paper-row-main">'+entry+'</div><div class="paper-row-side"><a target="_blank" rel="noopener noreferrer" href="'+oj+'">去曙梦 OJ 作答 ↗</a>'+(viewingActive?'<label class="score-input"><span>OJ 得分</span><input aria-label="第 '+(i+1)+' 题实得分" type="number" min="0" max="100" data-score="'+i+'" value="'+(state.scores[i]??'')+'"></label>':'')+'</div></div>';
    }).join('')+
    '</div>'+
    '<p class="about paper-clock" id="paperClock"></p><p class="paper-total" id="paperTotal"></p>'+
    '<button type="button" class="btn'+(running?' ghost':'')+'" id="paperAction">'+(!viewingActive?'开始 4 小时模拟':ended?'重新模拟':'提前交卷')+'</button>';
  const select=document.getElementById("paperSelect");
  if(select) select.onchange=()=>{selectedPaperId=select.value;renderPaper();};
  root.querySelectorAll("[data-paper-question]").forEach(button=>{
    button.onclick=()=>openQuestion(button.dataset.paperQuestion);
  });
  function total(){
    const activeScores=state ? state.scores.filter(x=>x!==null) : [];
    const sum=activeScores.reduce((a,b)=>a+b,0);
    const goal=Number(DB.settings.targetScore);
    const target=document.getElementById("scoreProgress");
    target.replaceChildren();
    if(goal){
      const label=document.createElement("div");
      label.className="score-goal-text";
      const paperLabel=state ? MOCK_PAPERS[state.paperId||"202403"].label : "";
      label.textContent=activeScores.length ? paperLabel+" 模拟已登记 "+activeScores.length+"/5 题，共 "+sum+" 分，目标 "+goal+" 分。" : "目标 "+goal+" 分。开始整套模拟并登记 OJ 得分后，可查看目标进度。";
      target.appendChild(label);
      if(activeScores.length){
        const bar=document.createElement("progress");
        bar.max=goal;bar.value=Math.min(goal,sum);bar.setAttribute("aria-label","本套模拟所得分数与目标分的进度");
        target.appendChild(bar);
      }
    }
    const totalEl=document.getElementById("paperTotal");
    if(viewingActive) totalEl.textContent="本人登记 "+state.scores.filter(x=>x!==null).length+" / 5 题，共 "+state.scores.reduce((a,b)=>a+(b||0),0)+" 分";
    else if(state) totalEl.textContent="已有 "+MOCK_PAPERS[state.paperId||"202403"].label+" 模拟记录（"+state.scores.reduce((a,b)=>a+(b||0),0)+" 分），开始本场模拟将替换原记录。";
    else totalEl.textContent="";
  }
  total();tickPaper();
  root.querySelectorAll("[data-score]").forEach(el=>{el.onchange=()=>{
    if(!canEdit()||!el.checkValidity()){renderPaper();return;}
    state.scores[Number(el.dataset.score)]=el.value===""?null:Number(el.value);saveDB();total();
  };});
  document.getElementById("paperAction").onclick=()=>{
    if(!canEdit())return;
    if(viewingActive && state && state.end===null && Date.now()<state.start+duration){if(!confirm("结束本次模拟并交卷？"))return;state.end=Date.now();}
    else {if(state&&!confirm("重新模拟将替换上次模拟的登记分数。继续吗？"))return;
      DB.paper={paperId,start:Date.now(),end:null,scores:Array(5).fill(null)};}
    saveDB();renderPaper();
  };
}
function tickPaper(){
  const el=document.getElementById("paperClock"),s=DB.paper;if(!el)return;
  const running=!!s && s.end===null && Date.now()<s.start+duration;
  const viewingActive=!!s && (s.paperId||"202403")===selectedPaperId;
  for(const button of document.querySelectorAll("[data-paper-question]")) button.disabled=running;
  if(!viewingActive){el.textContent="开始后持续计时 4 小时，切后台、刷新或关闭页面仍计入考试时间。";return;}
  const left=Math.max(0,Math.ceil((s.start+duration-Date.now())/1000));
  if(!left||s.end!==null){
    el.textContent=s.end!==null?"已交卷":"4 小时已到，模拟结束";
    const action=document.getElementById("paperAction");
    if(action) action.textContent="重新模拟";
    const sel=document.getElementById("paperSelect");
    if(sel) sel.disabled=false;
    return;
  }
  el.textContent="剩余 "+[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(x=>String(x).padStart(2,"0")).join(":")+" · 模拟中请在 OJ 作答，交卷或到时后开放站内练习。";
}
