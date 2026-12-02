(() => {
  'use strict';
  const wheel = document.getElementById('release-wheel');
  const catalogue = window.AR?.releases?.filter(record => record.showOnHome !== false);
  if (!wheel || !catalogue?.length) return;
  const featured = ["where's bliss?", 'Plan', 'lost without you', 'Secrets', 'Flowing Water', 'One To Watch (feat. scruz)'];
  const leads = featured.map(title => catalogue.find(record => record.title === title)).filter(Boolean);
  const records = [...leads, ...catalogue.filter(record => !leads.includes(record))];

  // Only release editions explicitly included in the label catalogue enter the queue.
  const tracks = records.map(record => Array.isArray(record.tracks) ? record.tracks : [{
    title:record.previewTitle || record.title, artist:record.artist, previewUrl:record.previewUrl, url:record.url
  }]);
  const firstTracks = tracks.map(list => list.findIndex(song=>song.previewUrl));
  const defaultTracks = records.map((record,index) => {
    const focus = tracks[index].findIndex(song=>song.previewUrl && song.previewUrl===record.previewUrl);
    return focus>=0 ? focus : firstTracks[index];
  });
  const queue = tracks.flatMap((list,index)=>list.flatMap((song,at)=>song.previewUrl ? [{index,at}] : []));

  const field = wheel.querySelector('.arw-field');
  const sides = [...field.querySelectorAll('.arw-side')];
  const previous = wheel.querySelector('.arw-prev');
  const next = wheel.querySelector('.arw-next');
  const artist = wheel.querySelector('.arw-artist');
  const title = wheel.querySelector('.arw-title');
  const date = wheel.querySelector('.arw-date');
  const counter = wheel.querySelector('.arw-count');
  const reader = wheel.querySelector('.arw-sr');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = matchMedia('(max-width:700px) and (orientation:portrait)');
  const formatter = new Intl.DateTimeFormat('en-GB', { day:'2-digit', month:'short', year:'numeric', timeZone:'UTC' });
  const wrap = (value, count) => ((value % count) + count) % count;
  const pad = value => String(value).padStart(2, '0');
  const slotCount = 7;
  let position = 0;
  let destination = 0;
  let committed = 0;
  let measuredPortrait = portrait.matches;
  let aimingFromDock = false;
  let active = -1;
  let frame = 0;
  let lastTime = 0;
  let width = 0;
  let height = 0;
  let sideWidth = 0;
  let drag = null;
  let scrollTimer = 0;
  let scrollStart = 0;
  let scrollSum = 0;
  let lastAnnouncement = -1;

  function node(tag, className, parent) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    parent.append(el);
    return el;
  }

  // Recycle the same small ring of objects while preserving each sleeve's motion between indices.
  const objects = sides.map((side, sideIndex) => Array.from({ length: slotCount }, () => {
    const object = node('div', 'arw-object', side);
    let artwork, artistName, recordName;
    if (sideIndex === 0) {
      artwork = node('img', '', node('div', 'arw-cover', object));
    } else {
      const set = node('div', 'arw-vinyl-set', object);
      artwork = node('img', '', node('div', 'arw-vinyl', set));
      const print = node('div', 'arw-inner-print', node('div', 'arw-inner', set));
      artistName = node('span', '', print);
      recordName = node('span', '', print);
    }
    artwork.alt = '';
    artwork.draggable = false;
    artwork.decoding = 'async';
    return {object, artwork, artistName, recordName, index:-1};
  }));

  const preview = wheel.querySelector('.arw-preview');
  const previewLabel = wheel.querySelector('.arw-play-label');
  const serviceButton = wheel.querySelector('.arw-stream-toggle');
  const services = wheel.querySelector('.arw-services');
  const template = wheel.querySelector('#arw-player-template');
  document.body.append(template.content.cloneNode(true));
  template.remove();

  const dock = document.querySelector('.arp-dock');
  const find = selector => dock.querySelector(selector);
  const dockToggle = find('.arp-toggle');
  wheel.querySelector('.arw-jump-player').addEventListener('click', () => {
    dock.scrollIntoView({block:'end', behavior:'instant'});
    dockToggle.focus({preventScroll:true});
  });
  const dockListen = find('.arp-listen');
  const dockSleeve = find('.arp-pack');
  let serviceOpener = dockListen;
  const dockServices = find('.arp-services');
  const dockSeek = find('.arp-seek');
  const homeListButton = wheel.querySelector('.arw-choose-tracks');
  const dockListButton = find('.arp-choose-tracks');
  const trackPanel = document.getElementById('ar-tracklist');
  const songList = trackPanel.querySelector('.arp-songs');
  const songTitle = trackPanel.querySelector('#arp-tracklist-title');
  const songArtist = trackPanel.querySelector('#arp-tracklist-artist');
  const inlineTransport = wheel.querySelector('.arw-transport');
  const inlineTrack = wheel.querySelector('.arw-preview-track');
  const timelines = [
    {seek:dockSeek, elapsed:find('.arp-now'), duration:find('.arp-total')},
    {seek:wheel.querySelector('.arw-seek'), elapsed:wheel.querySelector('.arw-time'), duration:wheel.querySelector('.arw-duration')}
  ];
  const recovery = find('.arp-recovery');
  const recoveryText = find('.arp-recovery-text');
  const embedButton = find('.arp-embed-toggle');
  const embed = find('.arp-embed');
  let playingIndex = -1;
  let playingTrack = -1;
  let listingIndex = -1;
  let listOpener = null;
  let playbackOpener = null;
  let hintedLink = null;
  let hintTimer = 0;
  const linkMessage = node('p','arp-source-note',document.body);
  linkMessage.setAttribute('role','status');
  linkMessage.hidden = true;
  let playback = 'idle';
  let sourceStarted = false;
  let audio = null;
  let intended = false;
  let requestId = 0;
  let stallTimer = 0;
  let automaticTrack = false;
  let consecutiveFailures = 0;

  function disclose(button, panel, open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }
  function destinations(record) {
    if (record.streaming?.length) return record.streaming;
    if (!record.url) return [];
    const service = record.url.includes('open.spotify.com/') ? 'Spotify' : record.url.includes('music.apple.com/') ? 'Apple Music' : 'Recording';
    return [{label:service,url:record.url}];
  }
  function makeLinks(record, panel) {
    panel.replaceChildren();
    const used = new Set();
    for (const destination of destinations(record)) {
      if (!destination.url || used.has(destination.url)) continue;
      used.add(destination.url);
      const link = node('a', 'arw-service', panel);
      link.href = destination.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = destination.label;
      link.setAttribute('aria-label', record.title+' on '+destination.label);
      if (panel.classList.contains('arp-destinations')) node('i','arp-external-mark',link).setAttribute('aria-hidden','true');
    }
  }
  function updateButtons() {
    const loadingOrPlaying = playback === 'loading' || playback === 'playing';
    const same = active >= 0 && active === playingIndex;
    const wording = loadingOrPlaying ? 'Pause' : playback === 'ended' ? 'Replay' : playback === 'paused' ? 'Resume' : playback === 'error' ? 'Retry' : 'Play preview';
    const record = records[active];
    const song = tracks[active]?.[same ? playingTrack : defaultTracks[active]];
    if (record) {
      preview.classList.toggle('is-active',same && loadingOrPlaying);
      const action = same ? wording : 'Play preview';
      previewLabel.textContent = portrait.matches && action === 'Play preview' ? 'Preview' : action;
      preview.setAttribute('aria-label', action+' · '+(song?.title || record.title));
    }
    const showTransport = same && audio !== null && playback !== 'error';
    if (showTransport) {
      inlineTrack.textContent = song.title;
      inlineTrack.title = song.title;
      if (inlineTransport.hidden) timing();
    }
    inlineTransport.hidden = !showTransport;
    wheel.classList.toggle('is-playing',same && playback === 'playing');
    dockToggle.classList.toggle('is-active',loadingOrPlaying);
    dockToggle.setAttribute('aria-label',wording==='Play preview' ? wording : wording+' preview');
    dockToggle.title = wording;
    dock.dataset.playback = playback;
    if (playingIndex>=0 && !dock.hidden) {
      const status = {loading:'Loading',playing:'Playing',paused:'Paused',ended:'Preview ended',error:'Preview unavailable'}[playback];
      const announcement = status+' · '+tracks[playingIndex][playingTrack].title;
      const live = find('.arp-announce');
      if (status && live.textContent!==announcement) live.textContent = announcement;
    }
    updateTrackRows();
    if (hintedLink) {
      const current = hintedLink.index===playingIndex && (hintedLink.at===playingTrack || hintedLink.at===null);
      hintedLink.link.toggleAttribute('data-ar-playing',current && loadingOrPlaying);
    }
  }
  function updatePlayer(record) {
    if (services.contains(document.activeElement)) serviceButton.focus({preventScroll:true});
    disclose(serviceButton,services,false);
    makeLinks(record,services);
    preview.hidden = defaultTracks[active] < 0;
    const count = tracks[active].length;
    homeListButton.hidden = count < 2;
    homeListButton.querySelector('span').textContent = count+' tracks';
    homeListButton.setAttribute('aria-label','Choose a track from '+record.title+' · '+count+' tracks');
    serviceButton.hidden = !services.childElementCount;
    updateButtons();
  }
  const clock = seconds => {
    const t = Number.isFinite(seconds) ? Math.max(0,Math.floor(seconds)) : 0;
    return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
  };
  function timing() {
    const max = audio?.duration;
    const selectedUrl = tracks[playingIndex]?.[playingTrack]?.previewUrl;
    const ready = Number.isFinite(max) && max>0 && (!audio.currentSrc || audio.currentSrc===selectedUrl);
    const current = ready ? audio.currentTime : 0;
    const progress = ready ? Math.max(0,Math.min(1,current/max)) : 0;
    dock.style.setProperty('--arp-cue-angle',(progress*300)+'deg');
    for (const bar of timelines) {
      bar.seek.disabled = !ready;
      bar.seek.max = ready ? String(max) : '1';
      bar.seek.value = String(current);
      bar.seek.style.setProperty('--arp-progress',(progress*100)+'%');
      bar.seek.setAttribute('aria-valuetext',ready ? clock(current)+' of '+clock(max) : 'Loading');
      bar.elapsed.textContent = clock(current);
      bar.duration.textContent = ready ? clock(max) : '–:––';
    }
  }
  function clearStall() {
    clearTimeout(stallTimer);
    stallTimer = 0;
  }
  function clearAudio() {
    clearStall();
    intended = false;
    sourceStarted = false;
    requestId++;
    if (!audio) return;
    const old = audio;
    audio = null;
    old.pause();
    old.removeAttribute('src');
    old.load();
  }
  function clearRecovery() {
    embed.replaceChildren();
    embed.hidden = true;
    recovery.hidden = true;
    embedButton.textContent = 'Open Apple player';
    embedButton.hidden = false;
  }
  function officialEmbed(record) {
    const song = tracks[playingIndex]?.[playingTrack];
    for (const value of [song?.url,record.appleUrl,...destinations(record).map(link=>link.url)]) {
      if (!value) continue;
      try {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.hostname !== 'music.apple.com' || !/\/(album|song)\//.test(url.pathname)) continue;
        url.hostname = 'embed.music.apple.com';
        return url.href;
      } catch { continue; }
    }
    return '';
  }
  function nextInQueue() {
    const current = queue.findIndex(item=>item.index===playingIndex && item.at===playingTrack);
    if (current<0) return;
    const next = queue[(current+1)%queue.length];
    const releaseChanged = next.index!==playingIndex;
    choose(next.index,next.at,true);
    if (releaseChanged) centrePlayingRelease(next.index,1);
  }
  function failed(track,canSkip = true) {
    if (track !== audio || !intended) return;
    if (canSkip && automaticTrack && ++consecutiveFailures<Math.min(3,queue.length)) {
      nextInQueue();
      return;
    }
    clearAudio();
    clearRecovery();
    playback = 'error';
    recovery.hidden = false;
    recoveryText.textContent = 'Audio preview unavailable.';
    embedButton.hidden = !officialEmbed(records[playingIndex]);
    if (embedButton.hidden) showDockServices(true);
    timing();
    updateButtons();
  }
  function watchStall(track) {
    if (intended && !stallTimer) {
      stallTimer = setTimeout(()=>{if (intended && track===audio) failed(track);},15000);
    }
  }
  function wireAudio(track) {
    for (const name of ['loadedmetadata','durationchange','timeupdate']) {
      track.addEventListener(name,()=>{if (track===audio) timing();});
    }
    const isCurrent = () => track===audio && (!track.currentSrc || track.currentSrc===tracks[playingIndex]?.[playingTrack]?.previewUrl);
    track.addEventListener('playing',()=>{
      if (!isCurrent() || !intended || track.paused) return;
      sourceStarted = true;
      clearStall();
      playback = 'playing';
      timing();
      updateButtons();
    });
    for (const name of ['waiting','stalled']) track.addEventListener(name,()=>{
      if (!isCurrent() || !intended) return;
      playback = 'loading';
      updateButtons();
      watchStall(track);
    });
    track.addEventListener('pause',()=>{
      if (!isCurrent() || !track.paused || track.ended || playback==='error') return;
      clearStall();
      intended = false;
      playback = 'paused';
      updateButtons();
    });
    track.addEventListener('ended',()=>{
      if (!isCurrent() || !track.ended || !intended) return;
      // A broken resource cannot reset the consecutive-failure limit.
      if (!sourceStarted || !Number.isFinite(track.duration) || track.duration<1 || track.currentTime<=0) {
        failed(track);
        return;
      }
      consecutiveFailures = 0;
      nextInQueue();
    });
    track.addEventListener('error',()=>{if (isCurrent()) failed(track,track.error?.code!==1);});
  }
  function start() {
    const song = tracks[playingIndex]?.[playingTrack];
    if (!song?.previewUrl) return;
    clearRecovery();
    if (!audio) {
      audio = new Audio();
      audio.preload = 'metadata';
      wireAudio(audio);
    }
    const track = audio;
    if (track.src!==song.previewUrl) {
      sourceStarted = false;
      track.src = song.previewUrl;
    }
    const request = ++requestId;
    if (track.ended) track.currentTime = 0;
    intended = true;
    playback = 'loading';
    updateButtons();
    watchStall(track);
    const rejected = error=>{
      if (request !== requestId || track !== audio || !intended) return;
      if (error?.name === 'AbortError') {
        clearStall();
        intended = false;
        playback = 'paused';
        updateButtons();
      } else failed(track,error?.name!=='NotAllowedError' && error?.name!=='SecurityError');
    };
    try { track.play()?.catch(rejected); }
    catch (error) { rejected(error); }
  }
  function revealDock() {
    dock.hidden = false;
    document.documentElement.classList.add('ar-audio-open');
  }
  function select(index,at,continueQueue = false) {
    const record = records[index];
    const song = tracks[index]?.[at];
    if (!song?.previewUrl) return false;
    if (index!==playingIndex || at!==playingTrack) {
      const followPanel = listingIndex>=0 && listingIndex===playingIndex && index!==playingIndex;
      if (continueQueue) {
        // Retain the user-activated media element for hands-free playback on mobile browsers.
        clearStall();
        requestId++;
        intended = false;
        sourceStarted = false;
      } else clearAudio();
      clearRecovery();
      playingIndex = index;
      playingTrack = at;
      playback = 'ready';
      for (const image of [find('.arp-art'),find('.arp-paper-label')]) {
        if (record.image) image.src = record.image;
        else image.removeAttribute('src');
      }
      find('.arp-track').textContent = song.title;
      find('.arp-track').title = song.title;
      find('.arp-artist').textContent = song.artist || record.artist;
      find('.arp-artist').title = song.artist || record.artist;
      dockListButton.setAttribute('aria-label','Tracklist for '+record.title);
      dockListButton.title = 'Tracklist · '+record.title;
      showDockServices(false);
      dockSleeve.setAttribute('aria-label','Listening services for '+record.title);
      dockSleeve.title = 'Listen to '+record.title;
      find('#arp-listen-title').textContent = record.title;
      makeLinks(record,find('.arp-destinations'));
      dockSleeve.disabled = dockListen.disabled = !find('.arp-destinations').childElementCount;
      if (followPanel) {
        if (tracks[index].length>1) renderTracklist(index);
        else closeTracklist(false);
      }
      timing();
    }
    revealDock();
    updateButtons();
    return true;
  }
  function choose(index,at = defaultTracks[index],continueQueue = false) {
    if (!select(index,at,continueQueue)) return;
    automaticTrack = continueQueue;
    if (!continueQueue) consecutiveFailures = 0;
    start();
  }
  function toggle(index,trackIndex = index === playingIndex ? playingTrack : defaultTracks[index]) {
    if (index!==playingIndex || trackIndex!==playingTrack || !intended) {
      choose(index,trackIndex);
      return;
    }
    requestId++;
    intended = false;
    clearStall();
    audio?.pause();
    playback = 'paused';
    updateButtons();
  }
  function centrePlayingRelease(index, direction) {
    const root = document.documentElement;
    if (wheel.closest('[hidden],[inert]') || (root.dataset.view && root.dataset.view !== 'home') ||
        document.querySelector('dialog[open]')) return;
    settleWheel();
    if (drag) {
      const gesture = drag;
      drag = null;
      wheel.classList.remove('is-dragging');
      if (gesture.side.hasPointerCapture(gesture.id)) gesture.side.releasePointerCapture(gesture.id);
    }
    // Find the nearest copy on the endless wheel, preserving the chosen direction on ties.
    const base = Math.round(aimingFromDock ? destination : position);
    let delta = wrap(index - base, records.length);
    if (delta > records.length/2 || (delta === records.length/2 && direction < 0)) delta -= records.length;
    aim(base + delta,true);
  }
  function adjacentPreview(direction) {
    for (let distance=1;distance<=records.length;distance++) {
      const index = wrap(playingIndex+direction*distance,records.length);
      if (firstTracks[index]>=0) {
        choose(index,firstTracks[index]);
        centrePlayingRelease(index,direction);
        return;
      }
    }
  }
  function dismiss() {
    const restore = dock.contains(document.activeElement);
    closeTracklist(false);
    clearAudio();
    clearRecovery();
    showDockServices(false);
    playingIndex = -1;
    playingTrack = -1;
    playback = 'idle';
    dock.hidden = true;
    document.documentElement.classList.remove('ar-audio-open');
    updateButtons();
    if (restore) {
      const visibleOpener = playbackOpener?.isConnected && !playbackOpener.closest('[hidden],[inert],dialog:not([open])');
      const fallback = wheel.closest('[hidden]') ? document.querySelector('main') : preview;
      (visibleOpener ? playbackOpener : fallback)?.focus({preventScroll:true});
    }
    playbackOpener = null;
  }
  function closeTracklist(restore = true) {
    if (listingIndex<0) return;
    listingIndex = -1;
    trackPanel.hidden = true;
    homeListButton.setAttribute('aria-expanded','false');
    dockListButton.setAttribute('aria-expanded','false');
    if (restore) {
      const target = listOpener?.isConnected && !listOpener.closest('[hidden],[inert],dialog:not([open])') ? listOpener : dockToggle;
      target.focus({preventScroll:true});
    }
  }
  function updateTrackRows() {
    if (listingIndex<0) return;
    homeListButton.setAttribute('aria-expanded',String(listingIndex===active));
    dockListButton.setAttribute('aria-expanded',String(listingIndex===playingIndex));
    for (const entry of songList.querySelectorAll('button[data-track]')) {
      const at = Number(entry.dataset.track);
      const current = playingIndex===listingIndex && at===playingTrack && !!audio;
      const live = current && intended;
      if (current) entry.setAttribute('aria-current','true');
      else entry.removeAttribute('aria-current');
      entry.querySelector('.arp-song-state').className = 'arp-song-state '+(live ? 'pause' : 'play');
      entry.setAttribute('aria-label',(live ? 'Pause' : 'Play')+' preview · '+tracks[listingIndex][at].title);
    }
  }
  function renderTracklist(index) {
    listingIndex = index;
    const list = tracks[index];
    const record = records[index];
    songTitle.textContent = record.title;
    songArtist.textContent = record.artist;
    const cover = find('.arp-sleeve-img');
    if (cover) { cover.src = record.image; cover.alt = ''; }
    const format = find('.arp-sleeve-format');
    if (format) format.textContent = record.format || 'Release';
    const count = find('.arp-sleeve-count');
    if (count) count.textContent = list.length+(list.length===1 ? ' track' : ' tracks');
    songList.replaceChildren();
    list.forEach((song,i)=>{
      const line = node('li','',songList);
      const entry = node('button','arp-song',line);
      entry.type = 'button';
      entry.dataset.track = String(i);
      entry.disabled = !song.previewUrl;
      node('span','arp-song-number',entry).textContent = pad(i+1);
      const description = node('span','arp-song-copy',entry);
      node('strong','',description).textContent = song.title;
      if (song.artist && song.artist!==record.artist) node('small','',description).textContent = song.artist;
      if (entry.disabled) node('small','',description).textContent = 'Preview unavailable';
      node('i','arp-song-state play',entry).setAttribute('aria-hidden','true');
    });
    trackPanel.hidden = false;
    updateTrackRows();
  }
  function openTracklist(index,opener,focus) {
    if (!tracks[index]?.length || firstTracks[index]<0) return;
    listOpener = opener;
    if (playingIndex<0) {
      playbackOpener = opener;
      select(index,firstTracks[index]);
    }
    revealDock();
    showDockServices(false);
    renderTracklist(index);
    const selected = index===playingIndex ? playingTrack : firstTracks[index];
    const entry = songList.children[selected]?.firstElementChild;
    if (entry) {
      if (focus) entry.focus({preventScroll:true});
      songList.scrollTop = Math.max(0,entry.parentElement.offsetTop-songList.offsetTop-songList.clientHeight/2);
    }
  }
  for (const [button,currentIndex] of [[homeListButton,()=>active],[dockListButton,()=>playingIndex]]) {
    button.addEventListener('click',event=>{
      const index = currentIndex();
      if (index===listingIndex) closeTracklist();
      else openTracklist(index,button,event.detail===0);
    });
  }
  trackPanel.querySelector('.arp-list-close').addEventListener('click',()=>closeTracklist());
  songList.addEventListener('click',event=>{
    const entry = event.target.closest('button[data-track]');
    if (entry && !entry.disabled) toggle(listingIndex,Number(entry.dataset.track));
  });
  songList.addEventListener('keydown',event=>{
    const entry = event.target.closest('button[data-track]');
    if (!entry) return;
    const entries = [...songList.querySelectorAll('button[data-track]:not(:disabled)')];
    const at = entries.indexOf(entry);
    const destination = {ArrowDown:Math.min(at+1,entries.length-1),ArrowUp:Math.max(0,at-1),Home:0,End:entries.length-1}[event.key];
    if (destination===undefined) return;
    event.preventDefault();
    entries[destination].focus();
  });
  dock.addEventListener('keydown',event=>{
    if (event.key==='Escape' && listingIndex>=0) {
      event.preventDefault();
      closeTracklist();
    }
  });

  // Keep Apple album IDs separate from song IDs, including ?i= recording links.
  function referenceKey(value) {
    if (!value) return '';
    try {
      const url = new URL(value);
      if (url.protocol!=='https:') return '';
      if (url.hostname==='music.apple.com') {
        const type = url.pathname.match(/\/(album|song)\//)?.[1];
        const id = url.pathname.match(/\/(\d+)\/?$/)?.[1];
        const songId = url.searchParams.get('i');
        if (type && id) return 'apple:'+(songId ? 'song:'+songId : type+':'+id);
      }
      if (url.hostname==='open.spotify.com') {
        const match = url.pathname.match(/\/(album|track)\/([A-Za-z0-9]+)\/?$/);
        if (match) return 'spotify:'+match[1]+':'+match[2];
      }
      url.hash = '';
      for (const key of [...url.searchParams.keys()]) {
        if (key==='si' || key.startsWith('utm_')) url.searchParams.delete(key);
      }
      return url.href;
    } catch { return ''; }
  }
  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase('en')
    .replace(/[‘’`]/g,"'").replace(/[‐‑‒–—]/g,'-').replace(/\s+/g,' ').trim();
  const editions = new Map();
  const recordings = new Map();
  records.forEach((record,index)=>{
    for (const value of [record.url,...destinations(record).map(link=>link.url)]) {
      const key = referenceKey(value);
      if (key) editions.set(key,index);
    }
    tracks[index].forEach((song,at)=>{
      const key = referenceKey(song.url);
      if (key) recordings.set(key,{index,at});
    });
  });
  function resolveCitation(link) {
    const key = referenceKey(link.href);
    const album = ['album','ep','mixtape','collection'].includes(link.dataset.arKind);
    if (!album && recordings.has(key)) return recordings.get(key);
    const index = editions.get(key);
    if (index===undefined) return null;
    if (album) return {index,at:firstTracks[index],album:true};
    // Some approved recording credits point to their edition. Resolve within it only.
    const named = normalize(link.dataset.arTitle || link.textContent);
    const at = tracks[index].findIndex(song=>normalize(song.title)===named);
    return at<0 ? null : {index,at};
  }
  document.addEventListener('click',event=>{
    const link = event.target.closest?.('a[data-ar-listen]');
    if (!link || event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const match = resolveCitation(link);
    if (!match || !tracks[match.index]?.[match.at]?.previewUrl) {
      clearTimeout(hintTimer);
      (link.closest('dialog[open]') || document.body).append(linkMessage);
      linkMessage.textContent = 'No catalogue preview is available for this recording.';
      linkMessage.hidden = false;
      hintTimer = setTimeout(()=>{linkMessage.hidden = true;},4200);
      return;
    }
    linkMessage.hidden = true;
    hintedLink?.link.removeAttribute('data-ar-playing');
    hintedLink = {...match,link};
    const profile = link.closest('dialog[open]');
    if (profile) profile.close();
    playbackOpener = profile ? document.activeElement : link;
    if (match.album && playingIndex===match.index && playingTrack===match.at && audio?.readyState) audio.currentTime = 0;
    choose(match.index,match.at);
    if (match.album && tracks[match.index].length>1) openTracklist(match.index,dockListButton,false);
    else closeTracklist(false);
    if (event.detail===0) {
      dockToggle.focus({preventScroll:true});
      if (profile) {
        // The originating profile also restores its own opener after its native close event.
        profile.addEventListener('close',()=>{if (!dock.hidden) dockToggle.focus({preventScroll:true});},{once:true});
      }
    }
  });
  preview.addEventListener('click',event=>{
    const opening = dock.hidden;
    playbackOpener = preview;
    disclose(serviceButton,services,false);
    toggle(active);
    if (opening && event.detail === 0) dockToggle.focus({preventScroll:true});
  });
  dockToggle.addEventListener('click',()=>toggle(playingIndex));
  find('.arp-back').addEventListener('click',()=>adjacentPreview(-1));
  find('.arp-forward').addEventListener('click',()=>adjacentPreview(1));
  find('.arp-close').addEventListener('click',dismiss);
  for (const {seek} of timelines) {
    seek.addEventListener('input',()=>{
      if (audio && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(audio.duration,Number(seek.value));
        timing();
      }
    });
  }
  embedButton.addEventListener('click',()=>{
    if (!embed.hidden) {
      embed.replaceChildren();
      embed.hidden = true;
      embedButton.textContent = 'Open Apple player';
      return;
    }
    const url = officialEmbed(records[playingIndex]);
    if (!url) return;
    showDockServices(false);
    const frame = document.createElement('iframe');
    frame.title = tracks[playingIndex][playingTrack].title+' on Apple Music';
    frame.allow = 'autoplay; encrypted-media';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = url;
    embed.replaceChildren(frame);
    embed.hidden = false;
    embedButton.textContent = 'Close Apple player';
  });
  function showDockServices(open,opener = serviceOpener) {
    if (open) {
      closeTracklist(false);
      serviceOpener = opener;
    } else if (dockServices.contains(document.activeElement)) {
      serviceOpener.focus({preventScroll:true});
    }
    disclose(dockListen,dockServices,open);
    dockSleeve.setAttribute('aria-expanded',String(open));
  }
  for (const button of [dockSleeve,dockListen]) {
    button.addEventListener('click',()=>{
      const open = dockServices.hidden;
      showDockServices(open,button);
      if (open) dockServices.querySelector('a')?.focus({preventScroll:true});
    });
  }
  find('.arp-services-close').addEventListener('click',()=>showDockServices(false));
  serviceButton.addEventListener('click',event=>{
    const open = services.hidden;
    disclose(serviceButton,services,open);
    if (open && event.detail===0) services.querySelector('a')?.focus({preventScroll:true});
  });
  document.addEventListener('pointerdown',event=>{
    if (!dockServices.hidden && !event.target.closest('.arp-services,.arp-pack,.arp-listen')) showDockServices(false);
    if (!services.hidden && !services.contains(event.target) && !serviceButton.contains(event.target)) disclose(serviceButton,services,false);
  });
  document.addEventListener('focusin',event=>{
    if (!dockServices.hidden && !event.target.closest('.arp-services,.arp-pack,.arp-listen')) showDockServices(false);
  });
  document.addEventListener('keydown',event=>{
    if (event.key!=='Escape') return;
    if (!dockServices.hidden) {
      event.preventDefault();
      showDockServices(false);
      serviceOpener.focus({preventScroll:true});
    }
    if (!services.hidden) {
      event.preventDefault();
      disclose(serviceButton,services,false);
      serviceButton.focus({preventScroll:true});
    }
  });
  window.addEventListener('ar:page',()=>{
    closeTracklist(false);
    disclose(serviceButton,services,false);
    showDockServices(false);
  });
  window.addEventListener('pagehide',dismiss);

  function updateInfo(index) {
    if (active === index) return;
    active = index;
    const record = records[index];
    title.textContent = record.title;
    title.classList.toggle('arw-long-title',record.title.length > 23);
    artist.textContent = record.artist;
    date.dateTime = record.date || String(record.year || '');
    date.textContent = record.date ? formatter.format(new Date(record.date + 'T00:00:00Z')) : (record.year || '');
    updatePlayer(record);
    counter.textContent = pad(index + 1) + ' / ' + pad(records.length);
  }

  function portraitSize() {
    return Math.min(width * .74, height * .90);
  }
  function portraitStride(size) {
    // A resting neighbour leaves five percent of its sleeve visible at either edge.
    return width * .45 + size * .46;
  }
  function portraitDragSpan(axis) {
    return axis === 'x' ? portraitStride(portraitSize()) : Math.min(width,height);
  }
  function draw() {
    const mobile = portrait.matches;
    const centre = Math.round(position);
    updateInfo(wrap(mobile ? committed : centre,records.length));
    previous.disabled = next.disabled = records.length < 2;
    if (!width || !height) return;
    const size = mobile ? portraitSize() : Math.min(width * .302, height * .515);
    const stride = mobile ? portraitStride(size) : Math.min(height * .43, size * 1.03);

    for (let offset = -3; offset <= 3; offset++) {
      const logical = centre + offset;
      const index = wrap(logical, records.length);
      const delta = logical - position;
      const abs = Math.abs(delta);
      const visible = records.length === 1 ? offset === 0 : abs <= (mobile ? 1.6 : 2.65);
      for (let side = 0; side < 2; side++) {
        const slot = objects[side][wrap(logical, slotCount)];
        slot.object.hidden = !visible;
        if (!visible) continue;
        if (slot.index !== index) {
          const record = records[index];
          slot.index = index;
          slot.object.dataset.index = String(index);
          slot.artwork.src = record.image;
          if (side) {
            slot.artistName.textContent = record.artist;
            slot.recordName.textContent = record.title;
          }
        }
        slot.object.dataset.logical = String(logical);
        slot.object.classList.toggle('arw-current', logical === (mobile ? committed : centre));
        slot.object.style.width = size + 'px';
        slot.object.style.height = size + 'px';
        if (mobile) {
          // Centre the sleeve and its exposed vinyl as a single object. The neighbouring
          // records slide back into their covers as they reach the edges of the field.
          const depth = Math.min(1, abs);
          const reveal = size * .16 * (1 - depth);
          const scale = 1 - .08 * depth;
          const x = (width - size) / 2 + delta * stride + (side ? .5 : -.5) * reveal;
          const spareHeight = height - size;
          const y = spareHeight - Math.min(spareHeight / 2, Math.max(24, spareHeight * .25));
          slot.object.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale + ')';
          slot.object.style.opacity = String(1 - .48 * depth);
          slot.object.style.zIndex = String(20 - Math.round(depth * 5));
          continue;
        }
        const direction = side ? -1 : 1;
        const displacement = delta * direction;
        const depth = Math.min(abs, 2.65);
        const origin = side ? sideWidth - width * .172 : width * .172;
        const x = origin - direction * width * .042 * Math.pow(depth, 1.48);
        const y = height * .5 + displacement * stride * (1 - .05 * depth);
        const scale = 1 - Math.min(.34, depth * .115);
        const pitch = Math.max(-67,Math.min(67,displacement * -43)) + (side ? 2 : -2);
        const yaw = direction * -22 * (1 - depth * .08);
        const tilt = direction * -7.5 + displacement * direction * 7;
        slot.object.style.transform = 'translate3d(' + (x-size/2) + 'px,' + (y-size/2) + 'px,0) perspective(' + size*3.6 + 'px) rotateX(' + pitch + 'deg) rotateY(' + yaw + 'deg) rotateZ(' + tilt + 'deg) scale(' + scale + ')';
        slot.object.style.opacity = String(Math.max(.16, 1 - .215 * depth));
        slot.object.style.zIndex = String(20 - Math.round(depth * 5));
      }
    }
  }

  function animate(time) {
    frame = 0;
    const dt = Math.max(1, Math.min(50, time-(lastTime || time-16)));
    lastTime = time;
    if (drag?.mobile || reduced.matches || Math.abs(destination-position) < .001) {
      position = reduced.matches && !drag?.mobile ? Math.round(destination) : destination;
      draw();
      if (Number.isInteger(position) && !drag && !scrollTimer && lastAnnouncement !== active) {
        reader.textContent = (active+1) + ' of ' + records.length + '. ' + title.textContent + ' by ' + artist.textContent;
        lastAnnouncement = active;
      }
      lastTime = 0;
      return;
    }
    position += (destination-position) * (1-Math.exp(-dt/(drag ? 38 : 92)));
    draw();
    frame = requestAnimationFrame(animate);
  }

  function aim(value, fromDock = false, commit = true) {
    aimingFromDock = fromDock;
    destination = records.length > 1 ? value : 0;
    if (commit && !drag && Number.isInteger(destination)) {
      committed = destination;
      if (portrait.matches) updateInfo(wrap(committed,records.length));
    }
    if (!frame) frame = requestAnimationFrame(animate);
  }
  function settleWheel() {
    clearTimeout(scrollTimer);
    scrollTimer = 0;
  }
  function step(direction) {
    settleWheel();
    aim(Math.round(destination) + direction);
  }
  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));

  function measure() {
    const header = document.querySelector('.shell-head');
    if (header?.offsetHeight) wheel.style.setProperty('--arw-header-height', header.offsetHeight + 'px');
    width = field.clientWidth;
    height = field.clientHeight;
    sideWidth = sides[0].clientWidth;
    if (measuredPortrait !== portrait.matches) {
      settleWheel();
      if (drag) finishDrag({pointerId:drag.id},true);
      committed = Math.round(destination);
      position = destination = committed;
      measuredPortrait = portrait.matches;
      updateButtons();
    }
    draw();
  }
  const header = document.querySelector('.shell-head');
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(measure);
    observer.observe(wheel);
    observer.observe(field);
    if (header) observer.observe(header);
  } else window.addEventListener('resize', measure);
  function onMediaChange(query, listener) {
    if (query.addEventListener) query.addEventListener('change', listener);
    else query.addListener(listener);
  }
  onMediaChange(portrait, measure);
  onMediaChange(reduced, () => aim(Math.round(destination)));
  measure();

  wheel.addEventListener('wheel', event => {
    if (event.ctrlKey || drag || !event.cancelable || event.target.closest('.arw-foot,.arw-player') || records.length < 2) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    const primary = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const delta = primary * unit;
    if (!delta) return;
    // Native scroll is still available from the footer and player, and when returning from below.
    const top = wheel.getBoundingClientRect().top;
    if (top < -8) return;
    event.preventDefault();
    if (!scrollTimer) {
      scrollStart = portrait.matches ? committed : Math.round(destination);
      scrollSum = 0;
    }
    clearTimeout(scrollTimer);
    scrollSum += delta;
    const sensitivity = Math.max(100, Math.min(175,height*.26));
    const raw = portrait.matches ? scrollStart + Math.max(-1, Math.min(1, scrollSum / sensitivity)) : destination + delta / sensitivity;
    aim(raw,false,false);
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      let target = Math.round(destination);
      if (portrait.matches) target = scrollStart + (Math.abs(scrollSum) > 16 ? Math.sign(scrollSum) : 0);
      else if (target===scrollStart && Math.abs(scrollSum)>16) target += Math.sign(scrollSum);
      aim(target);
    },135);
  }, {passive:false});

  function beginDrag(event) {
    if (event.button !== 0 || event.isPrimary === false || drag) return;
    settleWheel();
    const side = event.currentTarget;
    const now = performance.now();
    const hit = event.target.closest('.arw-object');
    drag = {id:event.pointerId,side,x:event.clientX,y:event.clientY,start:position,last:position,time:now,velocity:0,moved:false,axis:null,
      hit:hit ? Number(hit.dataset.logical) : null,mobile:portrait.matches,anchor:committed,distance:0};
    if (drag.mobile) destination = position;
    side.setPointerCapture(event.pointerId);
    wheel.classList.add('is-dragging');
  }
  function dragMove(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX-drag.x;
    const dy = event.clientY-drag.y;
    if (!drag.axis && Math.max(Math.abs(dx),Math.abs(dy)) > 5) drag.axis = Math.abs(dx)>Math.abs(dy) ? 'x' : 'y';
    if (!drag.axis) return;
    drag.moved = true;
    const physical = drag.axis === 'x' ? -dx : (drag.mobile || drag.side.dataset.side === 'a' ? -dy : dy);
    drag.distance = physical;
    const span = drag.mobile ? portraitDragSpan(drag.axis)
      : Math.max(90,Math.min(240,(drag.axis==='x'?width:height)*.36));
    const proposed = drag.start + physical / Math.max(1, span);
    const value = drag.mobile ? Math.max(drag.anchor - 1, Math.min(drag.anchor + 1, proposed)) : proposed;
    if (value === drag.last) return;
    const now = performance.now();
    const speed = (value-drag.last)/Math.max(8, now-drag.time);
    drag.velocity = drag.velocity*.45 + speed*.55;
    drag.last = value;
    drag.time = now;
    aim(value);
  }
  function finishDrag(event,cancelled) {
    if (!drag || drag.id !== event.pointerId) return;
    // A quick flick can deliver its final displacement on pointerup.
    if (!cancelled) dragMove(event);
    const gesture = drag;
    drag = null;
    wheel.classList.remove('is-dragging');
    if (gesture.side.hasPointerCapture(event.pointerId)) gesture.side.releasePointerCapture(event.pointerId);
    if (cancelled) { aim(gesture.mobile ? gesture.anchor : Math.round(destination)); return; }
    if (!gesture.moved) {
      if (gesture.hit !== null && !gesture.axis) aim(gesture.hit);
      else if (gesture.mobile) aim(gesture.anchor);
      return;
    }
    if (gesture.mobile) {
      // Use the net movement at lift, so returning to the starting point cancels a
      // swipe. A deliberate flick needs less distance, but can still turn only one sleeve.
      const distance = Math.abs(gesture.distance);
      const direction = Math.sign(gesture.distance);
      const threshold = Math.max(32,Math.min(58,(gesture.axis === 'x' ? width : height) * .14));
      const span = portraitDragSpan(gesture.axis);
      const flick = distance >= 20 && performance.now() - gesture.time < 100 && gesture.velocity * direction * span >= .32;
      aim(gesture.anchor + (distance >= threshold || flick ? direction : 0));
      return;
    }
    const momentum = performance.now()-gesture.time<120 ? Math.max(-1.1,Math.min(1.1,gesture.velocity*95)) : 0;
    let target = Math.round(destination+momentum);
    if (target===Math.round(gesture.start) && Math.abs(destination-gesture.start)>.18)
      target += Math.sign(destination-gesture.start);
    aim(target);
  }
  sides.forEach(side => {
    side.addEventListener('pointerdown',beginDrag);
    side.addEventListener('pointermove',dragMove);
    side.addEventListener('pointerup',e=>finishDrag(e,false));
    side.addEventListener('pointercancel',e=>finishDrag(e,true));
    side.addEventListener('lostpointercapture',e=>{
      if (e.target === side) finishDrag(e,true);
    });
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const box = wheel.getBoundingClientRect();
    if (!wheel.offsetHeight || box.top < -10 || box.bottom < innerHeight*.55) return;
    const focused = document.activeElement;
    if (focused?.closest('input,textarea,select,[contenteditable="true"],nav,header,.arw-services,.arp-dock') || (focused?.matches('a,button') && !wheel.contains(focused))) return;
    const delta = {ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[event.key];
    if (!delta || (delta===1 && next.disabled) || (delta===-1 && previous.disabled)) return;
    event.preventDefault();
    step(delta);
  });
})();
