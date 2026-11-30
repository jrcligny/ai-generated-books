// Liseuse : menu, infobulles du glossaire, schémas Mermaid, recherche.
// Script autonome, sans dépendance ni étape de build.
(() => {
  const root = document.body.dataset.root || './';
  const book = document.body.dataset.book;

  // ---------------------------------------------------------- menu (burger sur mobile)
  const burger = document.querySelector('.burger');
  const nav = document.getElementById('nav');
  if (burger && nav) {
    const set = (open) => {
      document.body.classList.toggle('nav-open', open);
      burger.setAttribute('aria-expanded', String(open));
    };
    burger.addEventListener('click', () => set(!document.body.classList.contains('nav-open')));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
    const cur = nav.querySelector('[aria-current="page"]');
    if (cur) cur.scrollIntoView({ block: 'center' });
  }

  // ---------------------------------------------------------- infobulles du glossaire
  const tip = document.getElementById('gloss-tip');
  let data = null, loading = null, owner = null, hideTimer = null;
  const load = () => loading ??= fetch(`${root}${book}/glossary.json`).then((r) => r.json()).then((d) => (data = d)).catch(() => (data = {}));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function show(a) {
    await load();
    const e = data[a.dataset.gloss];
    if (!e) return;
    clearTimeout(hideTimer);
    owner = a;
    const defLink = e.def && !location.pathname.endsWith(e.def.href.split('#')[0]) ? `<a href="${root}${e.def.href}">Défini dans : ${esc(e.def.title)}</a>` : '';
    tip.innerHTML = `<p class="tip-term"><strong>${esc(e.term)}</strong>${e.en && e.en !== e.term ? ` <span lang="en">(${esc(e.en)})</span>` : ''}</p>
<p class="tip-def">${esc(e.definition)}</p>
<p class="tip-links">${e.href ? `<a href="${root}${e.href}">Entrée du glossaire</a>` : ''}${defLink ? ' · ' + defLink : ''}${e.introduced ? ` <small>(${esc(e.introduced)})</small>` : ''}</p>`;
    tip.hidden = false;
    a.setAttribute('aria-describedby', 'gloss-tip');
    const r = a.getBoundingClientRect();
    const w = Math.min(360, window.innerWidth - 16);
    tip.style.width = `${w}px`;
    tip.style.left = `${Math.max(8, Math.min(r.left + window.scrollX, window.scrollX + window.innerWidth - w - 8))}px`;
    const below = r.bottom + window.scrollY + 6;
    tip.style.top = `${below}px`;
    const th = tip.offsetHeight;
    if (r.bottom + th + 12 > window.innerHeight && r.top > th + 12) tip.style.top = `${r.top + window.scrollY - th - 6}px`;
  }
  function hide(now) {
    clearTimeout(hideTimer);
    const go = () => { tip.hidden = true; owner?.removeAttribute('aria-describedby'); owner = null; };
    now ? go() : (hideTimer = setTimeout(go, 200));
  }
  if (tip && book) {
    document.addEventListener('mouseover', (e) => { const a = e.target.closest('a.gloss'); if (a) show(a); else if (e.target.closest('#gloss-tip')) clearTimeout(hideTimer); });
    document.addEventListener('mouseout', (e) => { if (e.target.closest('a.gloss, #gloss-tip')) hide(false); });
    document.addEventListener('focusin', (e) => { const a = e.target.closest('a.gloss'); if (a) show(a); else if (!e.target.closest('#gloss-tip')) hide(true); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !tip.hidden) { const o = owner; hide(true); o?.focus(); } });
    // écran tactile : 1er appui = infobulle, 2e appui = navigation
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a.gloss');
      if (!a) { if (!e.target.closest('#gloss-tip')) hide(true); return; }
      if (matchMedia('(hover: none)').matches && owner !== a) { e.preventDefault(); show(a); }
    });
  }

  // ---------------------------------------------------------- Mermaid
  const blocks = document.querySelectorAll('.mermaid-block');
  if (blocks.length) {
    const s = document.createElement('script');
    s.src = `${root}assets/mermaid.min.js`;
    s.onload = async () => {
      window.mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict' });
      let n = 0;
      for (const b of blocks) {
        const src = b.querySelector('pre.mermaid-src').textContent;
        const out = b.querySelector('.mermaid-svg');
        try {
          const { svg } = await window.mermaid.render(`mmd-${++n}`, src);
          out.innerHTML = svg;
          const btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'mermaid-toggle'; btn.textContent = 'Voir la source du schéma';
          btn.addEventListener('click', () => {
            const on = b.classList.toggle('show-source');
            btn.textContent = on ? 'Masquer la source du schéma' : 'Voir la source du schéma';
          });
          out.append(btn);
          b.classList.add('rendered');
        } catch (err) { out.textContent = `Schéma non rendu : ${err.message}`; }
      }
    };
    document.head.append(s);
  }

  // ---------------------------------------------------------- recherche (Pagefind)
  const search = document.getElementById('search');
  if (search) {
    const s = document.createElement('script');
    s.src = `${root}pagefind/pagefind-ui.js`;
    s.onload = () => new window.PagefindUI({ element: '#search', bundlePath: `${root}pagefind/`, showImages: false, resetStyles: false, translations: { placeholder: 'Rechercher dans les livres' } });
    s.onerror = () => search.remove();
    document.head.append(s);
  }
})();
