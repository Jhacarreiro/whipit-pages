function track(name,data){try{if(window.loTrack)window.loTrack(name,data||{})}catch(e){}}
/* The page is only rebuilt by a successful run, so a stale warning decided at build time never showed once updates stopped. Decide it when the page is read. */
(function staleWarning(){
  const el=document.querySelector('.updated[data-generated-at]');
  if(!el||el.nextElementSibling?.classList.contains('stale'))return;
  const at=Date.parse(el.dataset.generatedAt);
  const after=Number(el.dataset.staleAfterDays),copy=el.dataset.staleWarn;
  if(!Number.isFinite(at)||!copy||!(after>=0))return;
  const day=86400000,elapsed=Date.now()-at;
  if(elapsed<after*day)return;
  const warn=document.createElement('div');
  warn.className='notice stale';
  warn.textContent=copy.replace('{n}',Math.floor(elapsed/day));
  el.after(warn);
})();
const body=document.body, country=body.dataset.country||'PT', locale=body.dataset.locale||'pt-PT', base=body.dataset.basePath||'https://offers.gallivanter.biz', lidlDomain=body.dataset.lidlDomain||'https://www.lidl.pt';
const UI = JSON.parse(document.getElementById('lidl-ui')?.textContent || '{}');
const byId = id => document.getElementById(id);
const grid = byId('grid'), q = byId('q'), brand = byId('brand'), order = byId('order');
const cards = [...document.querySelectorAll('[data-card]')];
const retailers = [...document.querySelectorAll('[data-retailer-toggle]')];
const categories = [...document.querySelectorAll('[data-category-choice]')];
const periods = [...document.querySelectorAll('[data-period]')];
const shops = new Set(retailers.map(button => button.dataset.retailerToggle));
const storeKey = 'limitedOffersShops' + country, savedKey = 'limitedOffersSaved' + country;
let saved = new Set(), savedOnly = false, category = '', period = 'all', limit = 12, featured, selectedOffer;
function readSet(storage, key) {
  const values = JSON.parse(storage.getItem(key) || '[]');
  return new Set(Array.isArray(values) ? values : []);
}
function persist(storage, key, values) {
  try { window[storage].setItem(key, JSON.stringify([...values])); } catch {}
}
function savedProduct(value) {
  // Old ALDI bookmarks include the campaign fragment. Keep detail links intact.
  return String(value).match(/\/p\/([a-f0-9]{20})\/?(?:[?#]|$)/)?.[1] || value;
}
function offerKey(card) { return card.dataset.productKey || savedProduct(card.querySelector('.card-title').getAttribute('href')); }
function allowedByMode(status, mode) {
  if (mode === 'fresh') return status === 'now' || status === 'lastcall';
  if (mode === 'upcoming') return status === 'future';
  return mode === 'all' || status === mode;
}
function priceOf(card) {
  return card.dataset.price?.trim() && Number.isFinite(Number(card.dataset.price)) ? Number(card.dataset.price) : Infinity;
}
function setPressed(button, on) { button.setAttribute('aria-pressed', String(on)); }
function present(prefix, card) {
  const photo = byId(prefix+'-image'), source = card.querySelector('.offer-photo img');
  photo.src = source.src;
  photo.alt = source.alt;
  byId(prefix+'-meta').replaceChildren(...[...card.querySelector('.offer-meta').childNodes].map(node => node.cloneNode(true)));
  byId(prefix+'-title').textContent = card.dataset.productTitle;
  byId(prefix+'-price').textContent = card.dataset.productPrice;
}
const preferredKey = 'limitedOffersPreferred' + country;
const branchPicker = byId('preferred');
const catalogueStamp = document.querySelector('.updated[data-generated-at]')?.dataset;
const dateFormat = new Intl.DateTimeFormat(locale,{timeZone:'UTC',day:'2-digit',month:'2-digit'});
const timeFormat = new Intl.DateTimeFormat(locale,{timeZone:body.dataset.timezone,dateStyle:'short',timeStyle:'short'});
const marketDate = new Intl.DateTimeFormat('sv-SE',{timeZone:body.dataset.timezone});
let preferred;
try { preferred=JSON.parse(localStorage.getItem(preferredKey)); } catch {}
function branchLabel(store) {
  return [store?.retailer, store?.city, store?.street].filter(Boolean).join(' · ');
}
function showPreference() {
  if (!branchPicker) return;
  byId('preferred-name').textContent=preferred ? UI.preferred_store+' · '+branchLabel(preferred) : UI.choose_store;
  byId('forget-store').hidden=!preferred;
}
function chooseBranch(store) {
  preferred=store && {id:String(store.id),retailer:store.retailer,city:store.city,street:store.street};
  try { localStorage.setItem(preferredKey,JSON.stringify(preferred)); } catch {}
  showPreference();
  branchPicker.open=false;
  branchPicker.querySelector('summary').focus();
  renderCatalogue();
}
function matchesBranch(store, term) {
  return fold([store.retailer,store.city,store.street,store.zip].join(' ')).includes(term);
}
if (branchPicker) {
  showPreference();
  byId('forget-store').onclick=() => chooseBranch(null);
  const input=byId('preferred-query'), options=byId('preferred-options');
  input.addEventListener('input', async () => {
    const term=fold(input.value);
    options.replaceChildren();
    if (term.length<2) return;
    let stores;
    try { stores=await loadStores(); }
    catch { if (fold(input.value)===term) options.textContent=UI.stores_unavailable; return; }
    if (fold(input.value)!==term) return;
    const matches=stores.filter(store => matchesBranch(store,term)).slice(0,8);
    options.replaceChildren();
    if (!matches.length) options.textContent=UI.no_stores;
    for (const store of matches) {
      const button=document.createElement('button');
      button.type='button';
      button.textContent=branchLabel(store);
      button.onclick=() => chooseBranch(store);
      options.append(button);
    }
  });
}
function dateRange(data) {
  if (!data.validThrough) return UI.date_missing;
  const start=dateFormat.format(new Date(data.date));
  const end=dateFormat.format(new Date(data.validThrough));
  const range=data.end ? start+' – '+end : start+' · '+UI.date_estimated+' '+end;
  if (data.status!=='past') return range;
  return data.end ? UI.date_expired+' · '+range : UI.past_estimate+' · '+start+' – '+end;
}
function describeCard(card) {
  const data=card.dataset, evidence=card.querySelector('.tile-evidence');
  if (!evidence) return;
  card.querySelector('.tile-date').textContent=dateRange(data);
  card.querySelector('.tile-location').textContent=preferred?.retailer===data.retailer ? branchLabel(preferred) : '';
  const stamp=Date.parse(catalogueStamp?.generatedAt);
  const stale=Date.now()-stamp >= Number(catalogueStamp?.staleAfterDays)*86400000;
  evidence.classList.toggle('stale-data',stale);
  const when=Number.isFinite(stamp) ? timeFormat.format(stamp) : UI.unavailable_time;
  const expired=data.end ? UI.expiry_note : UI.past_estimate_note;
  const note=data.status==='past' ? expired : data.retailer==='ALDI' ? UI.leaflet_only : UI.stock_unchecked;
  evidence.textContent=[note,(stale ? UI.stale_short : UI.catalogue_time)+' '+when].join(' · ');
}
function searchContext() {
  const mode=periods.find(b => b.dataset.period===period)?.textContent;
  return [country, q.value.trim(), brand.value, category, ...shops, mode, savedOnly && UI.saved,
          branchLabel(preferred) || UI.no_branch].filter(Boolean).join(' · ');
}
function canonical(value) {
  return Object.keys(UI.aliases || {}).find(name =>
    UI.aliases[name].some(v => fold(v)===fold(value))) || value;
}
function searchRule() {
  const term=q.value.trim();
  if (term) return ['keyword',term];
  if (brand.value) return ['brand',brand.value];
  return category ? ['category',category] : ['keyword',''];
}
function rulesText(type,value) {
  const term=fold(value);
  if (!term) return UI.match_required;
  const names=new Set();
  let aliasNote='';
  if (type==='brand' || type==='keyword') {
    const key=fold(canonical(value));
    for (const [name,aliases] of Object.entries(UI.aliases || {})) {
      if (aliases.length && fold(name)===key) {
        aliasNote=UI.alias_scope+' ('+[name,...aliases].join(', ')+')';
      }
    }
  }
  const today=marketDate.format(new Date());
  let count=0;
  for (const {dataset:d} of cards) {
    if (['past','unknown'].includes(campaignStatus(d,today))) continue;
    const brands=d.brands ? JSON.parse(d.brands) : [d.brand];
    const hit=type==='brand' ? brands.some(b => fold(b)===term) :
      type==='category' ? fold(d.category).includes(term) :
      type==='product' ? [d.productKey,d.offerId,d.articleCode].some(v => fold(v)===term) :
      fold(d.search).includes(term);
    if (!hit) continue;
    count++;
    if (type==='brand' || type==='keyword') names.add(brands.join(' / '));
  }
  const included=[...names].slice(0,6).join(', ')+(names.size>6 ? '…' : '');
  return ['«'+value+'»',aliasNote,included && UI.matching_brands+' ('+included+')',
          count ? UI.matches_now+' '+count : UI.no_eligible].filter(Boolean).join(' · ');
}
function campaignStatus(data, today) {
  if (!('validThrough' in data)) return data.status;
  if (!data.validThrough) return 'unknown';
  if (data.validThrough < today) return 'past';
  if (data.date > today) return 'future';
  if (data.end) return data.end===today ? 'lastcall' : 'now';
  return Date.parse(today)-Date.parse(data.date)>=2*86400000 ? 'lastcall' : 'now';
}
function renderCatalogue() {
  if (!grid) return;
  const term = fold(q.value.trim());
  retailers.forEach(button => {
    const on = shops.has(button.dataset.retailerToggle);
    setPressed(button,on);
    button.setAttribute('aria-disabled', String(on && shops.size === 1));
  });
  categories.forEach(b => setPressed(b, b.dataset.categoryChoice === category));
  periods.forEach(b => setPressed(b, b.dataset.period === period));
  setPressed(byId('saved'), savedOnly);
  const today=marketDate.format(new Date());
  const rows = cards.filter(card => {
    card.hidden = true;
    const data = card.dataset;
    data.status=campaignStatus(data,today);
    return shops.has(data.retailer) && allowedByMode(data.status,period) &&
      (!term || fold(data.search).includes(term)) && (!brand.value || (data.brands ? JSON.parse(data.brands).includes(brand.value) : data.brand === brand.value)) &&
      (!category || data.category === category) && (!savedOnly || saved.has(offerKey(card)));
  });
  const rank = {now:0,lastcall:1,future:2,past:3,unknown:4};
  rows.sort((a,b) => {
    const ad = a.dataset, bd = b.dataset;
    const dateOrder = (ad.date || '').localeCompare(bd.date || '');
    return (order.value === 'price' && (priceOf(a)-priceOf(b))) ||
       ((rank[ad.status] ?? 9) - (rank[bd.status] ?? 9)) ||
       (ad.status === 'future' ? dateOrder : -dateOrder) || ad.title.localeCompare(bd.title,locale);
  });
  rows.slice(0,limit).forEach(card => {describeCard(card); card.hidden=false; grid.appendChild(card);});
  byId('count').textContent = rows.length;
  byId('empty').hidden = rows.length > 0;
  if (!rows.length && byId('empty-rule')) {
    const [type,value]=searchRule();
    byId('empty-context').textContent=searchContext();
    byId('empty-rule').textContent=value ? rulesText(type,value)+' · '+UI.rule_scope : UI.match_required;
  }
  byId('show-more').hidden = rows.length <= limit;
  const candidates = rows.filter(card => ['now','lastcall','future'].includes(card.dataset.status));
  featured = !category && !term && !brand.value && !savedOnly && period==='all' && order.value==='all' &&
    (candidates.find(card => card.dataset.brand==='PARKSIDE') || candidates[0]);
  byId('feature').hidden = !featured;
  if (featured) {
    present('feature',featured);
    byId('feature-category').textContent = UI.explore+' · '+featured.dataset.category;
  }
}
function refreshCatalogue() { limit=12;renderCatalogue(); }
function resetFilters() {
  q.value='';brand.value='';order.value='all';category='';period='all';savedOnly=false;
  retailers.forEach(button => shops.add(button.dataset.retailerToggle));
  persist('sessionStorage',storeKey,shops);
  refreshCatalogue();
}
function setBookmark(card, button) {
  const on = saved.has(offerKey(card));
  setPressed(button,on);
  button.setAttribute('aria-label',(on ? UI.unsave : UI.save)+' · '+card.dataset.productTitle);
}
function restoreCatalogue() {
  try {
    saved=new Set([...readSet(localStorage,savedKey)].map(savedProduct));
    const restored=readSet(sessionStorage,storeKey);
    if ([...shops].some(shop => restored.has(shop))) for (const shop of shops) if (!restored.has(shop)) shops.delete(shop);
  } catch {}
  const params=new URLSearchParams(location.search);
  const requestedBrand=params.get('brand'), requestedCategory=params.get('cat');
  const matchingBrand=[...brand.options].find(o => requestedBrand && fold(o.value)===fold(canonical(requestedBrand)));
  const matchingCategory=categories.find(b => requestedCategory && fold(b.dataset.categoryChoice)===fold(requestedCategory));
  if (matchingBrand) brand.value=matchingBrand.value;
  if (matchingCategory) category=matchingCategory.dataset.categoryChoice;
  q.value=params.get('q') || (!matchingBrand && requestedBrand) || (!matchingCategory && requestedCategory) || '';
  const sort=params.get('sort');
  if (sort==='price') order.value='price';
  else if (periods.some(b => b.dataset.period===sort)) period=sort;
  if (q.value || requestedBrand || requestedCategory) retailers.forEach(b => shops.add(b.dataset.retailerToggle));
  const previous=history.state?.catalogue;
  if (previous?.country===country) {
    q.value=previous.term;
    brand.value=previous.brand;
    order.value=previous.order;
    category=categories.some(b => b.dataset.categoryChoice===previous.category) ? previous.category : '';
    period=previous.period;
    savedOnly=previous.savedOnly;
    const active=retailers.map(b => b.dataset.retailerToggle).filter(r => previous.shops.includes(r));
    if (active.length) {shops.clear();active.forEach(r => shops.add(r));}
  }
  function rememberFilters() {
    const catalogue={country,term:q.value,brand:brand.value,order:order.value,category,period,savedOnly,shops:[...shops]};
    try { history.replaceState({...history.state,catalogue},''); } catch {}
  }
  window.addEventListener('pagehide',rememberFilters);
  for (const control of [q,brand,order]) control.addEventListener('change',rememberFilters);
  byId('offer-permalink')?.addEventListener('click',rememberFilters);
  window.addEventListener('pageshow', event => { if (event.persisted) renderCatalogue(); });
  cards.forEach(card => {
    const button=card.querySelector('[data-save]');
    setBookmark(card,button);
    button.addEventListener('click', () => {
      const key=offerKey(card);
      if (saved.has(key)) saved.delete(key); else saved.add(key);
      persist('localStorage',savedKey,saved);
      for (const other of cards) if (offerKey(other)===key) setBookmark(other,other.querySelector('[data-save]'));
      if (savedOnly) renderCatalogue();
    });
    card.querySelectorAll('[data-open-offer]').forEach(link => link.addEventListener('click',event => {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openOffer(card);
    }));
  });
  retailers.forEach(button => button.addEventListener('click', () => {
    const shop=button.dataset.retailerToggle;
    if (shops.has(shop)) {if (shops.size===1) return; shops.delete(shop);} else shops.add(shop);
    persist('sessionStorage',storeKey,shops);refreshCatalogue();
  }));
  categories.forEach(b => b.addEventListener('click', () => {category=b.dataset.categoryChoice;refreshCatalogue();}));
  periods.forEach(b => b.addEventListener('click', () => {period=b.dataset.period;refreshCatalogue();}));
  byId('saved').addEventListener('click', () => {savedOnly=!savedOnly;refreshCatalogue();});
  byId('reset-filters').addEventListener('click',resetFilters);
  byId('show-more').addEventListener('click', () => {limit+=12;renderCatalogue();});
  byId('feature-category').addEventListener('click', () => {category=featured.dataset.category;refreshCatalogue();byId('catalogue').scrollIntoView();});
  [q,brand,order].forEach(control => control.addEventListener('input',refreshCatalogue));
  renderCatalogue();
}
if (grid && grid.querySelector) restoreCatalogue();
const offerDialog=byId('offer-detail');
let historyRequest;
async function openOffer(card) {
  selectedOffer=card;
  card.dataset.status=campaignStatus(card.dataset,marketDate.format(new Date()));
  describeCard(card);
  present('offer',card);
  byId('offer-date').textContent=card.querySelector('.tile-date').textContent;
  const data=card.dataset;
  byId('offer-availability').hidden=!canCheckStock(data);
  const stockNote=byId('offer-stock-note');
  stockNote.hidden=false;
  stockNote.textContent=[card.querySelector('.tile-location')?.textContent,
    card.querySelector('.tile-evidence')?.textContent,
    data.retailer==='LIDL' && data.status!=='past' && (canCheckStock(data) ? UI.alert_stock_note : UI.no_id)
  ].filter(Boolean).join(' · ');
  byId('offer-store').href=data.productUrl;
  byId('offer-store').textContent=data.retailer==='ALDI' ? UI.leaflet_link : UI.store_link;
  const detail=card.querySelector('.card-title').href;
  byId('offer-permalink').href=detail;
  const history=byId('offer-history'), list=history.querySelector('ul');
  history.hidden=true;
  list.replaceChildren();
  historyRequest?.abort();
  const request=new AbortController();
  historyRequest=request;
  showDialog(offerDialog);
  try {
    const response=await fetch(detail,{signal:request.signal});
    if (!response.ok) return;
    const doc=new DOMParser().parseFromString(await response.text(),'text/html');
    if (request.signal.aborted || !offerDialog.open) return;
    for (const row of doc.querySelectorAll('.price-history li')) {
      const li=document.createElement('li');
      li.textContent=[...row.children].map(item => item.textContent).join(' · ');
      list.appendChild(li);
    }
    history.hidden=!list.children.length;
  } catch {}
}
bindDialog(offerDialog,'[data-close-offer]',() => historyRequest?.abort());
byId('offer-availability')?.addEventListener('click', () => {offerDialog.close();openAvailability(selectedOffer);});
const modal=document.getElementById('shops-modal'), list=document.getElementById('shops-list'), statusBox=document.getElementById('shops-status'), sourceNote=document.getElementById('shops-source-note')||document.querySelector('.shops-source-note'), storeSearch=document.getElementById('store-search'), useLocation=document.getElementById('use-location'), productBox=document.getElementById('availability-product'), productLink=document.getElementById('availability-product-link');
let storesRequest, userPos, currentProduct, availabilityAbort, availabilityTimer;
const availabilityApi = 'https://webhook.gallivanter.biz/api/lidl/availability';

function bindDialog(dialog, closeSelector, onClose) {
  if (!dialog) return;
  dialog.querySelectorAll(closeSelector).forEach(button => button.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (!document.querySelector('dialog[open]')) document.body.classList.remove('modal-open');
    if (onClose) onClose();
  });
}

function showDialog(dialog) {
  dialog.showModal();
  document.body.classList.add('modal-open');
}

function cancelSearch() {
  clearTimeout(availabilityTimer);
  availabilityAbort?.abort();
}

function canCheckStock(data) {
  return data.retailer==='LIDL' && !['past','unknown'].includes(campaignStatus(data,marketDate.format(new Date()))) &&
    Boolean(data.availabilityId) && (country!=='PL' || /^[0-9]{12}$/.test(data.availabilityId));
}
function openAvailability(card) {
  if (!canCheckStock(card.dataset)) return;
  track('availability_open',{retailer:card.dataset.retailer});
  cancelSearch();
  currentProduct = card.dataset;
  userPos = null;
  storeSearch.value = '';
  list.replaceChildren();
  sourceNote.textContent = UI.note;
  productLink.href = currentProduct.productUrl || lidlDomain;
  productBox.innerHTML = `<a class="availability-product-card" href="${escapeAttr(productLink.href)}" target="_blank" rel="nofollow noopener"><div>
    <strong>${escapeHtml(currentProduct.productBrand)}</strong><h3>${escapeHtml(currentProduct.productTitle)}</h3>
    <p>${escapeHtml(currentProduct.productPrice)} · ${escapeHtml(currentProduct.productDateLabel)}</p>
    ${currentProduct.globalAvailabilityText ? `<p class="global-availability-text">${escapeHtml(currentProduct.globalAvailabilityText)}</p>` : ''}
  </div></a>`;
  statusBox.textContent = currentProduct.age === 'future' ? UI.future_intro :
    UI.modal;
  showDialog(modal);
  if (preferred?.retailer===currentProduct.retailer) {
    storeSearch.value=preferred.street || preferred.city || '';
    verifyStores(startSearch(),preferred.id);
  }
}

document.querySelectorAll('[data-availability]').forEach(button => button.addEventListener('click', () => {
  const card = button.closest('[data-card]');
  openAvailability(card);
}));
bindDialog(modal, '[data-close-shops]', cancelSearch);

function loadStores() {
  if (!storesRequest) {
    storesRequest = fetch(`${base}/data/stores.json`, {cache:'no-cache'}).then(async response => {
      if (!response.ok) throw new Error('stores unavailable');
      const data = await response.json();
      if (data.country && data.country!==country || !Array.isArray(data.stores)) throw new Error('invalid store list');
      return data.stores;
    }).catch(error => {
      storesRequest = null;
      throw error;
    });
  }
  return storesRequest;
}

function fold(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replaceAll('ł', 'l').trim().replace(/\s+/g,' ');
}

function km(a,b,c,d) {
  const radians = x => x * Math.PI / 180;
  const arc = Math.sin(radians(c-a)/2)**2 + Math.cos(radians(a))*Math.cos(radians(c))*Math.sin(radians(d-b)/2)**2;
  return 12742*Math.asin(Math.sqrt(Math.min(1,arc)));
}
function hoursFor(store, timeZone) {
  const items = store.opening_hours?.items;
  if (!Array.isArray(items)) return null;
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone}).format(new Date());
  const exact = items.find(item => item?.date === today);
  if (exact) return {item:exact, from:today, exact:true};
  const weekday = date => new Date(`${date}T00:00:00Z`).getUTCDay();
  const sameDay = weekday(today);
  const fallback = items.filter(item => item?.date && item.date < today && weekday(item.date) === sameDay)
    .sort((a,b) => b.date.localeCompare(a.date))[0];
  return fallback ? {item:fallback, from:fallback.date, exact:false} : null;
}

function formatRanges(item) {
  const ranges = item.timeRanges;
  if (!Array.isArray(ranges) || ranges.some(r => typeof r?.from!=='string' || typeof r?.to!=='string')) return UI.hours_unknown;
  return ranges.length ? ranges.map(r => `${(r.from || '').slice(11,16)}–${(r.to || '').slice(11,16)}`).join(', ') : UI.closed;
}

function storeCard(store, result) {
  const aldi = store.retailer === 'ALDI';
  const retailer = aldi ? 'ALDI' : 'Lidl';
  const origin = aldi ? 'https://www.aldi.pt' : lidlDomain;
  let official = origin;
  try {
    const url = new URL(store.official_url);
    if (url.origin === origin && !url.username && !url.password) official = url.href;
  } catch {}
  const distance = Number.isFinite(store.distance) ? `<span>${store.distance.toFixed(store.distance < 10 ? 1 : 0)} km</span>` : '';
  const hours = hoursFor(store, body.dataset.timezone);
  const seen = Date.parse(store.hours_fetched_at);
  const known = Number.isFinite(seen) && seen <= Date.now();
  const uncertain = hours && (!hours.exact || store.hours_uncertain || !known);
  const hoursText = !hours || !known ? UI.hours_unknown :
    (uncertain ? UI.hours_uncertain+' · ' : '') + formatRanges(hours.item);
  const from = hours && known ? ' · '+UI.hours_seen+' '+new Date(seen).toLocaleString(locale,
    {timeZone:body.dataset.timezone,dateStyle:'short',timeStyle:'short'})+
    (!hours.exact ? ' ('+UI.hours_from+' '+hours.from+')' : '') : '';
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${store.latitude},${store.longitude}`)}`;
  const mapsLink = hasCoordinates(store) ? `<a href="${mapsUrl}" target="_blank" rel="nofollow noopener">Maps</a>` : '';
  return `<article class="store-card availability ${escapeAttr(result.class)}">
    <div><h3>${escapeHtml(store.city || retailer)}</h3><p>${escapeHtml(store.street)}</p>
    <div class="store-meta">${distance}<span>${escapeHtml(hoursText + from)}</span></div></div>
    <div class="store-stock"><b>${escapeHtml(result.bars)}</b><span>${escapeHtml(result.label)}</span></div>
    <div class="store-actions">${mapsLink}<a href="${escapeAttr(official)}" target="_blank" rel="nofollow noopener">${retailer}</a></div>
  </article>`;
}

function hasCoordinates(store) {
  return [store.latitude, store.longitude].every(n => n != null && String(n).trim() && Number.isFinite(Number(n)));
}

function candidateStores(stores, term) {
  const retailer = currentProduct.retailer || 'LIDL';
  let rows = stores.filter(s => (s.retailer || 'LIDL') === retailer &&
    matchesBranch(s,term));
  if (userPos) {
    rows = rows.filter(hasCoordinates).map(s => ({...s, distance: km(userPos.lat, userPos.lon, s.latitude, s.longitude)}));
  }
  rows.sort((a,b) => (userPos ? a.distance - b.distance : 0) ||
    (b.stock_score || 0) - (a.stock_score || 0) || (a.city || '').localeCompare(b.city || '', locale));
  return rows.slice(0,5);
}

async function fetchAvailability(stores, signal) {
  const response = await fetch(availabilityApi, {
    method:'POST', signal, cache:'no-cache', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({country, product_code:currentProduct.availabilityId, store_ids:stores.map(s => s.id)})
  });
  if (!response.ok) throw new Error('availability unavailable');
  const data = await response.json();
  if (data.country!==country || String(data.product_code)!==currentProduct.availabilityId) return new Map();
  return new Map(data.stores.map(row => [String(row.store_id), row]));
}

function stockEvidence(row) {
  const unknown={bars:'▱▱▱', label:UI.no_info, class:'unknown'};
  const at=Date.parse(row?.cached_at), age=Date.now()-at;
  if (!Number.isFinite(at) || age<0 || !['live','cache_store_not_live','cache_after_unknown'].includes(row.source)) return unknown;
  const when=timeFormat.format(at);
  if (age>=12*3600000) return {...unknown,label:UI.stock_expired+' · '+when};
  if (!['available','low','no'].includes(row.class)) return unknown;
  const live=row.source==='live';
  return {bars:live ? row.bars : '—',class:live ? row.class : 'unknown',
    label:[live ? UI.stock_live : UI.stock_cached,when,row.label].join(' · ')};
}
async function verifyStores(signal,preferredId) {
  const term = fold(storeSearch.value.trim());
  if (!preferredId && !userPos && term.length < 2) {
    statusBox.textContent = UI.type_two;
    return;
  }
  let stores;
  try {
    stores = await loadStores();
  } catch {
    if (!signal.aborted && modal.open) statusBox.textContent = UI.stores_unavailable;
    return;
  }
  if (signal.aborted || !modal.open) return;
  const rows = preferredId ? stores.filter(s => s.retailer===currentProduct.retailer && String(s.id)===preferredId).slice(0,1)
    : candidateStores(stores,term);
  if (!rows.length) {
    statusBox.textContent = stores.length ? UI.no_stores : UI.stores_unavailable;
    return;
  }
  const render = getResult => { list.innerHTML = rows.map(s => storeCard(s, getResult(s))).join(''); };
  if (!canCheckStock(currentProduct)) {
    render(() => stockEvidence(null));
    statusBox.textContent = UI.no_id;
    return;
  }
  render(() => ({bars:'…', label:UI.checking, class:'loading'}));
  statusBox.textContent = UI.checking;
  try {
    const results = await fetchAvailability(rows, signal);
    if (signal.aborted || !modal.open) return;
    const evidence=s => stockEvidence(results.get(String(s.id)));
    function refreshEvidence() {
      if (signal.aborted || !modal.open) return;
      render(evidence);
      statusBox.textContent = rows.some(s => evidence(s).class !== 'unknown') ? UI.done : UI.no_info;
      const now=Date.now();
      const expiries=rows.map(s => Date.parse(results.get(String(s.id))?.cached_at)+12*3600000)
        .filter(time => time>now && time<=now+12*3600000);
      if (expiries.length) availabilityTimer=setTimeout(refreshEvidence,Math.min(...expiries)-now+1);
    }
    refreshEvidence();
  } catch {
    if (signal.aborted || !modal.open) return;
    render(() => stockEvidence(null));
    statusBox.textContent = UI.api_failed;
  }
}

function startSearch() {
  cancelSearch();
  availabilityAbort = new AbortController();
  list.replaceChildren();
  return availabilityAbort.signal;
}

storeSearch?.addEventListener('input', () => {
  const signal = startSearch();
  availabilityTimer = setTimeout(() => verifyStores(signal), 350);
});
useLocation?.addEventListener('click', () => {
  const signal = startSearch();
  if (!window.isSecureContext || !navigator.geolocation) {
    statusBox.textContent = UI.geo_unavailable;
    return;
  }
  statusBox.textContent = UI.geo_asking;
  navigator.geolocation.getCurrentPosition(pos => {
    if (signal.aborted || !modal.open) return;
    userPos = {lat:pos.coords.latitude, lon:pos.coords.longitude};
    verifyStores(signal);
  }, error => {
    if (!signal.aborted && modal.open) statusBox.textContent = error.code === 1 ? UI.geo_denied : UI.geo_failed;
  }, {enableHighAccuracy:false, timeout:15000, maximumAge:300000});
});
function escapeHtml(s){return String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}function escapeAttr(s){return escapeHtml(s).replace(/'/g,'&#39;')}


/* Limited Offers alerts UI — zero LLM */
(function(){
  const $=id=>document.getElementById(id);
  const modal=$('alerts-modal'), status=$('alerts-status'), auth=$('alerts-auth'), app=$('alerts-app');
  if(!modal||!status) return;
  const tokenKey='limitedOffersAlertToken';
  const token=()=>localStorage.getItem(tokenKey)||'';
  const setStatus=t=>{status.textContent=t};
  const saveButton = $('alerts-create');
  const alertList = $('alerts-list');
  const alertEmpty = $('alerts-empty');
  async function call(payload,authz=true){
    const headers={'Content-Type':'application/json'};
    if(authz&&token()) headers.Authorization='Bearer '+token();
    const res=await fetch(availabilityApi,{method:'POST',cache:'no-cache',headers,body:JSON.stringify({...payload,country})});
    const data=await res.json().catch(()=>({ok:false,error:UI.alert_error}));
    if (!res.ok || data.ok === false) {
      const problems = {
        'invalid email': UI.invalid_email,
        'invalid phone': UI.invalid_phone,
        'invalid code': UI.invalid_code,
        'too many alerts, switch one off first': UI.alert_limit
      };
      const message = problems[data.error] || (res.status===429 && UI.retry_later);
      throw Object.assign(new Error(message || UI.alert_error), {status:res.status});
    }
    return data;
  }
  const matchType = $('alerts-type');
  const matchFields = {
    keyword: $('alerts-value'),
    brand: $('alerts-brand'),
    category: $('alerts-category'),
    product: $('alerts-product')
  };
  const matchLabels = {keyword: UI.keyword, brand: UI.brand_option, category: UI.category_option, product: UI.alert_product_reference};
  function updatePreview() {
    const preview=$('alert-preview');
    if (!preview) return;
    const rule=currentAlert();
    preview.hidden=!rule.match_value;
    $('preview-rule').textContent=rulesText(rule.match_type,rule.match_value);
    $('preview-context').textContent=UI.search_filters+' · '+searchContext();
  }
  for (const field of Object.values(matchFields)) field.addEventListener('input',updatePreview);
  function syncMatchField() {
    const selected = matchType.value;
    for (const [type, field] of Object.entries(matchFields)) {
      field.hidden = field.disabled = type !== selected;
    }
    const label = $('alerts-match-label');
    label.htmlFor = matchFields[selected].id;
    label.textContent = matchLabels[selected];
    updatePreview();
  }
  function prepareAlert(type, value, label = '') {
    matchType.value = type;
    for (const field of Object.values(matchFields)) field.value = '';
    matchFields[type].value = value;
    $('alerts-label').value = label;
    syncMatchField();
  }
  matchType.addEventListener('change', syncMatchField);
  function currentAlert() {
    return {
      match_type: matchType.value,
      match_value: matchFields[matchType.value].value.trim(),
      label: $('alerts-label').value.trim()
    };
  }
  function validAlert(){
    const a=currentAlert();
    if(!a.match_value){setStatus(UI.match_required);return null}
    return a;
  }
  function open(){showDialog(modal);refresh().catch(e => setStatus(e.message))}
  bindDialog(modal, '[data-close-alerts]');
  function openSearchAlert() {
    prepareAlert(...searchRule());
    open();
  }
  $('alerts-open')?.addEventListener('click',openSearchAlert);
  $('empty-alert')?.addEventListener('click',openSearchAlert);
  async function refresh(){
    const session = token();
    auth.hidden = Boolean(session);
    app.hidden = saveButton.hidden = !session;
    alertList.replaceChildren();
    alertEmpty.hidden = true;
    if (!session) {
      setStatus(UI.confirm_contact);
      return false;
    }
    setStatus('');
    try {
      const data = await call({alerts_action:'list'});
      if (session !== token()) return false;
      renderList(data.alerts || []);
      return true;
    } catch (error) {
      if (session !== token()) return false;
      if (error.status === 401) {
        localStorage.removeItem(tokenKey);
        auth.hidden = false;
        app.hidden = saveButton.hidden = true;
        setStatus(UI.expired_session);
      } else {
        setStatus(UI.load_failed);
      }
      return false;
    }
  }
  function bindAction(button, action) {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try { await action(); }
      catch (error) { setStatus(error.message); }
      finally { button.disabled = false; }
    });
  }

  function renderList(alerts) {
    const active = alerts.filter(a => a.enabled !== 0 && (a.country || 'PT') === country);
    const channels = {email: 'Email', whatsapp: 'WhatsApp'};
    alertEmpty.hidden = Boolean(active.length);
    alertList.innerHTML = active.map(alert => {
      const id = escapeAttr(alert.id);
      return `<li class="alert-item">
        <div><strong id="alert-entry-${id}">${escapeHtml(alert.label || alert.match_value)}</strong><span>${escapeHtml(channels[alert.channel] || alert.channel)}</span></div>
        <button class="alerts-text-action" type="button" data-alert-delete="${id}" aria-describedby="alert-entry-${id}">${escapeHtml(UI.disable)}</button>
      </li>`;
    }).join('');
    alertList.querySelectorAll('[data-alert-delete]').forEach((button, index) => bindAction(button, async () => {
      await call({alerts_action:'delete', alert_id:button.dataset.alertDelete});
      if (await refresh()) {
        const remaining = alertList.querySelectorAll('[data-alert-delete]');
        const next = remaining[Math.min(index, remaining.length - 1)] || $('alerts-active-title');
        next.focus();
        setStatus(UI.disabled);
      }
    }));
  }

  const channel = $('alerts-channel');
  const destination = $('alerts-destination');
  function resetCode() {
    $('alerts-code').value = '';
    $('alerts-code-row').hidden = true;
    setStatus(UI.confirm_contact);
  }

  channel.addEventListener('change', () => {
    const email = channel.value === 'email';
    destination.type = email ? 'email' : 'tel';
    destination.autocomplete = email ? 'email' : 'tel';
    destination.placeholder = email ? UI.email_example : UI.phone_example;
    $('alerts-destination-label').textContent = email ? UI.email_label : UI.phone_label;
    resetCode();
  });
  destination.addEventListener('input', () => {
    if (!$('alerts-code-row').hidden) resetCode();
  });

  function contact() {
    return {channel:channel.value, destination:destination.value.trim()};
  }

  bindAction($('alerts-start'), async () => {
    const recipient = contact();
    if (!recipient.destination) {
      setStatus(UI.need_contact);
      return;
    }
    await call({alerts_action:'auth_start', ...recipient}, false);
    const current = contact();
    if (recipient.channel !== current.channel || recipient.destination !== current.destination) return;
    $('alerts-code-row').hidden = false;
    $('alerts-code').focus();
    setStatus(UI.code_sent);
  });

  bindAction($('alerts-verify'), async () => {
    const code = $('alerts-code').value.trim();
    const data = await call({alerts_action:'auth_verify', ...contact(), code}, false);
    localStorage.setItem(tokenKey, data.token);
    $('alerts-code').value = '';
    $('alerts-code-row').hidden = true;
    if (await refresh()) setStatus(UI.confirmed);
  });

  bindAction(saveButton, async () => {
    const alert = validAlert();
    if (!alert) return;
    await call({alerts_action:'create', ...alert});
    matchFields[alert.match_type].value = '';
    $('alerts-label').value = '';
    updatePreview();
    track('alert_created',{match_type:alert.match_type});
    if (await refresh()) setStatus(UI.alert_created);
  });

  bindAction($('alerts-logout'), async () => {
    await call({alerts_action:'logout'});
    localStorage.removeItem(tokenKey);
    destination.value = '';
    $('alerts-code').value = '';
    $('alerts-code-row').hidden = true;
    await refresh();
    setStatus(UI.logged_out);
    channel.focus();
  });
  function openManagementLink() {
    if (location.hash === '#alerts' && !modal.open) open();
  }
  window.addEventListener('hashchange', openManagementLink);
  openManagementLink();
  document.querySelectorAll('[data-alert-product]').forEach(btn=>btn.addEventListener('click',()=>{
    const card=selectedOffer; if(!card) return;
    offerDialog.close();
    open();
    const value=card.dataset.productKey||card.dataset.availabilityId||card.dataset.productTitle||'';
    prepareAlert('product', value, card.dataset.productTitle || '');
    setStatus(UI.product_ready)
  }));
})();
