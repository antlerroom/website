(() => {
  'use strict';
  const catalogue = window.AR;
  if (!catalogue) return;

  const referenceByUrl = new Map();
  const releaseByUrl = new Map();
  for (const release of catalogue.releases || []) {
    const tracks = release.tracks || [];
    for (const track of tracks) {
      if (!track.url) continue;
      releaseByUrl.set(track.url, release);
      referenceByUrl.set(track.url, {title:track.title, artist:track.artist, url:track.url, kind:'track'});
    }
    const single = tracks.length === 1 ? referenceByUrl.get(tracks[0].url) : null;
    releaseByUrl.set(release.url, release);
    referenceByUrl.set(release.url, single || {title:release.title, artist:release.artist, url:release.url, kind:'album'});
  }

  function musicLink(ref, label = ref.text || ref.title) {
    if (ref.kind === 'image') {
      const link = document.createElement('a');
      link.className = 'ar-audio-link';
      link.href = ref.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = label;
      return link;
    }
    const recording = referenceByUrl.get(ref.url);
    if (!recording) return document.createTextNode(label);
    const link = document.createElement('a');
    link.className = 'ar-audio-link';
    link.href = recording.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label;
    const album = recording.kind === 'album';
    const accessibleName = (album ? 'Play release ' : 'Play preview of ') + recording.title;
    link.setAttribute('aria-label', accessibleName);
    link.title = accessibleName;
    link.dataset.arListen = '';
    link.dataset.arTitle = recording.title;
    link.dataset.arArtist = recording.artist;
    link.dataset.arKind = recording.kind;
    return link;
  }

  function renderMusicMentions(container, text, refs = []) {
    const items = new Map();
    const normalize = value => value.replace(/[’‘]/g, "'");
    for (const ref of refs) {
      if ((!referenceByUrl.has(ref.url) && ref.kind !== 'image') || !(ref.text || ref.title)) continue;
      items.set(normalize(ref.text || ref.title), ref);
    }
    container.replaceChildren();
    if (!items.size || !text) {
      container.textContent = text || '';
      return;
    }
    const escaped = [...items.keys()].sort((a,b) => b.length-a.length).map(title =>
      title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll("'", "['’‘]")
    );
    const matches = new RegExp('(?:'+escaped.join('|')+')(?![\\p{L}\\p{N}_])','gu');
    let start = 0;
    for (const match of text.matchAll(matches)) {
      if (/[\p{L}\p{N}_]$/u.test(text.slice(0, match.index))) continue;
      container.append(text.slice(start, match.index), musicLink(items.get(normalize(match[0])), match[0]));
      start = match.index + match[0].length;
    }
    container.append(text.slice(start));
  }
  catalogue.renderMusicMentions = renderMusicMentions;

  const root = document.querySelector('[data-artist-index]');
  const artists = catalogue.artists;
  if (!root || !Array.isArray(artists) || !artists.length) return;
  const field = selector => root.querySelector(selector);
  const list = field('[data-artist-names]');
  const collaboratorList = field('[data-collaborator-names]');
  const collaboratorSection = field('[data-artist-collaborators]');
  const jumpToCollaborators = field('[data-go-collaborators]');
  const dialog = field('#artist-profile-dialog');
  const openButton = field('[data-artist-preview-button]');
  const touch = matchMedia('(pointer: coarse)');
  const buttons = [];
  const profilePlatforms = new Set(['Spotify', 'Apple Music', 'Instagram', 'Bandcamp']);
  let current = -1;
  let returnFocus = null;
  let expandedButton = null;

  function picture(img, artist, imageCredit) {
    img.src = artist.image;
    img.alt = artist.imageAlt || artist.name + ' artist image';
    img.style.objectPosition = artist.imagePosition || '';
    imageCredit.hidden = artist.imageType !== 'artwork';
  }

  function renderLinks(container, links, artistName) {
    container.replaceChildren();
    container.hidden = links.length === 0;
    for (const {label, url} of links) {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = label;
      link.setAttribute('aria-label', artistName + ' on ' + label);
      container.append(link);
    }
  }

  function profileLinks(artist) {
    return [...profilePlatforms].map(label => artist.links.find(link => link.label === label)).filter(Boolean);
  }

  function preview(index) {
    if (index === current) return;
    if (current >= 0) {
      buttons[current].classList.remove('is-current');
      buttons[current].nextElementSibling.hidden = true;
    }
    current = index;
    const artist = artists[index];
    buttons[index].classList.add('is-current');
    buttons[index].nextElementSibling.hidden = false;
    picture(field('[data-artist-preview-photo]'),artist,field('[data-artist-preview-image-credit]'));
    field('[data-artist-preview-name]').textContent = artist.name;
    field('[data-artist-preview-genre]').textContent = artist.role || artist.genre;
    renderMusicMentions(field('[data-artist-preview-bio]'), artist.bio, artist.musicMentions);
    renderLinks(field('[data-artist-preview-links]'), profileLinks(artist), artist.name);
    const stat = artistMetrics(artist)[0];
    const previewStat = field('[data-artist-preview-stat]');
    previewStat.hidden = !stat;
    renderMusicMentions(previewStat, stat ? stat.join(' · ') : '', artist.musicMentions);
    openButton.setAttribute('aria-label','Open '+artist.name+' profile');
    openButton.classList.remove('changed');
    void openButton.offsetWidth;
    openButton.classList.add('changed');
  }

  function artistMetrics(artist) {
    const result = [...(artist.highlights || [])];
    if (Number.isFinite(artist.monthlyListeners)) {
      const thousands = Math.floor(artist.monthlyListeners / 1000);
      result.push([thousands + 'K', 'Spotify monthly listeners']);
    }
    return result;
  }
  function editionType(release) {
    if (release.format) return release.format;
    if (release.url.includes('-ep/')) return 'EP';
    return release.url.includes('-single/') || release.tracks.length === 1 ? 'Single' : 'Album';
  }

  function trackList(records, mainArtist) {
    const list = document.createElement('ul');
    list.className = 'artist-cut-list';
    for (const record of records) {
      const item = document.createElement('li');
      item.append(musicLink(record));
      const credit = record.role || (record.artist !== mainArtist ? record.artist : '');
      if (credit) {
        const role = document.createElement('small');
        role.textContent = credit;
        item.append(role);
      }
      list.append(item);
    }
    return list;
  }

  function renderEdition(release, credits, artist) {
    const whole = credits.find(credit => credit.url === release.url);
    const soloCut = !whole && credits.length === 1;
    const item = document.createElement('li');
    item.className = 'artist-edition';
    const art = document.createElement('img');
    art.src = release.image;
    art.alt = '';
    art.loading = 'lazy';
    const copy = document.createElement('div');
    copy.className = 'artist-edition-copy';
    const type = document.createElement('p');
    type.className = 'artist-edition-type';
    type.textContent = soloCut && release.tracks.length > 1 ? 'Album track' : editionType(release);
    const title = document.createElement('h4');
    title.append(musicLink(soloCut ? credits[0] : release));
    const byline = document.createElement('p');
    byline.className = 'artist-edition-byline';
    if (whole) {
      byline.textContent = whole.role === 'Project credit' ? 'Project credit on the ' + release.artist + ' single' : release.artist;
    } else if (soloCut) {
      byline.append(credits[0].role);
      if (release.tracks.length > 1) byline.append(' · From ', musicLink(release));
    } else {
      byline.textContent = 'Tracks with ' + release.artist;
    }
    copy.append(type, title, byline);

    if (!whole && !soloCut) {
      copy.append(trackList(credits, release.artist));
    } else if (whole && whole.role !== 'Project credit' && release.tracks.length > 1) {
      const details = document.createElement('details');
      details.className = 'artist-edition-tracks';
      const summary = document.createElement('summary');
      summary.textContent = 'Tracklist · ' + release.tracks.length;
      summary.setAttribute('aria-label', 'Tracklist for ' + release.title + ', ' + release.tracks.length + ' tracks');
      details.append(summary, trackList(release.tracks, release.artist));
      copy.append(details);
    }
    if (artist.featuredRelease?.scoreUrl && artist.featuredRelease.url === release.url) {
      const score = document.createElement('a');
      score.className = 'artist-edition-score';
      score.textContent = 'Sheet music';
      score.href = artist.featuredRelease.scoreUrl;
      score.target = '_blank';
      score.rel = 'noopener noreferrer';
      copy.append(score);
    }
    item.append(art, copy);
    return item;
  }

  function populateDiscography(artist) {
    const editions = new Map();
    for (const credit of artist.releaseCredits || []) {
      const release = releaseByUrl.get(credit.url);
      if (!release) continue;
      if (!editions.has(release)) editions.set(release, []);
      editions.get(release).push(credit);
    }
    const list = field('[data-discography-list]');
    list.replaceChildren();
    for (const [release, credits] of editions) list.append(renderEdition(release, credits, artist));
    field('[data-discography]').hidden = editions.size === 0;
    dialog.classList.toggle('has-score', Boolean(artist.featuredRelease?.scoreUrl && editions.size));
  }
  function populate(artist) {
    picture(field('[data-artist-dialog-photo]'),artist,field('[data-artist-dialog-image-credit]'));
    field('#artist-profile-name').textContent = artist.name;
    field('[data-artist-profile-label]').textContent = artist.name;
    field('[data-artist-dialog-genre]').textContent = artist.role || artist.genre;
    renderMusicMentions(field('[data-artist-dialog-bio]'), artist.bio, artist.musicMentions);
    populateDiscography(artist);
    const metric = field('[data-artist-metric]');
    const evidence = artistMetrics(artist);
    metric.hidden = !evidence.length;
    metric.replaceChildren();
    for (const [headline, detail] of evidence) {
      const item = document.createElement('div');
      item.className = 'artist-profile-metric';
      const strong = document.createElement('strong');
      strong.textContent = headline;
      const label = document.createElement('span');
      renderMusicMentions(label, detail, artist.musicMentions);
      item.append(strong,label);
      metric.append(item);
    }
    renderLinks(field('[data-artist-links]'), profileLinks(artist), artist.name);
    renderLinks(field('[data-artist-more-links]'), artist.links.filter(link => !profilePlatforms.has(link.label)), artist.name);
  }
  function open(index,trigger) {
    preview(index);
    returnFocus = trigger;
    populate(artists[index]);
    if (expandedButton) expandedButton.setAttribute('aria-expanded','false');
    expandedButton = buttons[index];
    expandedButton.setAttribute('aria-expanded','true');
    dialog.showModal();
    dialog.scrollTop = 0;
    field('[data-artist-close]').focus({preventScroll:true});
  }
  artists.forEach((artist,i) => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'artist-name-button';
    button.type = 'button';
    button.setAttribute('aria-haspopup','dialog');
    button.setAttribute('aria-expanded','false');
    button.setAttribute('aria-controls',dialog.id);
    const name = document.createElement('span');
    name.textContent = artist.name;
    const tag = document.createElement('span');
    tag.className = 'artist-tag';
    tag.setAttribute('aria-hidden','true');
    const sign = document.createElement('b'); sign.textContent = '+';
    tag.append(artist.role || artist.genre,sign);
    button.append(name,tag);
    button.addEventListener('pointerenter',()=>{if (!touch.matches && !dialog.open) preview(i);});
    // Revealing the row links between a pointer press and release would move the tap target.
    button.addEventListener('focus',()=>{if (!dialog.open && button.matches(':focus-visible')) preview(i);});
    button.addEventListener('click',()=>open(i,button));
    button.addEventListener('keydown',e=>{
      const visible = buttons.filter(item => !item.parentElement.hidden);
      const at = visible.indexOf(button);
      const target = {ArrowDown:visible[Math.min(at+1,visible.length-1)], ArrowUp:visible[Math.max(at-1,0)], Home:visible[0], End:visible.at(-1)}[e.key];
      if (!target) return;
      e.preventDefault(); target.focus();
    });
    const shortcuts = document.createElement('nav');
    shortcuts.className = 'artist-row-links';
    shortcuts.setAttribute('aria-label', 'Music and social profiles for ' + artist.name);
    renderLinks(shortcuts, profileLinks(artist).filter(link => link.label !== 'Bandcamp'), artist.name);
    if (referenceByUrl.has(artist.featuredRelease?.url)) shortcuts.prepend(musicLink(artist.featuredRelease));
    shortcuts.hidden = true;
    row.append(button, shortcuts);
    (artist.group === 'collaborators' ? collaboratorList : list).append(row);
    buttons.push(button);
  });
  jumpToCollaborators.addEventListener('click', () => {
    field('#artist-collaborators-heading').focus();
  });
  openButton.addEventListener('click',()=>open(current,openButton));
  field('[data-artist-close]').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
  });
  dialog.addEventListener('close',()=>{
    if (dialog.open) return;
    expandedButton?.setAttribute('aria-expanded','false');
    expandedButton = null;
    if (document.activeElement === document.body && returnFocus?.getClientRects().length) returnFocus.focus({preventScroll:true});
  });
  window.addEventListener('hashchange',()=>{if (dialog.open) dialog.close();});
  function searchText(value) {
    return String(value).toLowerCase().replaceAll('æ','ae').replaceAll('ø','o').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  }
  field('[data-artist-search]').addEventListener('input', event => {
    const value = searchText(event.target.value.trim());
    let first = -1;
    artists.forEach((artist,i) => {
      const titles = (artist.releaseCredits || []).map(record => record.title);
      const match = searchText([artist.name, ...titles].join(' ')).includes(value);
      buttons[i].parentElement.hidden = !match;
      if (match && first < 0) first = i;
    });
    field('.artist-preview').hidden = first < 0;
    field('[data-artist-empty]').hidden = first >= 0;
    collaboratorSection.hidden = !collaboratorList.querySelector('li:not([hidden])');
    jumpToCollaborators.hidden = collaboratorSection.hidden || !list.querySelector('li:not([hidden])');
    field('#artist-featured-heading').textContent = value ? 'Artist search' : 'Featured artists';
    if (first >= 0 && buttons[current].parentElement.hidden) preview(first);
  });
  preview(0);
})();
