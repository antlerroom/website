(() => {
 'use strict';
 const info=document.querySelector('.ar-info');
 if(!info) return;
 const find=selector=>info.querySelector(selector);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const profiles={
  joey:{name:'Joey Schoen',role:'A&R and operations',photo:'media/joey.webp',copy:["Joey is a director at Antler Room and runs A&R and label operations. He previously served as Head of A&R at NoCopyrightSounds (NCS) and Kurate Music.", "At Kurate, Joey managed Øneheart and .diedlonely, brought Øneheart and Moby together on “lagrange point” and signed records from Andrea Vanzo, Cult Member, Caleb Arredondo, Gibran Alcocer and many more."],source:'https://joeyschoen.com',link:'Joey’s website'},
  vova:{name:'Vova Sutyagin',role:'Marketing',photo:'media/vova.webp',copy:["Vova leads marketing at Antler Room. He and his team direct the creative work on our campaigns and work directly with creators to grow and measure each release’s reach online.", "Before Antler Room, Vova was Head of Marketing at Kurate Music, where his campaigns helped generate billions of streams and trillions of social views."],source:'https://antlerroom.co.uk/#team',link:'Team profile'}
 };
 const people=window.AR?.experience||[];
 const founderDialog=find('#ar-founder-dialog');
 const creditDialog=find('#ar-credit-dialog');
 const dialogs=[founderDialog,creditDialog];
 const returnFocus=new WeakMap();
 function show(dialog,opener) {
  returnFocus.set(dialog,opener);
  dialogs.forEach(other=>{if(other!==dialog && other.open)other.close()});
  if(!dialog.open)dialog.showModal();
 }
 for(const dialog of dialogs){
  dialog.addEventListener('close',()=>{
   const opener=returnFocus.get(dialog);
   if(opener?.getClientRects().length && !opener.closest('[hidden]') && !document.querySelector('dialog[open]'))opener.focus({preventScroll:true});
   returnFocus.delete(dialog);
  });
  dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{
   if(event.target!==dialog)return;
   const box=dialog.getBoundingClientRect();
   if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close();
  });
 }
 for(const pass of info.querySelectorAll('.ar-pass')){
  pass.addEventListener('pointermove',event=>{
   if(reduced.matches||event.pointerType==='touch')return;
   const box=pass.getBoundingClientRect();
   if(!box.width||!box.height)return;
   pass.style.setProperty('--ax',((event.clientX-box.left)/box.width*10-5)+'deg');
   pass.style.setProperty('--ay',((event.clientY-box.top)/box.height*-7+3.5)+'deg');
  });
  pass.addEventListener('pointerleave',()=>{pass.style.removeProperty('--ax');pass.style.removeProperty('--ay')});
  pass.addEventListener('click',()=>{
   const person=profiles[pass.dataset.founder];
   find('#ar-founder-name').textContent=person.name;
   const photo=find('[data-founder-photo]');photo.src=person.photo;photo.alt=person.name;
   find('[data-founder-role]').textContent=person.role;
   const paragraphs=person.copy.map(text=>{
    const p=document.createElement('p');
    p.textContent=text;
    return p;
   });
   find('[data-founder-copy]').replaceChildren(...paragraphs);
   const source=find('[data-founder-source]');source.href=person.source;source.textContent=person.link;
   show(founderDialog,pass);
  });
 }
 const orbit = find('.ar-orbit');
 const stage = find('.ar-orbit-stage');
 const gallery = find('.ar-orbit-shell');
 const motionButton = find('.ar-drift-toggle');
 const previous = find('[data-xp-step="-1"]');
 const next = find('[data-xp-step="1"]');
 if (!people.length) {
  gallery.hidden = true;
  motionButton.hidden = true;
  find('.ar-xp-empty').hidden = false;
  return;
 }
 find('[data-credit-count]').textContent = people.length + ' artists';
 const recordTemplate = find('#ar-record-template');
 const creditObject = find('.ar-credit-object');
 const formatCount = new Intl.NumberFormat('en-GB');
 const formatDate = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});

 function mountRecord(host) {
  host.append(recordTemplate.content.cloneNode(true));
  const image = host.querySelector('.ar-disc-img img');
  image.width = 240;
  image.height = 240;
  image.decoding = 'async';
  image.addEventListener('load', () => image.toggleAttribute('data-ready', image.naturalWidth > 0));
  image.addEventListener('error', () => image.removeAttribute('data-ready'));
  return image;
 }
 function portrait(image, person, alt = '') {
  image.parentElement.dataset.initials = person.name.trim().split(/\s+/).slice(0,2).map(word => Array.from(word)[0]).join('').toUpperCase();
  image.alt = alt;
  if (image.getAttribute('src') === person.image) return;
  image.removeAttribute('data-ready');
  if (person.image) image.src = person.image;
  else image.removeAttribute('src');
  image.toggleAttribute('data-ready', image.complete && image.naturalWidth > 0);
 }
 const creditPhoto = mountRecord(creditObject);
 creditPhoto.loading = 'eager';
 creditPhoto.fetchPriority = 'high';

 // All biographies share one grid cell at the readout's actual width. The
 // longest sets its height, so the controls stay still as faces change.
 const readoutBox = find('.ar-exp-readout');
 const sizers = document.createDocumentFragment();
 for (const person of people) {
  const summary = document.createElement('div');
  summary.className = 'ar-xp-summary ar-xp-measure';
  summary.setAttribute('aria-hidden','true');
  const title = document.createElement('h3');
  title.className = 'ar-xp-name';
  title.textContent = person.name;
  const credit = document.createElement('p');
  credit.className = 'ar-xp-role';
  credit.textContent = person.credit || '';
  summary.append(title,credit);
  sizers.append(summary);
  if (person.bio) {
   const bio = document.createElement('p');
   bio.className = 'ar-xp-bio ar-xp-measure';
   bio.setAttribute('aria-hidden','true');
   bio.textContent = person.bio;
   sizers.append(bio);
  }
 }
 readoutBox.append(sizers);

 function profileLink(link, url, label) {
  link.hidden = !url;
  if (url) {
   link.href = url;
   link.setAttribute('aria-label', label);
  } else {
   link.removeAttribute('href');
   link.removeAttribute('aria-label');
  }
 }

 const count = people.length;
 const middle = count === 1 ? 0 : Math.max(1, Math.ceil(12 / count));
 const wrap = index => ((index % count) + count) % count;
 const passes = [];
 let selection = -1;
 for (let pass = 0; pass <= middle * 2; pass++) {
  passes.push(people.map((person, index) => {
   const button = document.createElement('button');
   button.className = 'ar-disc';
   button.type = 'button';
   button.dataset.master = String(index % 6 + 1);
   button.dataset.creditIndex = String(index);
   button.dataset.creditPass = String(pass);
   button.tabIndex = -1;
   if (pass !== middle) button.setAttribute('aria-hidden','true');
   button.setAttribute('aria-label', 'View artist credit for ' + person.name);
   button.setAttribute('aria-haspopup', 'dialog');
   button.setAttribute('aria-controls', creditDialog.id);
   const image = mountRecord(button);
   image.loading = index < 8 || index >= count - 8 ? 'eager' : 'lazy';
   portrait(image, person);
   const label = document.createElement('span');
   label.className = 'ar-disc-name';
   label.textContent = person.name;
   button.append(label);
   button.addEventListener('click', () => inspect(index, button));
   stage.append(button);
   return button;
  }));
 }

 const discs = passes[middle];
 const representatives = discs.slice();
 const inspectButton = find('[data-xp-inspect]');
 function warm(index) {
  for (const pass of passes) pass[index].querySelector('.ar-disc-img img').loading = 'eager';
 }
 function readout(index, visible = representatives[index]) {
  const previousButton = selection < 0 ? null : representatives[selection];
  const focused = previousButton && document.activeElement === previousButton;
  const old = representatives[index];
  if (old !== visible) {
   old.tabIndex = -1;
   old.removeAttribute('aria-current');
   visible.removeAttribute('aria-hidden');
   representatives[index] = visible;
  }
  if (index !== selection && previousButton) {
   previousButton.tabIndex = -1;
   previousButton.removeAttribute('aria-current');
   for (const pass of passes) pass[selection].removeAttribute('data-selected');
  }
  visible.setAttribute('aria-current', 'true');
  visible.tabIndex = 0;
  if (focused && previousButton !== visible) visible.focus({preventScroll:true});
  if (old !== visible) {
   old.setAttribute('aria-hidden','true');
   if (returnFocus.get(creditDialog) === old) returnFocus.set(creditDialog, visible);
  }
  if (index === selection) return;
  selection = index;
  for (let i = index - 2; i <= index + 2; i++) warm(wrap(i));
  for (const pass of passes) pass[index].setAttribute('data-selected','');
  const person = people[index];
  find('[data-xp-name]').textContent = person.name;
  profileLink(find('[data-xp-instagram]'), person.instagram, person.name + ' on Instagram');
  find('[data-xp-credit]').textContent = person.credit || '';
  const bio = find('[data-xp-bio]');
  bio.textContent = person.bio || '';
  bio.hidden = !person.bio;
  const hasAudience = Number.isFinite(person.monthlyListeners);
  find('.ar-audience').setAttribute('aria-hidden', String(!hasAudience));
  find('[data-xp-count]').textContent = hasAudience ? formatCount.format(person.monthlyListeners) : '';
  find('[data-xp-position]').textContent = String(index + 1).padStart(2,'0') + ' / ' + String(people.length).padStart(2,'0');
  previous.disabled = count === 1;
  next.disabled = count === 1;
 }
 function inspect(index, opener) {
  const person = people[index];
  if (!person || creditDialog.open) return;
  setAutomatic(false);
  if (opener.classList.contains('ar-disc')) moveToSlot(Number(opener.dataset.creditPass) * count + index);
  else goTo(index);
  find('#ar-credit-name').textContent = person.name;
  creditObject.dataset.master = discs[index].dataset.master;
  portrait(creditPhoto, person, person.imageAlt || person.name);
  const genre = find('[data-credit-genre]');
  genre.textContent = person.genre || '';
  genre.hidden = !person.genre;
  const role = find('[data-credit-role]');
  role.textContent = person.credit || '';
  role.hidden = !person.credit;
  const bio = find('[data-credit-bio]');
  bio.textContent = person.bio || '';
  bio.hidden = !person.bio;
  const context = find('[data-credit-context]');
  context.textContent = person.detail || '';
  context.hidden = !person.detail || person.detail === person.bio;
  const reach = find('[data-credit-reach]');
  reach.hidden = !Number.isFinite(person.monthlyListeners);
  if (!reach.hidden) {
   const count = reach.querySelector('p');
   count.textContent = formatCount.format(person.monthlyListeners);
   const date = new Date((person.asOf || '') + 'T00:00:00Z');
   if (!Number.isNaN(date.valueOf())) {
    const when = document.createElement('time');
    when.dateTime = person.asOf;
    when.textContent = formatDate.format(date);
    count.append(when);
   }
  }
  profileLink(find('[data-credit-spotify]'), person.spotify, person.name + ' on Spotify');
  profileLink(find('[data-credit-instagram]'), person.instagram, person.name + ' on Instagram');
  show(creditDialog, opener.classList.contains('ar-disc') ? representatives[index] : opener);
 }
 // Populate the readout on a direct link even before a hidden Team page has a layout.
 readout(0);
 inspectButton.addEventListener('click', () => inspect(selection, inspectButton));

 const last = count - 1;
 const limit = () => Math.max(0, orbit.scrollWidth - orbit.clientWidth);
 let lap = 0;
 let stride = 0;
 let command = null;
 let settleTimer = 0;
 let drag = null;
 let offset = 0;

 function slotButton(slot) {
  const pass = Math.max(0, Math.min(passes.length - 1, Math.floor(slot / count)));
  return passes[pass][wrap(slot)];
 }
 function nearestSlot(index) {
  const current = stride ? orbit.scrollLeft / stride : middle * count + selection;
  return index + count * Math.round((current - index) / count);
 }
 // Shift by a complete measured lap. The same physical artist, face, label and
 // neighbours replace one another at identical screen coordinates.
 function relay(force = false) {
  if (!lap || command !== null) return;
  const left = orbit.scrollLeft;
  const max = limit();
  const edge = Math.min(lap * .35, Math.max(orbit.clientWidth, stride * 3));
  if (!force && left > edge && left < max - edge) return;
  const laps = Math.round((middle * lap - left) / lap);
  if (!laps) return;
  const shift = laps * lap;
  if (left + shift < 0 || left + shift > max) return;
  if (drag) drag.left += shift;
  offset += shift;
  orbit.scrollLeft = left + shift;
 }
 function moveToSlot(slot, smooth = true) {
  if (!stride) { readout(wrap(slot)); return; }
  // A long run of arrow presses can target the next pass before native smooth
  // scrolling has finished. Keep the intended target inside the physical track.
  if (slot * stride < 0 || slot * stride > limit()) {
   command = null;
   const before = orbit.scrollLeft;
   relay(true);
   slot += Math.round((orbit.scrollLeft - before) / stride);
   if (slot * stride < 0 || slot * stride > limit()) slot = nearestSlot(wrap(slot));
  }
  command = slot;
  readout(wrap(slot), slotButton(slot));
  const left = slot * stride;
  orbit.scrollTo({left, behavior:smooth && !reduced.matches ? 'smooth' : 'instant'});
  if (Math.abs(orbit.scrollLeft - left) < 1.5) command = null;
 }
 function goTo(index, smooth = true) {
  moveToSlot(nearestSlot(wrap(index)), smooth);
 }
 function settled() {
  clearTimeout(settleTimer);
  if (drag || command !== null || automatic) return;
  relay(true);
  if (stride) {
   const slot = Math.round(orbit.scrollLeft / stride);
   readout(wrap(slot),slotButton(slot));
  }
 }
 function followScroll() {
  if (!stride) return;
  if (command !== null) {
   if (Math.abs(orbit.scrollLeft - command * stride) >= 1.5) return;
   command = null;
  }
  // Leave room on either side of a native swipe. Its ordinary last/first seam
  // is inside a pass; rebase only near a physical endpoint or after settling.
  relay();
  const slot = Math.round(orbit.scrollLeft / stride);
  readout(wrap(slot),slotButton(slot));
  if (!automatic && !('onscrollend' in orbit)) {
   clearTimeout(settleTimer);
   settleTimer = setTimeout(settled,200);
  }
 }
 orbit.addEventListener('scroll', followScroll, {passive:true});
 orbit.addEventListener('scrollend', settled, {passive:true});
 function step(direction) {
  const slot = command ?? nearestSlot(selection);
  moveToSlot(slot + direction);
 }
 for (const button of [previous,next]) {
  button.addEventListener('click', () => {
   setAutomatic(false);
   step(Number(button.dataset.xpStep));
  });
 }
 orbit.addEventListener('keydown', event => {
  const key = event.key;
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(key)) return;
  event.preventDefault();
  if (key === 'Home' || key === 'End') goTo(key === 'Home' ? 0 : last);
  else step(key === 'ArrowRight' ? 1 : -1);
  representatives[selection].focus({preventScroll:true});
 });

 let automatic = !reduced.matches && last > 0;
 let inView = false;
 let hovering = false;
 let frame = 0;
 let previousTime = 0;
 function drift(time) {
  if (previousTime) {
   offset += Math.min(time - previousTime, 60) * 0.028;
   if (lap && offset >= (middle + .5) * lap) offset -= lap;
   if (Math.round(offset) !== Math.round(orbit.scrollLeft)) orbit.scrollLeft = offset;
  }
  previousTime = time;
  frame = requestAnimationFrame(drift);
 }
 function syncDrift() {
  const shouldRun = automatic && inView && !hovering && !document.hidden && !info.closest('[hidden]') && !document.querySelector('dialog[open]') && limit() > 0;
  if (shouldRun && !frame) {
   offset = orbit.scrollLeft;
   previousTime = 0;
   frame = requestAnimationFrame(drift);
  } else if (!shouldRun && frame) {
   cancelAnimationFrame(frame);
   frame = previousTime = 0;
  }
 }
 function setAutomatic(value) {
  automatic = value && last > 0;
  const label = automatic ? 'Pause automatic browsing' : 'Resume automatic browsing';
  motionButton.setAttribute('aria-label', label);
  motionButton.title = label;
  motionButton.toggleAttribute('data-paused', !automatic);
  syncDrift();
 }
 motionButton.hidden = !last;
 setAutomatic(automatic);
 motionButton.addEventListener('click', () => setAutomatic(!automatic));
 gallery.addEventListener('pointerenter', event => {
  if (event.pointerType === 'mouse') { hovering = true; syncDrift(); }
 });
 gallery.addEventListener('pointerleave', () => { hovering = false; syncDrift(); });
 function userInput(event) {
  if (event.target.closest('.ar-drift-toggle')) return;
  // Button repeats build from their pending destination. Genuine scrolling
  // interrupts that command and lets the native viewport drive the readout.
  if (event.target.closest('.ar-orbit') && event.type !== 'keydown') command = null;
  if (automatic) setAutomatic(false);
 }
 gallery.addEventListener('pointerdown', userInput, {capture:true, passive:true});
 gallery.addEventListener('focusin', event => {
  if (event.target.matches(':focus-visible') && automatic) setAutomatic(false);
 });
 gallery.addEventListener('keydown', userInput, {capture:true});
 orbit.addEventListener('wheel', event => {
  if (event.ctrlKey || !limit()) return;
  userInput(event);
  // Let native horizontal gestures retain their inertia. A vertical mouse wheel
  // browses the same row when the pointer is over the discs.
  if (event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  if (!event.cancelable) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? orbit.clientWidth : 1;
  orbit.scrollLeft += event.deltaY * unit;
 }, {passive:false});

 // Touch and trackpads retain native axis locking, inertia and vertical page scrolling.
 // Mouse dragging only translates the native viewport; no synthetic momentum or snapping.
 let blockClick = false;
 orbit.addEventListener('pointerdown', event => {
  if (event.pointerType === 'mouse' && event.button === 0) {
   drag = {id:event.pointerId, x:event.clientX, y:event.clientY, left:orbit.scrollLeft, moved:false};
  }
 });
 orbit.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  if (!drag.moved) {
   if (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(event.clientY - drag.y)) return;
   drag.moved = true;
   orbit.setPointerCapture(event.pointerId);
   orbit.setAttribute('data-dragging', '');
  }
  orbit.scrollLeft = drag.left - dx;
 });
 function releaseDrag(event) {
  if (!drag || drag.id !== event.pointerId) return;
  if (drag.moved) {
   blockClick = true;
   setTimeout(() => { blockClick = false; }, 0);
  }
  drag = null;
  orbit.removeAttribute('data-dragging');
 }
 orbit.addEventListener('pointerup', releaseDrag);
 orbit.addEventListener('pointercancel', releaseDrag);
 orbit.addEventListener('lostpointercapture', releaseDrag);
 orbit.addEventListener('pointerleave', () => { if (drag && !drag.moved) drag = null; });
 orbit.addEventListener('click', event => {
  if (blockClick) { event.preventDefault(); event.stopPropagation(); }
 }, true);

 // Shine follows the pointer on a record's surface without moving its hit area.
 let litFace = null;
 function clearLight() {
  if (!litFace) return;
  litFace.removeAttribute('data-lit');
  litFace.style.removeProperty('--ar-aim-x');
  litFace.style.removeProperty('--ar-aim-y');
  litFace = null;
 }
 function reflect(event) {
  if (reduced.matches || event.pointerType !== 'mouse' || drag?.moved) { clearLight(); return; }
  const face = event.target.closest('.ar-disc,.ar-credit-object');
  if (face !== litFace) clearLight();
  if (!face) return;
  const bounds = face.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  litFace = face;
  face.setAttribute('data-lit','');
  face.style.setProperty('--ar-aim-x', String((event.clientX - bounds.left) / bounds.width * 2 - 1));
  face.style.setProperty('--ar-aim-y', String((event.clientY - bounds.top) / bounds.height * 2 - 1));
 }
 orbit.addEventListener('pointermove', reflect);
 orbit.addEventListener('pointerleave', clearLight);
 orbit.addEventListener('scroll', clearLight, {passive:true});
 creditObject.addEventListener('pointermove', reflect);
 creditObject.addEventListener('pointerleave', clearLight);
 creditDialog.addEventListener('close', clearLight);

 // Promote approaching faces before they cross the visible edge, including long keyboard jumps.
 if ('IntersectionObserver' in window) {
  const near = new IntersectionObserver(entries => {
   for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    warm(Number(entry.target.dataset.creditIndex));
    near.unobserve(entry.target);
   }
  }, {root:orbit, rootMargin:'0px 100%'});
  for (const pass of passes) for (const disc of pass) near.observe(disc);
  new IntersectionObserver(([entry]) => {
   inView = entry.isIntersecting;
   syncDrift();
  }).observe(orbit);
 } else {
  inView = true;
 }
 const reroute = () => requestAnimationFrame(() => { resize(); syncDrift(); });
 window.addEventListener('ar:page', reroute);
 window.addEventListener('hashchange', reroute);
 document.addEventListener('visibilitychange', syncDrift);
 new MutationObserver(syncDrift).observe(document.body, {subtree:true, attributes:true, attributeFilter:['open']});
 reduced.addEventListener('change', () => { if (reduced.matches) setAutomatic(false); });
 let width = 0;
 function resize() {
  if (!orbit.clientWidth || orbit.clientWidth === width) return;
  let measured = 0;
  if (middle) {
   measured = passes[middle][0].getBoundingClientRect().left - passes[middle - 1][0].getBoundingClientRect().left;
   if (measured <= 0) return;
  }
  width = orbit.clientWidth;
  lap = measured;
  stride = lap / count;
  moveToSlot(middle * count + selection, false);
  offset = orbit.scrollLeft;
  syncDrift();
 }
 if ('ResizeObserver' in window) new ResizeObserver(resize).observe(orbit);
 else window.addEventListener('resize', resize);
 resize();
})();
