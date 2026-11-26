(function(){
  'use strict';
  const api=window.RRBPocketBaseSync;
  const candidateNext=new URLSearchParams(location.search).get('next') || '';
  const safeNext=/^(?:index|exam|result|analyse|compare|exam-clone|exam-clone-original|declaration-original|instructions-original)\.html(?:[?#][^\r\n]*)?$/.test(candidateNext) ? candidateNext : '';
  function goToRequestedPage(){if(safeNext) location.replace(safeNext);}
  const $=id=>document.getElementById(id);
  const message=(text,error)=>{const n=$('notice');n.hidden=false;n.classList.toggle('error',!!error);n.textContent=text;};
  function show(){
    const signed=!!api.currentUser();
    $('login-card').hidden=signed;
    $('account-card').hidden=!signed;
    if(signed){
      $('signed-as').textContent=api.currentUser().email;
      $('local-count').textContent=Storage.loadAttempts().length;
      $('queue-count').textContent=api.pendingCount();
    }
  }
  let operation=false;
  async function run(label,action){
    if(operation)return;
    operation=true;
    document.querySelectorAll('button').forEach(b=>b.disabled=true);
    message(label+'…');
    try{const result=await action();show();message(typeof result==='string'?result:label+' completed.');}
    catch(err){message(err.message||String(err),true);}
    finally{operation=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}
  }
  async function refreshCounts(){
    show();
    if(!api.currentUser())return;
    const c=await api.getCloudCounts();
    $('cloud-count').textContent=c.completed;
    $('active-count').textContent=c.active;
    $('queue-count').textContent=api.pendingCount();
  }
  $('login-form').addEventListener('submit',e=>{
    e.preventDefault();
    run('Signing in',async()=>{
      await api.login($('email').value.trim(),$('password').value,$('remember').checked);
      $('password').value='';show();
      try{const r=await api.reconcileCompleted();await refreshCounts();goToRequestedPage();if(r.conflict)return 'Completed history synced. Two browsers have edited an unfinished drill; local answers were kept. Use Resume unfinished cloud drill only if you want to replace the local version.';return `Connected. Synced ${r.imported} cloud attempt(s), uploaded ${r.uploaded} local attempt(s). History and Performance update automatically.`;}
      catch(err){goToRequestedPage();return 'Signed in, but background synchronization encountered an issue: '+err.message;}
    });
  });
  $('sign-out').addEventListener('click',()=>{api.logout();show();message('Signed out of PocketBase. Original browser-local attempts were not deleted.');});
  $('sync-pending').addEventListener('click',()=>run('Syncing pending attempts',async()=>{
    const r=await api.flush();await refreshCounts();return `Uploaded ${r.uploaded} attempt(s); ${r.pending} remain queued.`;
  }));
  $('restore-active').addEventListener('click',()=>run('Restoring unfinished drill',async()=>{
    const restored=await api.restoreLatestActive();
    if(!restored)return 'Restore cancelled; local exam data remains unchanged.';
    location.href='exam.html';return 'Opening original exam screen…';
  }));
  window.addEventListener('rrbsm:cloud-sync',show);
  window.addEventListener('rrbsm:history-updated',show);
  show();
  if(api.currentUser()){
    run('Synchronizing progress',async()=>{
      await api.refreshAuth();const r=await api.reconcileCompleted();await refreshCounts();goToRequestedPage();
      if(r.conflict)return 'Completed history synced, but the unfinished drill differs across browsers. Local answers were preserved; use Resume unfinished cloud drill to choose the cloud version.';
      return `Progress is up to date. ${r.imported} cloud attempt(s) added to this browser; ${r.uploaded} local attempt(s) backed up.`;
    });
  }
})();
