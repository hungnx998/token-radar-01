// Token Radar — static dashboard. Reads window.RADAR from ../data.js, renders the ranked board,
// filters, the model panel, live-token table and a <dialog> detail view with a derived farm plan.
// No framework, no network, no external fonts. Every byte it shows comes from data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA) {
    if (app) {
      app.setAttribute('aria-busy', 'false');
      app.textContent = '';
      app.appendChild(el('div', { class: 'shell' }, el('div', { class: 'empty' },
        el('h2', { text: 'No snapshot found' }),
        el('p', { text: 'window.RADAR is missing. Check that data.js sits one level above this dashboard and is loaded before app.js.' })
      )));
    }
    return;
  }

  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usdFull = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFull.format(n);
  }
  function fmtUsdFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return usdFull.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + (Math.round(n * 100) / 100).toString() + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  // The model, one function: implied = round(tvl_usd * base_multiple * growthMult * maturityMult)
  // growthMult = 1 + clamp(change_7d, floor, cap)/100 * growth_weight
  // maturityMult = maturity_floor + min(age, maturity_days)/maturity_days * maturity_range
  function impliedOf(row, model) {
    var growth = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var growthMult = 1 + (clamp(growth, model.growth_floor, model.growth_cap) / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturityMult = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    return Math.max(1, Math.round(row.tvl_usd * model.base_multiple * growthMult * maturityMult));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'style') node.setAttribute('style', v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  /* ---------- Farm plan derivation ----------
     Same inputs as the model — category, chains, TVL tier, age — decide the action, capital,
     hold length, and every cost and time. Nothing is special-cased by protocol name. */
  function chainOf(p) {
    return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain';
  }
  function capitalFor(p) {
    // TVL tier -> capital commitment
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    // Most specific categories first, so "Perpetual DEX" is not swallowed by the plain DEX branch.
    if (c.indexOf('perpetual') >= 0 || c.indexOf('perp') >= 0 || c.indexOf('derivative') >= 0) {
      return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ' and keep at least one small position open every week.';
    }
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0 || c.indexOf('money market') >= 0) {
      return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', take the receipt token, and keep the position open for the whole hold.';
    }
    if (c.indexOf('dex') >= 0 || c.indexOf('amm') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) {
      return 'Provide $' + capital + ' of liquidity to one of ' + name + "'s deepest pools on " + chain + ' and keep the LP position open for the whole hold.';
    }
    if (c.indexOf('bridge') >= 0) {
      return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ', then spend or re-deploy the bridged funds inside the protocol.';
    }
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) {
      return 'Stake $' + capital + ' worth of the native staking asset through ' + name + ' on ' + chain + ' and keep the staked position running.';
    }
    if (c.indexOf('prediction') >= 0 || c.indexOf('market') >= 0) {
      return 'Fund $' + capital + ' on ' + name + ' and place a small position in at least one live market each week.';
    }
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) {
      return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares in your wallet.';
    }
    if (c.indexOf('stable') >= 0) {
      return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and keep it deployed.';
    }
    if (c.indexOf('rwa') >= 0 || c.indexOf('real world') >= 0) {
      return 'Mint $' + capital + ' of ' + name + "'s yield-bearing asset on " + chain + ' and hold it through the period.';
    }
    if (c.indexOf('insurance') >= 0 || c.indexOf('cover') >= 0) {
      return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active for the whole hold.';
    }
    if (c.indexOf('oracle') >= 0 || c.indexOf('data') >= 0) {
      return 'Deploy $' + capital + ' with ' + name + ' on ' + chain + ' in its supported app and keep the deployment live.';
    }
    if (c.indexOf('l2') >= 0 || c.indexOf('rollup') >= 0) {
      return 'Bridge $' + capital + ' into ' + name + ' on ' + chain + ' and use it in the ecosystem so the activity is recorded on the rollup.';
    }
    if (c.indexOf('nft') >= 0 || c.indexOf('game') >= 0) {
      return 'Spend $' + capital + ' inside ' + name + ' on ' + chain + ' (mint, trade or play) so the activity shows on your wallet.';
    }
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open for the whole hold.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    while (s.length < 20) s += ' Check the protocol page.';
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      {
        text: 'Create a fresh wallet that holds only the capital you plan to farm with ' + p.name + ', and store its seed phrase offline before you fund it.',
        cost: 'under $3 of gas for the first transaction',
        time: '5 minutes'
      },
      {
        text: actionFor(p, capital, chain),
        cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas',
        time: '15 minutes to set up'
      },
      {
        text: 'Once a week, repeat one qualifying action on ' + p.name + ' — a deposit, a swap, a borrow or a vote — so each weekly snapshot sees activity from your wallet.',
        cost: 'about $2 of gas a week',
        time: '10 minutes a week'
      },
      {
        text: 'Hold the position untouched for ' + hold + ' days, which lets the activity count in several snapshots and builds the maturity credit the model prices.',
        cost: 'the $' + capital + ' stays committed in the position',
        time: hold + ' days'
      },
      {
        text: 'When the window closes, open the official ' + p.name + ' points or rewards page and claim only through the link the team publishes — never through a third-party dApp.',
        cost: 'nothing; free to claim, and you never pay anyone to claim',
        time: '10 minutes'
      },
      {
        text: 'Write the wallet address, dates, every transaction hash and the claimed amount into a farm log so you can repeat, defend or unwind the position later.',
        cost: 'nothing but a few minutes of notes',
        time: '5 minutes'
      }
    ].map(stepText);
  }

  /* ---------- Hash state ---------- */
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    var p = params.get('p');
    if (p) state.selected = p;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  /* ---------- Filtering + sorting ---------- */
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    var dir = state.dir;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = (a.name || '').toLowerCase(); bv = (b.name || '').toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd || 0; bv = b.tvl_usd || 0; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else { av = a.implied_value_usd || 0; bv = b.implied_value_usd || 0; }
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
    });
  }

  /* ---------- Sections ---------- */
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'mark' }),
        el('span', { class: 'brand-name', text: 'Token Radar' }),
        el('span', { class: 'brand-tag', text: 'pre-token radar' })
      ),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', { text: 'source: ' + (DATA.source || 'defillama') }),
        el('span', null, 'model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { class: 'lede-sub', text: 'The watchlist is the floor — every protocol with at least ' + fmtUsd(DATA.floor_usd) + ' of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token rows below that floor, and the live token set of ' + DATA.live_size + ' protocols is shown separately with real market caps. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'stats' },
        statCard(String(DATA.watchlist_size), 'watchlist covered'),
        statCard(String(DATA.board_size), 'pre-token rows'),
        statCard(String(DATA.early_size), 'early rows'),
        statCard(String(DATA.live_size), 'live protocols')
      )
    );
  }
  function statCard(num, label) {
    return el('div', { class: 'stat' }, el('b', { text: num }), el('span', { text: label }));
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', {
      type: 'search', id: 'q', placeholder: 'Search name, category or chain…',
      value: state.q, 'aria-label': 'Search the board'
    });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); search.focus(); });

    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c }); })
    );
    select.value = state.category;
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });

    var preBtn = el('button', { type: 'button', 'aria-pressed': String(state.tab === 'pre-token'), text: 'Pre-token (' + DATA.rows.length + ')' });
    preBtn.addEventListener('click', function () { state.tab = 'pre-token'; render(); });
    var liveBtn = el('button', { type: 'button', 'aria-pressed': String(state.tab === 'live'), text: 'Live token (' + DATA.live.length + ')' });
    liveBtn.addEventListener('click', function () { state.tab = 'live'; render(); });

    var shown = state.tab === 'pre-token' ? rows().length : DATA.live.length;
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs', role: 'tablist' }, preBtn, liveBtn)),
      el('span', { class: 'count', text: shown + ' row' + (shown === 1 ? '' : 's') + ' shown' })
    );
  }

  function sortHeader(key, label, thClass) {
    var active = state.sort === key;
    var th = el('th', { scope: 'col', class: thClass || (active ? 'sorted' : '') },
      el('button', {
        type: 'button',
        onclick: function () {
          if (state.sort === key) state.dir = -state.dir;
          else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
          render();
        }
      },
        el('span', { text: label }),
        el('span', { class: 'arrow', 'aria-hidden': 'true', text: active ? (state.dir < 0 ? '▾' : '▴') : '↕' })
      )
    );
    th.setAttribute('aria-sort', active ? (state.dir < 0 ? 'descending' : 'ascending') : 'none');
    return th;
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) return emptyPanel('No protocol matches that filter', 'Clear the search or pick another category to see the board again.');

    // Bar width is relative to the max implied value in the visible list.
    var max = 0;
    list.forEach(function (r) { if ((r.implied_value_usd || 0) > max) max = r.implied_value_usd || 0; });
    max = max || 1;

    var tbody = el('tbody');
    list.forEach(function (r) {
      var growthNull = r.change_7d === null || r.change_7d === undefined;
      var growthClass = growthNull ? '' : (r.change_7d >= 0 ? 'pos' : 'neg');
      var pct = Math.max(3, Math.round(((r.implied_value_usd || 0) / max) * 100));
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0', role: 'button',
        'aria-label': r.name + ', rank ' + r.rank + ', implied ' + fmtUsd(r.implied_value_usd),
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num rank', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + (r.chains && r.chains.length ? ' · ' + r.chains.slice(0, 2).join(', ') : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growthNull ? 'n/a' : fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + pct + '%' }))
        )),
        el('td', null, el('span', { class: 'status', text: 'pre-token' }))
      );
      tbody.appendChild(tr);
    });

    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d change'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token status' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var list = DATA.live || [];
    if (list.length === 0) return emptyPanel('No live-token protocols in this snapshot', 'Protocols that already trade a token would appear here.');
    var tbody = el('tbody');
    list.forEach(function (r, i) {
      var growthNull = r.change_7d === null || r.change_7d === undefined;
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num rank', text: String(i + 1) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + (r.chains && r.chains.length ? ' · ' + r.chains.slice(0, 2).join(', ') : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (growthNull ? '' : (r.change_7d >= 0 ? 'pos' : 'neg')), text: growthNull ? 'n/a' : fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'token live' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: '#' }),
            el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'TVL' }),
            el('th', { scope: 'col', text: '7d change' }),
            el('th', { scope: 'col', text: 'Market cap' }),
            el('th', { scope: 'col', text: 'Token status' })
          )),
          tbody
        )
      )
    );
  }

  function emptyPanel(title, sub, onClear) {
    return el('div', { class: 'panel' }, el('div', { class: 'empty' },
      el('h2', { text: title }),
      el('p', { text: sub }),
      el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: onClear || function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
    ));
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'model', 'aria-label': 'Model explanation' },
      el('h2', null, 'How implied value is computed ', el('span', { class: 'v', text: 'model ' + DATA.model_version })),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased and no row is hand-picked; the farm plan in each detail view uses the same category, chains, TVL and age inputs.' }),
      el('pre', { class: 'formula' },
        'implied = round( tvl_usd * <em>' + m.base_multiple + '</em> * growthMult * maturityMult )\n' +
        'growthMult   = 1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 * ' + m.growth_weight + '\n' +
        'maturityMult = ' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' * ' + m.maturity_range
      ),
      el('dl', { class: 'model-grid' },
        modelItem('base_multiple', String(m.base_multiple), 'Flat multiple applied to TVL — the base implied size of a token that would list at this TVL.'),
        modelItem('growth_weight', String(m.growth_weight), 'How much 7d TVL growth swings the score; growth is clamped to [' + m.growth_floor + ', ' + m.growth_cap + '].'),
        modelItem('maturity_floor', String(m.maturity_floor), 'Minimum multiplier for a brand-new protocol; it rises as the protocol ages with no token.'),
        modelItem('maturity_range', String(m.maturity_range), 'Extra multiplier gained over the first ' + m.maturity_days + ' days; an unknown age defaults to ' + m.unknown_age_days + ' days.'),
        modelItem('maturity_days', String(m.maturity_days), 'Days of no-token history that earn the full maturity credit.'),
        modelItem('unknown_age_days', String(m.unknown_age_days), 'Assumed age when the listing date is missing from the snapshot.'),
        modelItem('floor_usd', fmtUsd(DATA.floor_usd), 'TVL floor for the main watchlist; rows below it are kept as the early radar.'),
        modelItem('as_of', DATA.as_of, 'Snapshot timestamp — TVL, growth and age are all measured at this point in time.')
      ),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come straight from the snapshot. Age is the time since the protocol was first listed — the best record of how long it has run without a token. The page recomputes each row with this exact function and flags any mismatch with the data file.' })
    );
  }
  function modelItem(name, value, desc) {
    return el('div', null, el('dt', { text: name }), el('dd', null, el('span', { text: value }), el('small', { text: desc })));
  }

  /* ---------- Detail dialog ---------- */
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  document.body.appendChild(dialog);
  dialog.addEventListener('close', function () {
    if (state.selected) { state.selected = null; writeHash(); render(); }
  });

  function openDetail(slug) {
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) { if (DATA.rows[i].slug === slug) { row = DATA.rows[i]; break; } }
    if (!row) return;
    state.selected = slug;
    writeHash();

    dialog.textContent = '';
    var steps = farmSteps(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'chip', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · TVL ' + fmtUsd(row.tvl_usd) })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close ✕', onclick: function () { dialog.close(); } })
    ));

    // Implied value breakdown: inputs -> multipliers -> result
    var m = DATA.model;
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        eqRow('TVL (input)', fmtUsd(row.tvl_usd)),
        eqRow('7d change (input)', row.change_7d === null ? 'n/a' : fmtPct(row.change_7d)),
        eqRow('Age with no token', fmtAge(row.age_days)),
        eqRow('base_multiple ×', '×' + m.base_multiple),
        eqRow('Growth multiplier', '×' + String(row.growth_multiplier)),
        eqRow('Maturity multiplier', '×' + String(row.maturity_multiplier)),
        el('div', { class: 'result' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) + ' (' + fmtUsdFull(row.implied_value_usd) + ')' }))
      ),
      (function () {
        var recomputed = impliedOf(row, m);
        var match = recomputed === row.implied_value_usd;
        return el('p', { class: 'sub', text: match
          ? 'The page recomputes this row with the formula above and lands on the same number — data and model agree. This is an estimate, not a price.'
          : 'The page recomputes this row to ' + fmtUsd(recomputed) + ', which differs from the data file (' + fmtUsd(row.implied_value_usd) + '). The snapshot data may be stale.' });
      })()
    ));

    // Farm plan
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('p', { class: 'sub', text: 'Derived from ' + row.name + "'s category (" + (row.category || 'Other') + "), chains (" + (row.chains && row.chains.length ? row.chains.join(', ') : '—') + "), TVL tier (" + fmtUsd(row.tvl_usd) + ") and age (" + fmtAge(row.age_days) + "). Same inputs as the model — nothing is special-cased by name." }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        return el('li', { text: s });
      }))
    ));

    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }
  function eqRow(label, value) {
    return el('div', null, el('span', { text: label }), el('b', { class: 'num', text: value }));
  }

  /* ---------- Render ---------- */
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(el('p', { class: 'foot', text: 'Token Radar · static snapshot · ' + DATA.model_version + ' · no live data, no network calls' }));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (state.selected && state.tab === 'pre-token') openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) dialog.close(); });
  window.addEventListener('hashchange', function () { readHash(); render(); });
})();
