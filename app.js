/* ============================================================
   Ride / Die voting (v1, Dec 18, 2026)
   Every listing gets a Ride button ("I want this one") and a Die
   button ("this listing should go"). A tap opens a tiny inline
   confirm, then hands the vote to the intake inbox by email.
   The site NEVER shows vote counts or any voting rules.
   ------------------------------------------------------------
   OWNER MODE: open the page as  ?owner=<code>  and your taps are
   marked OWNER in the subject line (an owner Die is an approved
   kill — no vote count needed). Set the private code here:
   ============================================================ */
// Owner code set Dec 18, 2026 (Alex can change it anytime; v1 convenience flag, Penny confirms owner kills with Alex)
const RDC_OWNER_CODE = 'appleby209';
const RDC_INTAKE_EMAIL = 'penny-love@muse.ai';

const RDC_IS_OWNER = new URLSearchParams(location.search).get('owner') === RDC_OWNER_CODE;

function rdcVoterToken(){
  let t = localStorage.getItem('rdc_voter_token');
  if (!t){
    t = 'v' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem('rdc_voter_token', t);
  }
  return t;
}

function rdcMyVotes(){
  try { return JSON.parse(localStorage.getItem('rdc_my_votes') || '{}'); }
  catch { return {}; }
}

function rdcSendVote(it, kind, note){
  const verb = kind === 'ride' ? 'RIDE' : 'DIE';
  const subject = verb + (RDC_IS_OWNER ? ' OWNER' : '') + ' ' + it.id;
  const lines = [
    `${it.year} ${it.make} ${it.model} ${it.trim || ''} — ${it.city}, ${it.state} (${it.source})`,
    `Listing: ${it.id}`,
    `Lot page: ${it.url || ''}`,
  ];
  if (note) lines.push((kind === 'ride' ? 'Contact: ' : 'Reason: ') + note);
  lines.push(`Voter: ${rdcVoterToken()}`);
  const href = `mailto:${RDC_INTAKE_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
  window.location.href = href;
  const mine = rdcMyVotes();
  mine[it.id] = kind;
  localStorage.setItem('rdc_my_votes', JSON.stringify(mine));
}

function setupVoteBox(box, it){
  if (rdcMyVotes()[it.id]){
    box.innerHTML = '<div class="rd-thanks">Thanks — noted.</div>';
    return;
  }
  box.innerHTML = `
    <div class="rd-row">
      <button type="button" class="btn rd-ride">🏁 Ride</button>
      <button type="button" class="btn rd-die">💀 Die</button>
    </div>
    <div class="rd-panel" hidden>
      <div class="rd-prompt"></div>
      <input type="text" class="rd-note" />
      <div class="rd-row">
        <button type="button" class="btn rd-send">Send</button>
        <button type="button" class="btn rd-cancel">Cancel</button>
      </div>
    </div>`;
  let kind = null;
  const panel = box.querySelector('.rd-panel');
  const prompt = box.querySelector('.rd-prompt');
  const note = box.querySelector('.rd-note');
  const openPanel = (k) => {
    kind = k;
    prompt.textContent = k === 'ride'
      ? 'Want this one? Add how to reach you (optional):'
      : 'This one should go? Tell us why (optional):';
    note.placeholder = k === 'ride' ? 'Name / phone / email (optional)' : 'Reason (optional)';
    panel.hidden = false;
    note.focus();
  };
  box.querySelector('.rd-ride').addEventListener('click', () => openPanel('ride'));
  box.querySelector('.rd-die').addEventListener('click', () => openPanel('die'));
  box.querySelector('.rd-cancel').addEventListener('click', () => { panel.hidden = true; });
  box.querySelector('.rd-send').addEventListener('click', () => {
    if (!kind) return;
    rdcSendVote(it, kind, note.value.trim());
    box.innerHTML = '<div class="rd-thanks">Thanks — noted.</div>';
  });
}

async function loadData(){
  const res = await fetch('./data/sample_listings.json', {cache:'no-store'});
  return await res.json();
}

function money(n){
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
}

function pct(n){
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return (n*100).toFixed(1) + '%';
}

function fmtEnds(iso){
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}) + ' PT';
}

function dealRatio(item, includeFeesAndTransport){
  const base = item.price ?? 0;
  const fees = includeFeesAndTransport ? (item.fees_est ?? 0) : 0;
  const transport = includeFeesAndTransport ? (item.transport_buffer ?? 0) : 0;
  const cost = base + fees + transport;
  const fmv = item.fmv ?? 0;
  if (!fmv) return null;
  return cost / fmv;
}

function textMatch(item, q){
  if (!q) return true;
  const hay = [
    item.source, item.state, item.city,
    item.year, item.make, item.model, item.trim,
    item.title, item.damage, item.id
  ].join(' ').toLowerCase();
  return hay.includes(q.toLowerCase());
}

function passesFilters(item, f){
  if (f.state !== 'ALL' && item.state !== f.state) return false;
  if (f.source !== 'Both' && item.source !== f.source) return false;
  if (f.cleanTitleOnly && (item.title || '').toLowerCase() !== 'clean') return false;

  // Normal wear check: exact or includes "normal wear"
  if (f.normalWearOnly){
    const d = (item.damage || '').toLowerCase();
    if (!d.includes('normal wear')) return false;
  }

  // Watch-standard gates (Alex, Dec 6, 2026)
  if (f.newer12){
    const minYear = new Date().getFullYear() - 12;
    if (!item.year || item.year < minYear) return false;
  }
  if (f.under100k){
    if (item.miles === null || item.miles === undefined || item.miles >= 100000) return false;
  }
  if (f.bin50){
    if (item.buy_it_now === null || item.buy_it_now === undefined) return false;
    if (!item.fmv || item.buy_it_now > 0.5 * item.fmv) return false;
  }
  if (f.bid25){
    if (item.current_bid === null || item.current_bid === undefined) return false;
    if (!item.fmv || item.current_bid > 0.25 * item.fmv) return false;
    const ends = item.sale_date || item.ends_at;
    if (!ends) return false;
    const hrs = (new Date(ends) - new Date()) / 36e5;
    if (Number.isNaN(hrs) || hrs < 0 || hrs >= 24) return false;
  }
  if (f.premiumLowMiles){
    const flag = item.premium_low_miles !== undefined ? item.premium_low_miles
      : (item.miles !== null && item.miles !== undefined && item.miles <= 50000);
    if (!flag) return false;
  }
  if (f.premiumNew){
    const flag = item.premium_new !== undefined ? item.premium_new
      : (item.year && item.year >= new Date().getFullYear() - 5);
    if (!flag) return false;
  }

  if (f.priceMax && item.price > f.priceMax) return false;
  if (f.milesMax && item.miles > f.milesMax) return false;
  if (!textMatch(item, f.q)) return false;

  const r = dealRatio(item, f.includeFeesAndTransport);
  if (r === null) return false;
  if (r > (f.dealMax/100)) return false;

  return true;
}

function render(items, f){
  const cards = document.getElementById('cards');
  const count = document.getElementById('count');
  const meta = document.getElementById('meta');

  const filtered = items
    .map(it => ({...it, _deal: dealRatio(it, f.includeFeesAndTransport)}))
    .filter(it => passesFilters(it, f))
    .sort((a,b) => (a._deal ?? 9) - (b._deal ?? 9));

  count.textContent = filtered.length + ' match(es)';
  meta.textContent = 'Updated: ' + new Date().toLocaleString();

  cards.innerHTML = '';
  if (!filtered.length){
    cards.innerHTML = '<div class="panel" style="grid-column:1/-1;">No matches. Loosen filters or load more inventory.</div>';
    return;
  }

  for (const it of filtered){
    const cost = (it.price ?? 0) + (f.includeFeesAndTransport ? ((it.fees_est ?? 0) + (it.transport_buffer ?? 0)) : 0);
    const deal = it._deal;
    const dealClass = deal <= 0.5 ? 'good' : 'bad';

    // Labeled prices: never show one bare "auction price" — say which
    // number it is, and show the auction deadline next to the bid.
    const priceLabel = it.buy_it_now != null ? 'Buy It Now'
      : (it.current_bid != null ? 'Current bid'
      : (it.source === 'Facebook Marketplace' ? 'Asking price' : 'Auction price'));
    const priceBits = [];
    if (it.buy_it_now != null) priceBits.push(`<span class="pill">Buy It Now: ${money(it.buy_it_now)}</span>`);
    if (it.current_bid != null) priceBits.push(`<span class="pill">Current bid: ${money(it.current_bid)}</span>`);
    const endsTxt = fmtEnds(it.sale_date || it.ends_at);
    if (endsTxt) priceBits.push(`<span class="pill">Auction ends: ${endsTxt}</span>`);
    const premLow = it.premium_low_miles !== undefined ? it.premium_low_miles
      : (it.miles !== null && it.miles !== undefined && it.miles <= 50000);
    const premNew = it.premium_new !== undefined ? it.premium_new
      : (it.year && it.year >= new Date().getFullYear() - 5);
    if (premLow) priceBits.push(`<span class="pill">⭐ Premium · ≤50k mi</span>`);
    if (premNew) priceBits.push(`<span class="pill">⭐ Premium · late model</span>`);

    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `
      <img src="${it.img || 'https://placehold.co/640x360?text=Vehicle'}" alt="">
      <div class="body">
        <div class="headline">
          <div>
            <div class="h1">${it.year} ${it.make} ${it.model} ${it.trim || ''}</div>
            <div class="muted">${it.city}, ${it.state} • ${it.source} • ${it.miles?.toLocaleString?.() || it.miles} mi</div>
          </div>
          <div class="pill ${dealClass}">${pct(deal)}</div>
        </div>

        <div class="pills">
          <span class="pill">Title: ${it.title}</span>
          <span class="pill">Damage: ${it.damage}</span>
          <span class="pill">ID: ${it.id}</span>
        </div>
        ${priceBits.length ? `<div class="pills">${priceBits.join('')}</div>` : ''}

        <div class="kpis">
          <div class="kpi">
            <div class="k">${priceLabel}</div>
            <div class="v">${money(it.price)}</div>
          </div>
          <div class="kpi">
            <div class="k">All-in cost</div>
            <div class="v">${money(cost)}</div>
          </div>
          <div class="kpi">
            <div class="k">FMV (comps)</div>
            <div class="v">${money(it.fmv)}</div>
          </div>
        </div>

        <a class="btn" href="${it.url}" target="_blank" rel="noreferrer">Open lot</a>
        <div class="rd-vote"></div>
      </div>
    `;
    cards.appendChild(el);
    setupVoteBox(el.querySelector('.rd-vote'), it);
  }
}

function getFilters(){
  const source = document.getElementById('source').value;
  const state = document.getElementById('state').value;
  const dealMax = Number(document.getElementById('dealMax').value || 50);
  const priceMax = Number(document.getElementById('priceMax').value || 0) || null;
  const milesMax = Number(document.getElementById('milesMax').value || 0) || null;
  const q = document.getElementById('q').value.trim();

  const cleanTitleOnly = document.getElementById('cleanTitleOnly').checked;
  const normalWearOnly = document.getElementById('normalWearOnly').checked;
  const includeFeesAndTransport = document.getElementById('includeFeesAndTransport').checked;
  const newer12 = document.getElementById('newer12').checked;
  const under100k = document.getElementById('under100k').checked;
  const bin50 = document.getElementById('bin50').checked;
  const bid25 = document.getElementById('bid25').checked;
  const premiumLowMiles = document.getElementById('premiumLowMiles').checked;
  const premiumNew = document.getElementById('premiumNew').checked;

  return {source, state, dealMax, priceMax, milesMax, q, cleanTitleOnly, normalWearOnly, includeFeesAndTransport, newer12, under100k, bin50, bid25, premiumLowMiles, premiumNew};
}

function reset(){
  document.getElementById('source').value = 'Both';
  document.getElementById('state').value = 'CA';
  document.getElementById('dealMax').value = 50;
  document.getElementById('priceMax').value = '';
  document.getElementById('milesMax').value = '';
  document.getElementById('q').value = '';
  document.getElementById('cleanTitleOnly').checked = true;
  document.getElementById('normalWearOnly').checked = true;
  document.getElementById('includeFeesAndTransport').checked = true;
  document.getElementById('newer12').checked = true;
  document.getElementById('under100k').checked = true;
  document.getElementById('bin50').checked = false;
  document.getElementById('bid25').checked = false;
  document.getElementById('premiumLowMiles').checked = false;
  document.getElementById('premiumNew').checked = false;
}

async function main(){
  const items = await loadData();
  const f = getFilters();
  render(items, f);

  const controls = ['source','state','dealMax','priceMax','milesMax','q','cleanTitleOnly','normalWearOnly','includeFeesAndTransport','newer12','under100k','bin50','bid25','premiumLowMiles','premiumNew'];
  controls.forEach(id => {
    document.getElementById(id).addEventListener('input', () => render(items, getFilters()));
    document.getElementById(id).addEventListener('change', () => render(items, getFilters()));
  });

  document.getElementById('reset').addEventListener('click', () => { reset(); render(items, getFilters()); });
  document.getElementById('refresh').addEventListener('click', async () => {
    const fresh = await loadData();
    render(fresh, getFilters());
  });
}

main();
