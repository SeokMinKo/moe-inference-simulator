'use strict';
// View and focus management. Prediction and persistence stay in dashboard.js.
const Workspace = (() => {
  const by = id => document.getElementById(id);
  const mobile = matchMedia('(max-width:849px)');
  const side = by('sidebar');
  const result = by('readout');
  const compact = by('compact-kpi');
  const jumpList = side.querySelector('.jump-list');
  const status = by('result-status');
  const error = by('error');
  let announceTimer;
  let opener;

  function drawer(open, origin) {
    if (open) opener = origin || by('settings');
    side.classList.toggle('open',open);
    document.body.classList.toggle('drawer-active',open);
    by('backdrop').hidden = !open;
    by('settings').setAttribute('aria-expanded',String(open));
    by('skip-settings').inert = open;
    document.querySelector('.workspace').inert = open;
    if (open) {
      side.setAttribute('role','dialog');
      side.setAttribute('aria-modal','true');
      side.scrollTop = 0;
      side.querySelector('.setting-fields').scrollTop = 0;
      by('notice').hidden = true;
      by('close').focus();
    } else {
      side.removeAttribute('role');
      side.removeAttribute('aria-modal');
      if (mobile.matches) (opener?.isConnected ? opener : by('settings')).focus({preventScroll:true});
      opener = null;
    }
  }

  function jump(id,origin) {
    const field=by(id);
    if (!field) return;
    if (mobile.matches && by('backdrop').hidden) drawer(true,origin);
    const details=field.closest('details');
    if (details) details.open=true;
    field.focus({preventScroll:true});
    field.scrollIntoView({block:'center'});
  }

  const activeTab = view => document.querySelector('nav [data-view="'+view+'"]');
  const summarySpace=42;
  function showView(view) {
    // On a phone the six metrics otherwise occupy most of every new tab.
    const bar=document.querySelector('.viewbar');
    if(mobile.matches && view!=='overview' && error.hidden) {
      const top=by('results').getBoundingClientRect().top+window.scrollY;
      const toolbar=getComputedStyle(document.querySelector('header')).position==='sticky' ? document.querySelector('header').offsetHeight : 0;
      window.scrollTo(0,top-bar.offsetHeight-toolbar-(compact.textContent ? summarySpace : 10));
    } else window.scrollTo(0,0);
    activeTab(view).focus({preventScroll:true});
  }
  function identify(view,mode) {
    const current=activeTab(view);
    for (const b of document.querySelectorAll('nav [data-view]'))
      b.setAttribute('aria-current',String(b===current));
    document.title=current.title+' · Inference Lab';
    by('current-mode').textContent=mode==='e2e'?'End-to-End':'Benchmark';
  }

  function compactVisibility() {
    if(!compact.textContent) {compact.hidden=true;return}
    const rect=result.getBoundingClientRect();
    const hide=rect.bottom>document.querySelector('.viewbar').getBoundingClientRect().bottom+summarySpace+1;
    if(compact.hidden!==hide) compact.hidden=hide;
  }
  function feedback(text,show) {
    clearTimeout(announceTimer);
    compact.textContent=show ? text : '';
    by('drawer-summary').textContent=text;
    by('drawer-result').disabled=!text;
    if (!text) {
      status.textContent='';
      compact.hidden=true;
      return;
    }
    if (!show) compact.hidden=true;
    if (typeof window.requestAnimationFrame==='function') {
      window.requestAnimationFrame(compactVisibility);
      announceTimer=setTimeout(()=>{
        const msg=show ? text : '보정 화면 · 공개 벤치마크 기준';
        if (status.textContent!==msg) status.textContent=msg;
      },280);
    }
  }

  // Annotate only genuinely scrollable regions. Tables also change after imports
  // and worker completion, independently of a dashboard render.
  function describe(el) {
    const overflow=el.scrollWidth>el.clientWidth+1;
    if (!overflow) {
      if (!el.hasAttribute('data-scroll')) return;
      for (const a of ['role','aria-label','tabindex','data-scroll']) el.removeAttribute(a);
      el.previousElementSibling?.classList.contains('scroll-cue') && el.previousElementSibling.remove();
      return;
    }
    const title=el.matches('.sw-sequence')?'처리 순서':el.matches('.die-window')?'블록도':
      el.closest('.panel')?.querySelector('h2')?.textContent || '결과 표';
    el.setAttribute('role','region');
    el.setAttribute('aria-label',title.trim()+' · 좌우로 스크롤');
    el.tabIndex=0;
    if (!el.hasAttribute('data-scroll')) {
      el.dataset.scroll='';
      el.insertAdjacentHTML('beforebegin','<small class="scroll-cue" aria-hidden="true">좌우로 보기 ↔</small>');
    }
  }
  if (typeof ResizeObserver!=='undefined') {
    const widths=new ResizeObserver(entries=>entries.forEach(e=>describe(e.target)));
    const selector='.tablebox, .sw-sequence, .die-window';
    const watch=(node,add)=>{
      if (node.nodeType!==1) return;
      const targets=[...node.querySelectorAll(selector)];
      if (node.matches(selector))targets.push(node);
      for (const target of targets) add ? widths.observe(target) : widths.unobserve(target);
    };
    new MutationObserver(changes=>{
      for (const change of changes) {
        for (const child of change.removedNodes) watch(child,false);
        for (const child of change.addedNodes) watch(child,true);
      }
    }).observe(by('results'),{childList:true,subtree:true});
    new IntersectionObserver(compactVisibility,{rootMargin:'-108px 0px 0px'}).observe(result);
    window.addEventListener('scroll',compactVisibility,{passive:true});
    window.addEventListener('resize',compactVisibility);
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if (b?.dataset.jump)jump(b.dataset.jump,b);
    if (b?.id==='show-guide')by('guide').showModal();
  });
  side.addEventListener('focusin',e=>{
    const section=e.target.closest('#controls section');
    if (!section)return;
    for (const b of jumpList.querySelectorAll('button'))
      b.classList.toggle('active',section.contains(by(b.dataset.jump)));
  });
  document.addEventListener('keydown',e=>{
    if (by('backdrop').hidden) return;
    if (e.key==='Escape') { e.preventDefault(); drawer(false); }
    if (e.key!=='Tab')return;
    const controls=[...side.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,a[href]')]
      .filter(el=>el.getClientRects().length);
    const first=controls[0], last=controls.at(-1);
    if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus()}
    else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus()}
  });
  by('settings').onclick=()=>drawer(true);
  by('close').onclick=by('backdrop').onclick=()=>drawer(false);
  by('drawer-result').onclick=()=>{
    if (!error.hidden)return;
    drawer(false);window.scrollTo(0,0);
    (result.textContent ? result : by('results')).focus({preventScroll:true});
  };
  result.tabIndex=-1;
  mobile.onchange=()=>{if(!by('backdrop').hidden)drawer(false)};
  return {identify,feedback,jump,showView};
})();
