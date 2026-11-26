/** RRB Station Master speed drills — any combination of subjects, mode-based timing, and progress. */
(function () { 'use strict';
  const $ = id => document.getElementById(id);
  const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const names = {quant:'Mathematics', reasoning:'Reasoning', physics:'Physics'};
  const sectionNames = {...names};
  const banks = {quant:window.RRB_QUANT_BANK||[],reasoning:window.RRB_REASON_BANK||[],physics:window.RRB_PHYSICS_BANK||[]};
  const subjectOrder = ['quant','reasoning','physics'];
  const chosenSubjects = ['quant'];
  const configs = {};
  let activeView = 'all';
  let queued = null;
  const fmtNum = n => Number(n).toLocaleString('en-IN');
  const fmtClock = s => {s=Math.round(s);return Math.floor(s/60)+'m '+String(s%60).padStart(2,'0')+'s';};
  const fmtDate = d => {const v=new Date(d);return Number.isFinite(+v)?v.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'—';};
  const fmtDateTime = d => {const v=new Date(d);return Number.isFinite(+v)?v.toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';};
  const subjectOf = (sectionName, index, meta) => {
    if (Array.isArray(meta?.subjects) && meta.subjects[index] in names) return meta.subjects[index];
    const name=String(sectionName||'').toLowerCase();
    if (/physics|basic science/.test(name)) return 'physics';
    if (/reasoning|intelligence/.test(name)) return 'reasoning';
    if (/math|quant|aptitude/.test(name)) return 'quant';
    return null;
  };
  function config(key) {
    if (!configs[key]) {
      const bank=banks[key];
      configs[key] = {topics:new Set(bank.map(q=>q.topic||'Other')),countType:'25',customCount:'25'};
    }
    return configs[key];
  }
  function visiblePool(key) {
    const c=config(key);
    return banks[key].filter(q=>c.topics.has(q.topic||'Other'));
  }
  function countFor(key) {
    const c=config(key), pool=visiblePool(key).length;
    const raw=c.countType==='custom'?c.customCount:c.countType;
    const n=Number(raw);
    return {n,pool,valid:raw!==''&&Number.isSafeInteger(n)&&n>=1&&n<=pool};
  }
  function selectedSummary() {
    let total=0, allValid=true;
    const parts=[];
    for(const key of chosenSubjects){
      const c=countFor(key);allValid &&= c.valid;
      total+=c.valid?c.n:0;
      parts.push(`<span><strong>${esc(names[key])}</strong>: ${c.valid?fmtNum(c.n):'—'} questions</span>`);
    }
    $('drill-summary').innerHTML=`<div class="summary-label">YOUR SECTIONS</div><div class="summary-subjects">${parts.join('')}</div><div class="summary-footer"><strong>${total} questions</strong><span>Timer set after selecting a mode</span></div>`;
    $('start-drill').disabled=!allValid || !chosenSubjects.length;
  }
  function renderSubjects(){
    $('subject-picker').innerHTML=subjectOrder.map(key=>{
      const on=chosenSubjects.includes(key), size=banks[key].length;
      return `<button type="button" data-subject="${key}" class="subject-pick ${on?'active':''}" aria-pressed="${on}" aria-label="${esc(names[key])}, ${size} questions"><span class="subject-check">${on?'✓':'+'}</span><span class="subject-pick-name">${esc(names[key])}</span><span class="subject-pick-count">${fmtNum(size)} questions</span></button>`;
    }).join('');
    renderConfigs();
  }
  function renderConfigs(){
    $('subject-configs').innerHTML=chosenSubjects.map((key,index)=>{
      const c=config(key);
      const perTopic=banks[key].reduce((o,q)=>(o[q.topic||'Other']=(o[q.topic||'Other']||0)+1,o),{});
      const topics=Object.keys(banks[key].reduce((o,q)=>(o[q.topic||'Other']=1,o),{})).sort((a,b)=>a.localeCompare(b));
      const poolSize=visiblePool(key).length;
      const allowedPresets=[5,10,15,20,25,30,40,50,75,100].filter(n=>n<=poolSize);
      if(c.countType!=='custom' && !allowedPresets.includes(Number(c.countType))){
        if(allowedPresets.length)c.countType=String(allowedPresets.at(-1));
        else {c.countType='custom';c.customCount=String(Math.max(1,poolSize));}
      }
      const counts=countFor(key);
      const presets=allowedPresets;
      const custom=c.countType==='custom';
      const countOptions=presets.map(n=>`<option value="${n}" ${c.countType===String(n)?'selected':''}>${n} questions</option>`).join('')+`<option value="custom" ${custom?'selected':''}>Custom amount…</option>`;
      const topicHtml=topics.map((topic,i)=>{const on=c.topics.has(topic);return `<label class="topic-item ${on?'selected':''}"><input data-topic-idx="${i}" type="checkbox" ${on?'checked':''} aria-label="${esc(topic)}"><span class="check-visual">${on?'✓':''}</span><span class="topic-item-content"><span class="topic-item-name">${esc(topic)}</span><span class="topic-item-count">${fmtNum(perTopic[topic]||0)} available</span></span></label>`;}).join('');
      return `<div class="subject-configuration" data-config="${key}">
        <div class="subject-configuration-heading"><div><span class="section-num">SECTION ${index+1}</span><h3>${esc(names[key])}</h3></div><span class="subject-pool">${fmtNum(counts.pool)} in selected topics</span></div>
        <div class="subject-fields"><div><label for="count-${key}">Number of questions</label><select id="count-${key}" data-count class="form-control">${countOptions}</select><input type="number" data-custom class="form-control custom-count" aria-label="Custom number of ${names[key]} questions" min="1" max="${Math.max(1,counts.pool)}" value="${esc(c.customCount)}" placeholder="Enter questions" ${custom?'':'hidden'}></div></div>
        <div class="selection-row"><span>${c.topics.size} of ${topics.length} topics selected</span><span><button class="text-button" data-all type="button">Select all</button><button class="text-button" data-clear type="button">Clear</button></span></div>
        <div class="topic-grid">${topicHtml}</div>
        ${counts.pool===0?'<p class="field-error">No questions match your selected topics.</p>':''}
      </div>`;
    }).join('');
    // Topic inputs are mapped by the sorted topic list, not arbitrary HTML strings.
    chosenSubjects.forEach(key=>{
      const el=$('subject-configs').querySelector(`[data-config="${key}"]`);
      const topics=[...new Set(banks[key].map(q=>q.topic||'Other'))].sort((a,b)=>a.localeCompare(b));
      el.querySelector('[data-count]').addEventListener('change',e=>{
        config(key).countType=e.target.value;
        el.querySelector('[data-custom]').hidden=e.target.value!=='custom';
        if(e.target.value==='custom')el.querySelector('[data-custom]').focus();
        selectedSummary();
      });
      el.querySelector('[data-custom]').addEventListener('input',e=>{config(key).customCount=e.target.value;selectedSummary();});
      el.querySelector('[data-all]').addEventListener('click',()=>{topics.forEach(t=>config(key).topics.add(t));renderConfigs();});
      el.querySelector('[data-clear]').addEventListener('click',()=>{config(key).topics.clear();renderConfigs();});
      el.querySelectorAll('input[data-topic-idx]').forEach(input=>input.addEventListener('change',e=>{
        const topic=topics[Number(e.target.dataset.topicIdx)];if(e.target.checked)config(key).topics.add(topic);else config(key).topics.delete(topic);
        renderConfigs();
      }));
    });
    selectedSummary();
  }
  $('subject-picker').addEventListener('click',e=>{
    const btn=e.target.closest('[data-subject]');if(!btn)return;
    const key=btn.dataset.subject;const pos=chosenSubjects.indexOf(key);
    $('subject-error').textContent='';
    if(pos>=0){if(chosenSubjects.length===1){$('subject-error').textContent='Select at least one subject.';return;}chosenSubjects.splice(pos,1);}
    else {chosenSubjects.push(key);config(key);}
    renderSubjects();
  });
  function preparedSections(){
    const sections=[];let total=0;
    for(const key of chosenSubjects){
      const c=countFor(key);if(!c.valid)throw Error(`Choose 1 to ${c.pool} ${names[key]} questions.`);
      const pool=visiblePool(key).slice();
      for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
      sections.push({key,count:c.n,questions:pool.slice(0,c.n)});total+=c.n;
    }
    return {sections,total};
  }
  const dialog=$('mode-dialog');
  function hideMode(){dialog.hidden=true;queued=null;document.body.classList.remove('mode-open');$('start-drill').focus();}
  function showMode(){
    $('drill-error').textContent='';
    try{queued=preparedSections();}catch(err){$('drill-error').textContent=err.message;return;}
    $('mode-description').textContent=`${queued.total} questions across ${queued.sections.length} ${queued.sections.length===1?'section':'sections'} (${queued.sections.map(s=>names[s.key]+': '+s.count).join(' · ')}).`;
    $('normal-duration').textContent=fmtClock(queued.total*50)+' total';
    $('challenge-duration').textContent=fmtClock(queued.total*40)+' total';
    dialog.hidden=false;document.body.classList.add('mode-open');dialog.querySelector('[data-mode="normal"]').focus();
  }
  $('start-drill').addEventListener('click',showMode);
  $('mode-close').addEventListener('click',hideMode);
  dialog.addEventListener('click',e=>{if(e.target===dialog)hideMode();const modeBtn=e.target.closest('[data-mode]');if(modeBtn)startDrill(modeBtn.dataset.mode);});
  document.addEventListener('keydown',e=>{
    if(dialog.hidden)return;
    if(e.key==='Escape'){e.preventDefault();hideMode();return;}
    if(e.key==='Tab'){
      const items=[...dialog.querySelectorAll('button:not([disabled])')];const i=items.indexOf(document.activeElement);
      if(e.shiftKey&&i===0){e.preventDefault();items.at(-1).focus();}
      if(!e.shiftKey&&i===items.length-1){e.preventDefault();items[0].focus();}
    }
  });
  function startDrill(mode){
    if(!queued || !['normal','challenge'].includes(mode))return;
    const secs=mode==='challenge'?40:50;
    const existing=Storage.loadActiveAttempt();
    if(existing&&!existing.submitted&&!confirm('You have an unfinished drill. Replace it with this new drill? Completed attempts will remain saved.'))return;
    let nextId=1;
    const sections=queued.sections.map(s=>({name:sectionNames[s.key],durationMinutes:(s.count*secs)/60,
      questions:s.questions.map(q=>({...q,sourceQuestionId:q.id,id:nextId++}))}));
    const testName=(mode==='challenge'?'Challenge':'Normal')+' · '+queued.sections.map(s=>names[s.key]).join(' + ')+' Speed Drill';
    const test={meta:{examName:'RRB Station Master',testName,testId:'rrb_speed_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),
      testType:sections.length===1?'sectional':'full',sectionTimed:false,durationMinutes:(queued.total*secs)/60,
      drillMode:mode,secondsPerQuestion:secs,totalQuestions:queued.total,subjects:queued.sections.map(s=>s.key),
      subjectQuestionCounts:Object.fromEntries(queued.sections.map(s=>[s.key,s.count])),
      marksPerQuestion:1,negativeMarking:1/3,allowReattempt:true},sections};
    const check=Validator.validate(test);
    if(!check.valid){$('drill-error').textContent='Cannot start: '+check.errors.slice(0,2).join('; ');hideMode();return;}
    const normalized=Validator.normalise(test);
    try{
      const person=$('candidate-name').value.trim();if(person)Storage.saveCandidateName(person);
      Storage.clearActiveAttempt();
      if(!Storage.saveTestData(normalized) || !Storage.saveOriginalTestData(normalized)) throw Error('Storage is full');
      window.location.href='exam.html';
    }catch(err){$('drill-error').textContent='Could not save your drill in browser storage.';hideMode();}
  }
  // Historical data compatibility: previous versions used one section and no drillMode.
  function allRRBAttempts(){
    try{return (Storage.loadAttempts()||[]).filter(a=>{
      const meta=a?.testData?.meta||a?.state?.testData?.meta||{};
      return /rrb/i.test(meta.examName||a.examName||'')||/quant speed drill/i.test(meta.testName||a.testName||'');
    }).sort((a,b)=>attemptDate(b)-attemptDate(a));}catch(err){return [];}
  }
  const attemptDate=a=>{const d=a.submittedAt||a.state?.submitTime||a.completedAt||a.createdAt||0;return typeof d==='number'?d:(Number(d)||Date.parse(d)||0);};
  function rawResult(a){return a.totalQ!==undefined?a:(a.results?.totalQ!==undefined?a.results:null);}
  function sectionMetrics(a){
    const td=a.testData||a.state?.testData||{},sections=td.sections||[],meta=td.meta||{};
    const rs=rawResult(a)?.sectionResults;
    if(Array.isArray(rs)&&rs.length){return rs.map((r,i)=>({
      key:subjectOf(sections[i]?.name||r.sectionName,i,meta),total:Number(r.totalQuestions||0),correct:Number(r.correct||0),wrong:Number(r.wrong||0),
      marks:Number(r.totalMarks||r.totalQuestions||0),score:Number(r.score||0),spent:Number(r.timeSpent||0)
    }));}
    const qs=a.state?.questions||[];
    return sections.map((section,i)=>{
      const parts=qs.filter(q=>q.sectionIndex===i);let correct=0,wrong=0,spent=0;
      parts.forEach(q=>{spent+=q.timeSpent||0;
        if(q.status!=='answered'&&q.status!=='answered-marked')return;
        if(q.selectedOption===section.questions?.[q.questionIndex]?.correct)correct++;else wrong++;
      });
      return {key:subjectOf(section.name,i,meta),total:parts.length,correct,wrong,marks:parts.length,score:correct-wrong/3,spent};
    });
  }
  function statsFor(a,view){
    const m=sectionMetrics(a).filter(r=>view==='all'||r.key===view);
    const totals=m.reduce((o,s)=>{o.total+=s.total;o.correct+=s.correct;o.wrong+=s.wrong;o.marks+=s.marks;o.score+=s.score;o.spent+=s.spent;return o;},{total:0,correct:0,wrong:0,marks:0,score:0,spent:0});
    return totals.total?totals:null;
  }
  function renderHistory(){
    const attempts=allRRBAttempts();$('stat-attempts').textContent=attempts.length;$('nav-attempt-count').textContent=attempts.length;$('history-count').textContent=`${attempts.length} completed drills`;
    const scores=attempts.map(a=>statsFor(a,'all')).filter(Boolean);
    $('stat-best').textContent=scores.length?Math.max(...scores.map(x=>x.correct+x.wrong?Math.round(x.correct/(x.correct+x.wrong)*100):0))+'%':'—';
    if(!attempts.length){$('history-content').innerHTML='<div class="empty-state"><div class="empty-icon">◫</div><h3>No completed drills yet</h3><p>Complete a drill to start recording your progress.</p></div>';return;}
    $('history-content').innerHTML=`<div class="history-scroll"><table class="history-table"><thead><tr><th>Date</th><th>Drill</th><th>Mode</th><th>Score</th><th>Accuracy</th><th>Correct / wrong</th><th></th></tr></thead><tbody>${attempts.map(a=>{
      const r=statsFor(a,'all')||{total:0,correct:0,wrong:0,score:0,marks:0};
      const td=a.testData||a.state?.testData||{}, meta=td.meta||{};
      const mode=meta.drillMode;const badge=mode==='challenge'?'<span class="drill-mode-badge challenge">🔥 Challenge</span>':mode==='normal'?'<span class="drill-mode-badge normal">Normal</span>':'<span class="drill-mode-badge legacy">Earlier drill</span>';
      const accuracy=r.correct+r.wrong?Math.round(r.correct/(r.correct+r.wrong)*100):0;
      return `<tr><td>${fmtDateTime(attemptDate(a))}</td><td><strong>${esc(meta.testName||a.testName||'RRB Speed Drill')}</strong></td><td>${badge}</td><td><strong>${Math.round(r.score*100)/100} / ${r.marks}</strong></td><td>${accuracy}%</td><td>${r.correct} / ${r.wrong}</td><td><button type="button" data-attempt="${esc(a.attemptId||'')}">Analyse</button></td></tr>`;
    }).join('')}</tbody></table></div>`;
    $('history-content').querySelectorAll('[data-attempt]').forEach(btn=>btn.addEventListener('click',()=>{location.href='exam.html?mode=analyse&attempt='+encodeURIComponent(btn.dataset.attempt);}));
  }
  function topicStats(attempts,view){
    const out=new Map();
    attempts.forEach(a=>{
      const td=a.testData||a.state?.testData||{},meta=td.meta||{},sections=td.sections||{};
      (a.state?.questions||[]).forEach(q=>{
        const section=sections[q.sectionIndex];if(!section)return;
        const key=subjectOf(section.name,q.sectionIndex,meta);if(!key||(view!=='all'&&view!==key))return;
        const qData=section.questions?.[q.questionIndex];if(!qData)return;
        const topic=qData.topic||'Other';const id=key+'\0'+topic;
        const t=out.get(id)||{key,topic,total:0,correct:0,wrong:0,spent:0};t.total++;
        if(q.status==='answered'||q.status==='answered-marked'){
          if(q.selectedOption===qData.correct)t.correct++;else t.wrong++;
          t.spent+=q.timeSpent||0;
        }
        out.set(id,t);
      });
    });
    return [...out.values()].filter(t=>t.correct+t.wrong>=3).map(t=>({...t,accuracy:Math.round(100*t.correct/(t.correct+t.wrong))})).sort((a,b)=>a.accuracy-b.accuracy||(b.correct+b.wrong)-(a.correct+a.wrong));
  }
  // Each completed drill becomes its own chart point. Grouping by calendar day
  // collapsed multiple same-day drills to one dot (and no visible trend line).
  const chartNiceStep = target => {
    if (!(target > 0) || !Number.isFinite(target)) return 1;
    const magnitude = Math.pow(10, Math.floor(Math.log10(target)));
    const fraction = target / magnitude;
    return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * magnitude;
  };
  const chartNumber = num => {
    const rounded = Math.round(num * 100) / 100;
    return String(Object.is(rounded,-0) ? 0 : rounded);
  };
  function chartBounds(points, series, percent){
    const values = series.flatMap(s=>points.map(p=>Number(p[s.key])).filter(Number.isFinite));
    if(percent){
      const high = Math.max(0,...values);
      const step = chartNiceStep(Math.max(high+5,20)/4);
      const max = Math.min(100,Math.max(20,Math.ceil((high+5)/step)*step));
      return {min:0,max:max<=0?100:max,step};
    }
    const low=Math.min(0,...values), high=Math.max(0,...values);
    const padding=Math.max(0.25,(high-low)*.12);
    const step=chartNiceStep((high-low+2*padding)/4);
    let min=Math.floor((low-padding)/step)*step;
    let max=Math.ceil((high+padding)/step)*step;
    if(min===max){min-=step;max+=step;}
    return {min,max,step};
  }
  function trendSVG(points,series,percent){
    const w=900,h=244,left=52,right=20,top=22,bottom=48,innerW=w-left-right,innerH=h-top-bottom;
    const bounds=chartBounds(points,series,percent);
    const y=value=>top+(bounds.max-value)*innerH/(bounds.max-bounds.min);
    const x=i=>left+(points.length===1?innerW/2:i*innerW/(points.length-1));
    const lines=[];
    for(let tick=0;tick<=Math.ceil((bounds.max-bounds.min)/bounds.step);tick++){
      const val=Number((bounds.min+tick*bounds.step).toFixed(6));
      if(val>bounds.max+1e-7)break;
      const yy=y(val);
      lines.push(`<line x1="${left}" y1="${yy}" x2="${w-right}" y2="${yy}" stroke="${val===0?'#bdced5':'#e7eef2'}" stroke-width="${val===0?1.5:1}"/><text x="${left-10}" y="${yy+4}" text-anchor="end" fill="#728797" font-size="11">${chartNumber(val)}${percent?'%':''}</text>`);
    }
    const ticks=Math.min(points.length,7);
    const indices=[...new Set(Array.from({length:ticks},(_,i)=>Math.round((points.length-1)*i/Math.max(1,ticks-1))))];
    const labels=indices.map(i=>`<text x="${x(i)}" y="${h-25}" text-anchor="middle" font-size="11" fill="#8192a2">${esc('#'+(i+1))}</text>`).join('');
    const axis=`<text x="${w/2}" y="${h-5}" text-anchor="middle" font-size="10" fill="#8192a2">Completed drills (oldest to newest)</text>`;
    // Actual-score series is dashed and drawn first; running average is the solid, prominent line.
    const paths=series.map(s=>{
      const coords=points.map((p,i)=>[x(i),y(p[s.key])]);
      const d=coords.map((c,i)=>(i?'L':'M')+c[0].toFixed(2)+' '+c[1].toFixed(2)).join(' ');
      const stroke=s.color, dash=s.dashed?' stroke-dasharray="7 6"':'';
      const line=d?`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${s.dashed?2:3}"${dash} stroke-linecap="round" stroke-linejoin="round"/>`:'';
      const dots=points.map((p,i)=>{
        const value=Number(p[s.key]);
        const detail=s.tooltip(p,value);
        return `<circle cx="${x(i)}" cy="${y(value)}" r="${s.dashed?3.5:5.5}" fill="${stroke}" stroke="#fff" stroke-width="2"><title>${esc(detail)}</title></circle>`;
      }).join('');
      return line+dots;
    }).join('');
    const desc=series.map(s=>`${s.label}: ${points.map(p=>chartNumber(p[s.key])).join(', ')}`).join('; ');
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(desc)}">${lines.join('')}${paths}${labels}${axis}</svg>`;
  }
  function renderPerformance(){
    const period=Number($('performance-period').value)||30;
    const since=Date.now()-period*86400000;
    const selected=allRRBAttempts().filter(a=>attemptDate(a)>=since).map(a=>({a,stats:statsFor(a,activeView)})).filter(e=>e.stats);
    const content=$('performance-content');
    if(!selected.length){content.innerHTML='<div class="performance-empty"><div class="empty-icon">↗</div><h3>No drills in this period</h3><p>Finish a drill to see accuracy trends, subject statistics and weak topics here. Try a wider date range to see older attempts.</p></div>';return;}
    const total=selected.reduce((r,e)=>{const x=e.stats;r.total+=x.total;r.correct+=x.correct;r.wrong+=x.wrong;r.marks+=x.marks;r.score+=x.score;r.spent+=x.spent;return r;},{total:0,correct:0,wrong:0,marks:0,score:0,spent:0});
    const answered=total.correct+total.wrong;
    const accuracy=answered?Math.round(100*total.correct/answered):0;
    const completion=total.total?Math.round(100*answered/total.total):0;
    const avgScore=selected.length?(total.score/selected.length).toFixed(1):0;
    const pace=answered?Math.round(total.spent/answered):0;
    // Plot per completed drill, not per calendar day: five drills on one day must
    // show five points. Older attempts come first and every filter is respected.
    const chronological=selected.slice().sort((x,y)=>attemptDate(x.a)-attemptDate(y.a)||String(x.a.attemptId||'').localeCompare(String(y.a.attemptId||'')));
    let runningScore=0;
    const points=chronological.map(({a,stats},i)=>{
      runningScore+=stats.score;
      const attempted=stats.correct+stats.wrong;
      return {
        date:fmtDateTime(attemptDate(a)),
        accuracy:attempted?Math.round(100*stats.correct/attempted):0,
        attempted, score:stats.score, average:runningScore/(i+1),
        marks:stats.marks, drill:i+1
      };
    });
    const topics=topicStats(selected.map(x=>x.a),activeView);
    const weak=topics.filter(t=>t.accuracy<70).slice(0,6);
    const weakHTML=weak.length?`<div class="weak-list">${weak.map(t=>{
      const a=t.correct+t.wrong;
      return `<div class="weak-row"><div><span class="weak-subject">${esc(names[t.key])}</span><strong>${esc(t.topic)}</strong><small>${t.correct} correct · ${t.wrong} wrong · ${a} attempted</small></div><div class="weak-score">${t.accuracy}%<div class="weak-meter"><span style="width:${t.accuracy}%"></span></div></div></div>`;
    }).join('')}</div>`:`<div class="weak-none">${topics.length?'No topic below 70% accuracy with at least 3 answers in this period.':'More answers are needed to identify weak topics reliably (at least 3 answered questions per topic).'}</div>`;
    content.innerHTML=`<div class="performance-cards">
       <div><span>Drills</span><strong>${selected.length}</strong><small>In selected period</small></div>
       <div><span>Accuracy</span><strong>${accuracy}%</strong><small>Of attempted questions</small></div>
       <div><span>Average score</span><strong>${avgScore}</strong><small>Marks per drill</small></div>
       <div><span>Completion</span><strong>${completion}%</strong><small>${answered} of ${total.total} questions answered</small></div>
       <div><span>Avg. answer time</span><strong>${pace}s</strong><small>Per answered question</small></div>
     </div>
     <div class="progress-area" id="accuracy-trend"><div class="area-heading"><div><h3>Accuracy trend</h3><p>Accuracy for each completed drill, in chronological order</p></div><span class="chart-legend"><i></i> Accuracy per drill</span></div>${trendSVG(points,[{key:'accuracy',label:'Accuracy (%)',color:'#128a96',tooltip:(p,v)=>`Drill #${p.drill} · ${p.date}: ${chartNumber(v)}% accuracy (${p.attempted} answered)`}],true)}</div>
     <div class="progress-area" id="score-trend"><div class="area-heading"><div><h3>Average score trend</h3><p>Running average score after each completed drill</p></div><div class="chart-legend"><span class="legend-average"></span> Running average <span class="legend-actual"></span> Individual score</div></div>${trendSVG(points,[{key:'score',label:'Individual score (marks)',color:'#91a4b3',dashed:true,tooltip:(p,v)=>`Drill #${p.drill} · ${p.date}: ${chartNumber(v)} / ${chartNumber(p.marks)} marks`},{key:'average',label:'Running average (marks per drill)',color:'#128a96',tooltip:(p,v)=>`After drill #${p.drill} · ${p.date}: ${chartNumber(v)} average marks per drill`}],false)}<p class="trend-note">Solid line = average score across all drills up to that point. Dashed line = each individual drill’s score. Values below zero reflect negative marking; different drill lengths can affect raw-score comparisons.</p></div>
     <div class="weak-area"><div class="area-heading"><div><h3>Topics to improve</h3><p>Topics with accuracy below 70% and at least three attempted questions</p></div><span class="weak-indicator">Priority practice</span></div>${weakHTML}</div>`;
  }
  $('performance-views').addEventListener('click',e=>{
    const btn=e.target.closest('button[data-view]');if(!btn)return;
    activeView=btn.dataset.view;
    $('performance-views').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b===btn);b.setAttribute('aria-pressed',String(b===btn));});
    renderPerformance();
  });
  $('performance-period').addEventListener('change',renderPerformance);
  // Keep legacy backup format and completed attempts from previous ZIP builds.
  $('export-progress').addEventListener('click',()=>{
    const attempts=allRRBAttempts();
    if(!attempts.length){$('backup-message').textContent='No completed RRB drills to export yet.';return;}
    const data=JSON.stringify({format:'RRB_SPEED_DRILL_ATTEMPTS_V1',exportedAt:new Date().toISOString(),attempts});
    const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='RRB_Speed_Drill_Attempts_Backup.json';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    $('backup-message').textContent=`Exported ${attempts.length} completed attempts.`;
  });
  $('import-progress').addEventListener('click',()=>$('backup-input').click());
  $('backup-input').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file)return;
    if(file.size>40*1024*1024){$('backup-message').textContent='Backup is too large (40 MB maximum).';e.target.value='';return;}
    try{
      const data=JSON.parse(await file.text());
      if(data.format!=='RRB_SPEED_DRILL_ATTEMPTS_V1'||!Array.isArray(data.attempts))throw Error('Not an RRB backup');
      let imported=0;const existing=new Set(Storage.loadAttempts().map(a=>a.attemptId));
      for(const a of data.attempts){
        const meta=a?.testData?.meta||a?.state?.testData?.meta||{};
        if(!a||typeof a!=='object'||typeof a.attemptId!=='string'||!/rrb/i.test(meta.examName||''))continue;
        if(existing.has(a.attemptId))continue;
        Storage.saveCompletedAttempt(a);existing.add(a.attemptId);imported++;
      }
      $('backup-message').textContent=`Restored ${imported} new attempts. Duplicates were skipped.`;
      renderHistory();renderPerformance();
    }catch(err){$('backup-message').textContent='Invalid backup. Your existing history was not cleared.';}
    e.target.value='';
  });
  // Dedicated navigation views keep history and analytics off the long drill setup page.
  const pageLabels = {practice:'Build a Drill',history:'Your Practice History',performance:'Performance'};
  function showPage(){
    const key=location.hash.replace(/^#/, '').toLowerCase();
    const page=Object.hasOwn(pageLabels,key)?key:'practice';
    document.querySelectorAll('.site-view').forEach(el=>{el.hidden=el.dataset.page!==page;});
    document.querySelectorAll('.workspace-nav-item').forEach(link=>{
      const active=link.dataset.nav===page;
      link.classList.toggle('active',active);
      if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    $('breadcrumb-current').textContent=pageLabels[page];
    if(document.readyState!=='loading')window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',showPage);
  document.querySelectorAll('.workspace-nav-item').forEach(link=>link.addEventListener('click',()=>{
    if(location.hash==='#'+link.dataset.nav)window.scrollTo(0,0);
  }));
  $('stat-total').textContent=fmtNum(Object.values(banks).reduce((n,b)=>n+b.length,0));
  $('stat-topics').textContent=fmtNum(subjectOrder.reduce((n,key)=>n+(new Set(banks[key].map(q=>q.topic||'Other'))).size,0));
  config('quant');renderSubjects();
  const savedName=Storage.loadCandidateName();if(savedName&&savedName!=='Candidate')$('candidate-name').value=savedName;
  const active=Storage.loadActiveAttempt();if(active&&!active.submitted){$('resume-drill').hidden=false;$('resume-drill').addEventListener('click',()=>{location.href='exam.html';});}
  renderHistory();renderPerformance();showPage();
  // Additive cloud-sync hook: render existing UI when a remote attempt is merged.
  window.addEventListener('rrbsm:history-updated',()=>{renderHistory();renderPerformance();});
})();
