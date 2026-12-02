(() => {
  'use strict';
  const root = document.documentElement;
  const main = document.querySelector('main');
  const pages = [...main.querySelectorAll('[data-page]')];
  const film = document.getElementById('ambient-film');
  const filmButton = document.getElementById('film-toggle');
  const themeButton = document.getElementById('theme-toggle');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function saved(storage, key) {
    try { return window[storage].getItem(key); } catch { return null; }
  }
  function save(storage, key, value) {
    try { window[storage].setItem(key,value); } catch {}
  }

  let activePage = '';
  let motion = saved('localStorage','ar-film-motion') || (reduced.matches ? 'paused' : 'playing');
  let playRequest = 0;

  function updateTheme() {
    const dark = root.dataset.theme === 'dark';
    const label = 'Switch to ' + (dark ? 'light' : 'dark') + ' mode';
    themeButton.setAttribute('aria-label',label);
    themeButton.title = label;
    document.querySelector('meta[name="theme-color"]').content = dark ? '#101310' : '#e3e3dc';
  }
  themeButton.addEventListener('click',() => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    save('localStorage', 'ar-theme', root.dataset.theme);
    updateTheme();
  });
  updateTheme();

  function reflectMotion(playing) {
    filmButton.classList.toggle('paused', !playing);
    const label = playing ? 'Pause background film' : 'Play background film';
    filmButton.setAttribute('aria-label', label);
    filmButton.title = label;
  }
  function syncFilm() {
    const request = ++playRequest;
    if (activePage !== 'home' || document.hidden || motion === 'paused') {
      film.pause();
      reflectMotion(false);
      return;
    }
    reflectMotion(true);
    const playing = film.play();
    if (playing) playing.catch(() => {
      if (playRequest === request) reflectMotion(false);
    });
  }
  filmButton.addEventListener('click',() => {
    motion = filmButton.classList.contains('paused') ? 'playing' : 'paused';
    save('localStorage','ar-film-motion',motion);
    syncFilm();
  });
  reduced.addEventListener('change',() => {
    motion = saved('localStorage','ar-film-motion') || (reduced.matches ? 'paused' : 'playing');
    syncFilm();
  });
  document.addEventListener('visibilitychange',syncFilm);
  const reflection = document.querySelector('.studio-reflection');
  const finePointer = matchMedia('(pointer:fine)');
  let pointerX = 0, pointerY = 0, currentX = 0, currentY = 0;
  let reflectionFrame = 0;

  function drawReflection() {
    reflectionFrame = 0;
    if (activePage === 'home' || document.hidden || reduced.matches) return;
    const targetX = pointerX * 9;
    const targetY = pointerY * 6 - Math.min(1, window.scrollY / Math.max(1, innerHeight)) * 6;
    currentX += (targetX - currentX) * .16;
    currentY += (targetY - currentY) * .16;
    reflection.style.transform = 'translate3d(' + currentX.toFixed(2) + '%, ' + currentY.toFixed(2) + '%, 0)';
    if (Math.abs(targetX - currentX) + Math.abs(targetY - currentY) > .04) queueReflection();
  }
  function queueReflection() {
    if (!reflectionFrame && activePage !== 'home' && !reduced.matches && !document.hidden) {
      reflectionFrame = requestAnimationFrame(drawReflection);
    }
  }
  document.addEventListener('pointermove', event => {
    if (!finePointer.matches || activePage === 'home' || reduced.matches) return;
    pointerX = event.clientX / Math.max(1, innerWidth) * 2 - 1;
    pointerY = event.clientY / Math.max(1, innerHeight) * 2 - 1;
    queueReflection();
  }, {passive:true});
  function centreReflection() {
    pointerX = 0;
    pointerY = 0;
    queueReflection();
  }
  document.documentElement.addEventListener('pointerleave', centreReflection);
  window.addEventListener('scroll', queueReflection, {passive:true});
  window.addEventListener('ar:page', centreReflection);
  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      currentX = 0;
      currentY = 0;
      reflection.style.transform = '';
    }
    centreReflection();
  });

  const demo = document.getElementById('ar-contact');
  const demoLink = document.querySelector('.shell-head [href="#demo"]');
  const form = document.getElementById('ar-contact-form');
  const demoHashes = ['#demo','#demos','#contact'];
  let baseHash = '';
  let overlay = false;

  function syncNav(href) {
    for(const link of document.querySelectorAll('.shell-head nav a')) {
      if(link.hash === href) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
  }

  function route(navigating) {
    const legacyRoute = {'#entrance':'#home','#team':'#about','#track-record':'#experience'}[location.hash.toLowerCase()];
    if(legacyRoute) history.replaceState(history.state,'',legacyRoute);
    const hash = location.hash.toLowerCase();
    if(hash === '#content' && activePage) {main.focus({preventScroll:true});return;}
    const contact = demoHashes.includes(hash);
    const underlying = contact ? history.state?.arUnder || baseHash || '#home' : hash;
    const experience = ['#experience','#credits-scroll'].includes(underlying);
    const about = experience || ['#about','#info'].includes(underlying);
    const page = about ? 'info' : underlying === '#artists' ? 'artists' : 'home';
    const initial = !activePage;
    const pageChanged = page !== activePage;
    const modalTransition = activePage && !pageChanged && (overlay || contact);
    const shouldRestoreFocus = overlay && !contact && !pageChanged;

    if(pageChanged) document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    if(!contact && demo.open) demo.close();
    if(experience && document.getElementById('ar-founder-dialog').open) document.getElementById('ar-founder-dialog').close();
    pages.forEach(section => {section.hidden = section.id !== page;});
    activePage = page;
    overlay = contact;
    if(!contact) baseHash = hash;
    root.dataset.view = page === 'home' ? 'home' : 'studio';
    filmButton.hidden = page !== 'home';
    syncNav(contact ? '#demo' : about ? '#about' : '#'+page);
    document.title = 'Antler Room — ' + (contact ? 'Submit a demo' : about ? 'About' : page === 'artists' ? 'Artists' : 'Release catalogue');
    if((navigating || initial) && !modalTransition) {
      window.scrollTo(0,0);
      if(navigating) main.focus({preventScroll:true});
    }
    if(pageChanged || initial) syncFilm();
    if(experience && !modalTransition && !contact) requestAnimationFrame(() => document.getElementById('experience').scrollIntoView({block:'start',behavior:'instant'}));
    if(contact && !demo.open) demo.showModal();
    if(shouldRestoreFocus) demoLink.focus({preventScroll:true});
    if(!modalTransition) window.dispatchEvent(new CustomEvent('ar:page',{detail:{page}}));
  }

  demoLink.addEventListener('click',event => {
    if(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if(!demoHashes.includes(location.hash)) history.pushState({arUnder:location.hash || '#home',arOverlay:true},'', '#demo');
    route(true);
  });
  demo.querySelector('[data-close]').addEventListener('click',() => demo.close());
  demo.addEventListener('click',event => {
    if(event.target !== demo) return;
    const rect=demo.getBoundingClientRect();
    if(event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) demo.close();
  });
  demo.addEventListener('close',() => {
    if(demo.open || !demoHashes.includes(location.hash)) return;
    if(history.state?.arOverlay) history.back();
    else {
      history.replaceState(null,'',baseHash || '#home');
      route(true);
    }
  });
  const demoFields = form.querySelector('fieldset');
  const sendDemo = form.querySelector('[type="submit"]');
  const demoStatus = form.querySelector('.demo-status');
  const receipt = demo.querySelector('.demo-receipt');
  const demoIntro = demo.querySelector('.ar-contact-intro');
  const formReadyAt = Date.now() + 3000;
  const receiptsKey = 'ar.demo.receipts.v1';
  const receipts = new Map();
  try {
    for (const [id,state] of JSON.parse(sessionStorage.getItem(receiptsKey) || '[]')) receipts.set(id,state);
  } catch { /* Private windows can disable session storage. */ }
  let sendingDemo = false;
  let retryKey = '';

  async function demoKey(payload) {
    const content = JSON.stringify(payload);
    if (!window.crypto.subtle) return content;
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content));
    return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  }
  function rememberDemo(id,state) {
    if (state) receipts.set(id,state);
    else receipts.delete(id);
    try {
      // Persist only fingerprints. Keep raw form data in the document.
      const hashes = [...receipts].filter(([key])=>/^[0-9a-f]{64}$/.test(key)).slice(-100);
      sessionStorage.setItem(receiptsKey,JSON.stringify(hashes));
    } catch { /* Duplicate protection still applies for this page. */ }
  }
  function showReceipt(payload) {
    retryKey = '';
    form.hidden = true;
    demoIntro.hidden = true;
    receipt.querySelector('.demo-recap').textContent = payload.artistName+' — '+payload.releaseName;
    receipt.hidden = false;
    if (demo.open) receipt.querySelector('h3').focus();
  }
  function uncertainDemo(id) {
    retryKey = id;
    sendDemo.textContent = 'Send again';
    demoStatus.textContent = 'We couldn’t confirm delivery. Your demo may already have arrived. Sending again could submit it twice.';
  }
  receipt.querySelector('button').addEventListener('click',()=>{
    form.reset();
    form.hidden = false;
    receipt.hidden = true;
    demoIntro.hidden = false;
    demoStatus.textContent = '';
    sendDemo.textContent = 'Submit demo';
    form.elements.namedItem('artistName').focus();
  });
  form.addEventListener('input',event=>{
    event.target.setCustomValidity?.('');
    retryKey = '';
    demoStatus.textContent = '';
    sendDemo.textContent = 'Submit demo';
  });
  form.elements.namedItem('listenLink').addEventListener('blur',event=>{
    const input = event.target;
    if (/^[\w.-]+\.[a-z]{2,}(?:[/?#]|$)/i.test(input.value.trim())) input.value = 'https://'+input.value.trim();
  });
  sendDemo.disabled = false;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (sendingDemo || form.hidden) return;
    const value = name=>form.elements.namedItem(name).value.trim();
    for (const name of ['artistName','releaseName','genres']) {
      const input = form.elements.namedItem(name);
      input.setCustomValidity(value(name) ? '' : 'Please fill out this field.');
    }
    if (!form.reportValidity() || value('website')) return;
    const listenLink = value('listenLink');
    const hostname = new URL(listenLink).hostname;
    const payload = {
      artistName:value('artistName'), email:value('email'), releaseName:value('releaseName'),
      releaseType:'Song', listenLink, linkType:/(^|\.)soundcloud\.com$|^snd\.sc$/i.test(hostname) ? 'SoundCloud' : 'Other',
      genres:value('genres'), notes:value('notes'), rightsConfirmed:'Yes'
    };
    sendingDemo = true;
    demoFields.disabled = sendDemo.disabled = true;
    form.setAttribute('aria-busy','true');
    sendDemo.textContent = 'Sending…';
    demoStatus.textContent = '';
    let id, timeout, dispatched = false;
    try {
      id = await demoKey(payload);
      if (receipts.get(id)==='received') { showReceipt(payload); return; }
      if (receipts.get(id)==='unconfirmed' && retryKey!==id) { uncertainDemo(id); return; }
      // The intake discards forms less than three seconds old, even for a fast autofill.
      if (Date.now()<formReadyAt) await new Promise(done=>setTimeout(done,formReadyAt-Date.now()));
      const body = new URLSearchParams({...payload,_timeSpent:String(3+Math.floor((Date.now()-formReadyAt)/1000))});
      const controller = new AbortController();
      timeout = setTimeout(()=>controller.abort(),30000);
      rememberDemo(id,'unconfirmed');
      dispatched = true;
      const response = await fetch(form.action,{method:'POST',body,credentials:'omit',signal:controller.signal});
      if (!response.ok) throw new Error('Unconfirmed delivery');
      const reply = await response.json();
      if (reply?.ok===true) {
        rememberDemo(id,'received');
        showReceipt(payload);
      } else if (reply?.ok===false) {
        rememberDemo(id,null);
        retryKey = '';
        demoStatus.textContent = 'We couldn’t save your demo. Your details are still here. Please try again.';
      } else throw new Error('Unconfirmed delivery');
    } catch {
      if (dispatched) uncertainDemo(id);
      else demoStatus.textContent = 'We couldn’t start the submission. Your details are still here. Please try again.';
    } finally {
      clearTimeout(timeout);
      sendingDemo = false;
      demoFields.disabled = sendDemo.disabled = false;
      form.removeAttribute('aria-busy');
      sendDemo.textContent = retryKey ? 'Send again' : 'Submit demo';
    }
  });
  window.addEventListener('hashchange',() => route(true));
  route(false);
})();
