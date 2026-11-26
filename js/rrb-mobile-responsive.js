/* Keep the existing live palette; on phones show it as a drawer, never a copy. */
(function(){
  'use strict';
  if(!document.body.classList.contains('exam-page'))return;
  var button=document.createElement('button');
  button.type='button';button.id='bmt-mobile-palette-toggle';button.className='bmt-mobile-palette-toggle';
  button.setAttribute('aria-controls','rightDivision');button.setAttribute('aria-expanded','false');button.setAttribute('aria-label','Open question palette');
  button.innerHTML='<span aria-hidden="true">☷</span> <span class="bmt-open-label">Questions</span><span class="bmt-close-label">Close</span>';
  var backdrop=document.createElement('button');backdrop.type='button';backdrop.className='bmt-mobile-palette-backdrop';backdrop.setAttribute('aria-label','Close question palette');
  document.body.appendChild(backdrop);document.body.appendChild(button);
  var palette=document.getElementById('rightDivision');
  if(palette)palette.setAttribute('aria-label','Question palette');
  function mobile(){return window.matchMedia('(max-width:879px)').matches;}
  function opened(){return document.body.classList.contains('bmt-mobile-palette-open');}
  function setOpen(value){
    if(!mobile())value=false;
    document.body.classList.toggle('bmt-mobile-palette-open',value);
    button.setAttribute('aria-expanded',String(value));
    button.setAttribute('aria-label',value?'Close question palette':'Open question palette');
    if(palette)palette.setAttribute('aria-hidden',String(!value&&mobile()));
  }
  button.addEventListener('click',function(){setOpen(!opened());});
  backdrop.addEventListener('click',function(){setOpen(false);});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&opened()){setOpen(false);button.focus();}});
  if(palette){palette.addEventListener('click',function(e){if(e.target.closest('.numpan,[id^="qtd"] .tipIcon'))setOpen(false);});}
  window.addEventListener('resize',function(){if(!mobile())setOpen(false);});
  // Visibility sync for instruction and active exam screens.
  function sync(){
    var screen=document.getElementById('screen-exam');
    var isShown=screen && screen.style.display!=='none';
    button.hidden=!mobile()||!isShown;
    if(!isShown&&opened())setOpen(false);
  }
  if(window.MutationObserver){var screen=document.getElementById('screen-exam');if(screen){new MutationObserver(sync).observe(screen,{attributes:true,attributeFilter:['style']});}}
  // Image-only PDF questions remain untouched; tap to magnify the existing asset.
  document.addEventListener('click',function(e){
    if(!mobile())return;
    var img=e.target && e.target.closest && e.target.closest('#quesAnsContent img');
    if(!img || !img.src || img.classList.contains('bmt-zoomable-image'))return;
    var overlay=document.getElementById('modal-image-lightbox');
    var target=overlay && overlay.querySelector('#lightbox-img');
    if(!overlay || !target)return;
    // Zooming an option image should not inadvertently select its radio choice.
    if(img.closest('.optionLabel'))e.preventDefault();
    target.src=img.src;target.alt=img.alt||'Enlarged source question image';
    overlay.style.display='flex';
  });
  window.addEventListener('resize',sync);
  sync();
})();
