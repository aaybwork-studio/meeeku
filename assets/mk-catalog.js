/* Meeeku catalog: filters, sorting, product cards and quick view.
   Markup: sections/main-collection-product-grid.liquid. Needs window.meeekuParseSizeRange from that section. */
(function () {
  'use strict';
  if (window.__mkCatalogLoaded) { return; }
  window.__mkCatalogLoaded = true;

  var DESKTOP = window.matchMedia('(min-width: 990px)');
  var HOVER = window.matchMedia('(hover: hover) and (pointer: fine)');
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  var X_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  var PARAMS = ['category', 'age', 'price', 'stock', 'sale', 'sort'];
  var live = [];

  function all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function make(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) { node.className = cls; }
    if (text != null) { node.textContent = text; }
    return node;
  }
  function money(cents) {
    if (typeof window.MeeekuMoney === 'function') { return window.MeeekuMoney(cents); }
    return (Math.round(cents) / 100).toFixed(2);
  }
  function roundMoney(cents) { return money(cents).replace(/[.,]00(?!\d)/, ''); }
  function fill(template, values) {
    return String(template || '').replace(/\[(\w+)\]/g, function (m, key) { return key in values ? values[key] : m; });
  }
  function shortSize(text) {
    var s = String(text).replace(/\s?months?/i, 'M').replace(/\s?years?/i, 'Y').trim();
    return s.length < 7 ? s.toUpperCase() : s;
  }
  function remember(key, value) { try { sessionStorage.setItem(key, value); } catch (e) {} }
  function saveReturnUrl() { remember('meeeku_collection_return_url', window.location.href); }

  /* ---------- Product description: keep simple text tags only ---------- */
  var KEEP = { P: 'p', DIV: 'p', BR: 'br', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', U: 'u', UL: 'ul', OL: 'ol', LI: 'li', H1: 'p', H2: 'p', H3: 'p', H4: 'p', H5: 'p', H6: 'p' };
  var DROP = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|FORM|INPUT|BUTTON|SELECT|TEXTAREA|SVG|MATH|IMG|VIDEO|AUDIO|LINK|META|TITLE|TABLE)$/i;
  function cleanInto(source, target) {
    Array.prototype.forEach.call(source.childNodes, function (node) {
      if (node.nodeType === 3) { target.appendChild(document.createTextNode(node.nodeValue)); return; }
      if (node.nodeType !== 1 || DROP.test(node.tagName)) { return; }
      var tag = KEEP[node.tagName.toUpperCase()];
      if (!tag) { cleanInto(node, target); return; }
      var copy = document.createElement(tag);
      cleanInto(node, copy);
      if (/^H\d$/.test(node.tagName)) { copy.style.fontWeight = '800'; }
      if (tag === 'br' || copy.textContent.trim()) { target.appendChild(copy); }
    });
  }
  function safeDescription(html) {
    var out = document.createDocumentFragment();
    cleanInto(new DOMParser().parseFromString(String(html || ''), 'text/html').body, out);
    return out;
  }

  /* ---------- Adding to the bag ---------- */
  function toastText() {
    var toast = document.getElementById('MeeekuCartToast') || document.getElementById('MeeekuCartToastCatalog');
    return toast && toast.classList.contains('show') ? toast.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim() : '';
  }
  // Resolves to '' when it worked, or to the message to show.
  function addToBag(strings, root, item, quantity) {
    var failed = strings.addError || '';
    if (quantity > 1) {
      // The shared cart function adds one piece. For more, one request keeps it all or nothing.
      return fetch(root + 'cart/add.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ id: Number(item.id), quantity: quantity })
      }).then(function (res) {
        if (!res.ok) {
          return res.json().catch(function () { return {}; }).then(function (err) { return err.description || err.message || failed || ' '; });
        }
        if (typeof window.openMeeekuCart === 'function') { window.openMeeekuCart(); }
        return '';
      }).catch(function () { return failed || ' '; });
    }
    if (typeof window.meeekuAddToCartCatalog !== 'function') { return Promise.resolve(failed || ' '); }
    return Promise.resolve(window.meeekuAddToCartCatalog(item.title, item.price, item.image, item.id, item.size, item.handle))
      .then(function (ok) { return ok === true ? '' : (toastText() || failed || ' '); }, function () { return failed || ' '; });
  }

  function trapFocus(panel, e) {
    if (e.key !== 'Tab') { return; }
    var list = all(panel, 'a[href], button:not(:disabled), input:not(:disabled), select, summary, [tabindex="0"]').filter(function (n) { return n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'; });
    if (!list.length) { e.preventDefault(); return; }
    var first = list[0], last = list[list.length - 1], on = document.activeElement;
    if (e.shiftKey && (on === first || on === panel || !panel.contains(on))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (on === last || !panel.contains(on))) { e.preventDefault(); first.focus(); }
  }

  function Catalog(root) {
    var grid = root.querySelector('[data-mk-grid]');
    var strings = {};
    try { strings = JSON.parse(root.querySelector('[data-mk-strings]').textContent); } catch (e) {}
    var base = root.getAttribute('data-root') || '/';
    if (base.slice(-1) !== '/') { base += '/'; }
    var designMode = !!(window.Shopify && window.Shopify.designMode);
    var abort = new AbortController();
    var on = function (node, type, fn) { if (node) { node.addEventListener(type, fn, { signal: abort.signal }); } };
    var parse = window.meeekuParseSizeRange || function () { return null; };

    this.destroy = function () {
      abort.abort();
      document.documentElement.classList.remove('mk-cat-lock');
    };
    if (!grid) { root.classList.remove('is-settling'); return; }

    var items = all(grid, '[data-mk-item]').map(function (li) {
      var variants = [];
      try { variants = JSON.parse(li.getAttribute('data-variants')); } catch (e) {}
      return {
        el: li,
        handle: li.getAttribute('data-handle'),
        title: li.getAttribute('data-title'),
        url: li.getAttribute('data-url'),
        keys: (li.getAttribute('data-keys') || '').split(/\s+/).filter(Boolean),
        price: Number(li.getAttribute('data-price')) || 0,
        date: Number(li.getAttribute('data-date')) || 0,
        rank: Number(li.getAttribute('data-rank')) || 0,
        sale: li.getAttribute('data-sale') === '1',
        options: Number(li.getAttribute('data-options')) || 1,
        variants: variants.map(function (v) { return { id: v[0], title: v[1], open: v[2] === 1, range: parse(v[1]) }; })
      };
    });
    items.forEach(function (item) { item.open = item.variants.some(function (v) { return v.open; }); });

    /* Sizes read from small to large, even when Shopify lists them in another order. */
    function bySize(a, b) { return a.range.from - b.range.from || a.range.to - b.range.to; }
    items.forEach(function (item) {
      var list = item.el.querySelector('.mk-cat-sizes'), sizes = [];
      if (!list || !item.variants.every(function (x) { return x.range; })) { return; }
      item.variants.forEach(function (x) {
        var name = item.options > 1 ? x.title.split(' / ').filter(parse)[0] || x.title : x.title;
        var known = sizes.filter(function (s) { return s.title === name; })[0];
        if (known) { known.open = known.open || x.open; } else { sizes.push({ title: name, open: x.open, range: x.range }); }
      });
      var sorted = sizes.slice().sort(bySize);
      if (sorted.every(function (x, i) { return x === sizes[i]; })) { return; }
      item.variants.sort(bySize);
      list.textContent = '';
      sorted.slice(0, 4).forEach(function (x) {
        var li = make('li', x.open ? '' : 'is-out');
        li.appendChild(make(x.open ? 'span' : 's', '', shortSize(x.title)));
        if (!x.open) { li.appendChild(make('span', 'visually-hidden', ' ' + strings.soldOut)); }
        list.appendChild(li);
      });
      if (sorted.length > 4) { list.appendChild(make('li', 'is-more', '+' + (sorted.length - 4))); }
    });

    /* ---------- State ---------- */
    var sortSelect = root.querySelector('[data-mk-sort]');
    var panel = root.querySelector('[data-mk-panel]');
    var inputs = function (type) { return all(root, '[data-mk-filter="' + type + '"]'); };
    var state = blank();
    var shownOrder = 'featured';
    var visible = items;

    function blank() { return { cat: [], age: [], price: [], stock: false, sale: false, sort: 'featured' }; }

    /* Price ranges come from the prices on this page. */
    var ranges = buildRanges();
    function buildRanges() {
      var prices = items.map(function (i) { return i.price; });
      var min = Math.min.apply(null, prices), max = Math.max.apply(null, prices);
      if (!(max > min)) { return []; }
      var raw = (max - min) / 400, pow = Math.pow(10, Math.floor(Math.log10(raw)));
      var step = [1, 2, 2.5, 5, 10].map(function (n) { return n * pow; }).filter(function (n) { return n >= raw; })[0] * 100;
      var out = [], from = Math.floor(min / step) * step;
      for (var lo = from; lo <= max; lo += step) {
        var first = lo === from, last = lo + step > max;
        var values = { from: roundMoney(lo), to: roundMoney(lo + step) };
        out.push({
          key: (first ? 0 : lo / 100) + '-' + (last ? '' : (lo + step) / 100),
          from: first ? 0 : lo,
          to: last ? Infinity : lo + step,
          label: first ? fill(strings.priceUnder, { price: values.to }) : last ? fill(strings.priceOver, { price: values.from }) : fill(strings.priceBetween, values)
        });
      }
      return out.length > 1 ? out : [];
    }
    (function () {
      var list = root.querySelector('[data-mk-price-list]');
      if (!list || !ranges.length) { return; }
      ranges.forEach(function (r) {
        var label = make('label', 'mk-cat-check');
        var input = make('input');
        input.type = 'checkbox';
        input.value = r.key;
        input.setAttribute('data-mk-filter', 'price');
        var box = make('span', 'mk-cat-check__box');
        box.setAttribute('aria-hidden', 'true');
        var count = make('span', 'mk-cat-check__count');
        count.setAttribute('data-mk-count', 'price:' + r.key);
        label.append(input, box, make('span', 'mk-cat-check__name', r.label), count);
        list.appendChild(label);
      });
      root.querySelector('[data-mk-price-group]').hidden = false;
    })();
    var saleGroup = root.querySelector('[data-mk-sale-group]');
    if (saleGroup) { saleGroup.hidden = !items.some(function (i) { return i.sale; }); }

    var rangeByKey = {}, ageByKey = {}, names = { cat: {}, age: {}, price: {} };
    ranges.forEach(function (r) { rangeByKey[r.key] = r; names.price[r.key] = r.label; });
    inputs('age').forEach(function (n) {
      ageByKey[n.value] = { from: Number(n.getAttribute('data-from')), to: Number(n.getAttribute('data-to')) };
      names.age[n.value] = n.getAttribute('data-label');
    });
    inputs('cat').forEach(function (n) { names.cat[n.value] = n.parentNode.querySelector('.mk-cat-check__name').textContent; });
    var catButtons = all(root, '[data-mk-strip]');

    function matches(item, s) {
      if (s.cat.length && !s.cat.some(function (k) { return item.keys.indexOf(k) !== -1; })) { return false; }
      if (s.price.length && !s.price.some(function (k) { var r = rangeByKey[k]; return item.price >= r.from && item.price < r.to; })) { return false; }
      if (s.sale && !item.sale) { return false; }
      if (s.stock && !item.open) { return false; }
      if (s.age.length) {
        return item.variants.some(function (v) {
          if (!v.range || (s.stock && !v.open)) { return false; }
          return s.age.some(function (k) { var a = ageByKey[k]; return v.range.from < a.to && v.range.to > a.from; });
        });
      }
      return true;
    }
    function countWith(change) {
      var s = Object.assign({}, state, change);
      return items.filter(function (i) { return matches(i, s); }).length;
    }

    /* ---------- Address bar ---------- */
    function readUrl() {
      var q = new URLSearchParams(window.location.search), s = blank();
      var list = function (name, known) {
        var seen = {};
        return (q.get(name) || '').split(',').map(function (v) { return v.trim(); }).filter(function (v) {
          if (!(v in known) || seen[v]) { return false; }
          return (seen[v] = true);
        });
      };
      s.cat = list('category', names.cat);
      s.age = list('age', ageByKey);
      s.price = list('price', rangeByKey);
      s.stock = q.get('stock') === '1' && inputs('stock').length > 0;
      s.sale = q.get('sale') === '1' && !!saleGroup && !saleGroup.hidden;
      var sort = q.get('sort');
      if (sort && sortSelect && all(sortSelect, 'option').some(function (o) { return o.value === sort; })) { s.sort = sort; }
      return s;
    }
    function urlFor(s) {
      var url = new URL(window.location.href);
      PARAMS.forEach(function (p) { url.searchParams.delete(p); });
      var parts = [];
      if (s.cat.length) { parts.push('category=' + s.cat.map(encodeURIComponent).join(',')); }
      if (s.age.length) { parts.push('age=' + s.age.join(',')); }
      if (s.price.length) { parts.push('price=' + s.price.join(',')); }
      if (s.stock) { parts.push('stock=1'); }
      if (s.sale) { parts.push('sale=1'); }
      if (s.sort !== 'featured') { parts.push('sort=' + s.sort); }
      var rest = url.searchParams.toString();
      if (rest) { parts.unshift(rest); }
      return url.pathname + (parts.length ? '?' + parts.join('&') : '') + url.hash;
    }
    function writeUrl() {
      var next = urlFor(state);
      if (next === window.location.pathname + window.location.search + window.location.hash) { return; }
      try { history[designMode || layer ? 'replaceState' : 'pushState'](history.state, '', next); } catch (e) {}
    }

    /* ---------- Draw ---------- */
    function countText(n) { return fill(n === 1 ? (strings.countOne || strings.countMany) : strings.countMany, { count: n }); }
    function activeCount() { return state.cat.length + state.age.length + state.price.length + (state.stock ? 1 : 0) + (state.sale ? 1 : 0); }

    var liveTimer = null;
    function announce(text) {
      clearTimeout(liveTimer);
      liveTimer = setTimeout(function () { root.querySelector('[data-mk-live]').textContent = text; }, 350);
    }
    function setCount(key, n) {
      all(root, '[data-mk-count="' + key + '"]').forEach(function (node) { node.textContent = n; });
    }

    function sortGrid() {
      if (state.sort === shownOrder) { return; }
      shownOrder = state.sort;
      items.sort(function (a, b) {
        var d = shownOrder === 'price-low' ? a.price - b.price : shownOrder === 'price-high' ? b.price - a.price : shownOrder === 'newest' ? b.date - a.date : 0;
        return d || a.rank - b.rank;
      });
      var fragment = document.createDocumentFragment();
      items.forEach(function (i) { fragment.appendChild(i.el); });
      grid.appendChild(fragment);
    }

    function draw(first) {
      closeTray();
      sortGrid();
      visible = items.filter(function (i) {
        var show = matches(i, state);
        if (i.el.hidden === show) { i.el.hidden = !show; }
        return show;
      });
      var n = visible.length, active = activeCount(), text = countText(n);

      inputs('cat').forEach(function (node) {
        var c = countWith({ cat: [node.value] });
        node.checked = state.cat.indexOf(node.value) !== -1;
        node.disabled = !c && !node.checked;
        setCount('cat:' + node.value, c);
      });
      catButtons.forEach(function (btn) {
        var key = btn.getAttribute('data-mk-strip');
        var isOn = key ? state.cat.indexOf(key) !== -1 : !state.cat.length;
        btn.classList.toggle('is-on', isOn);
        btn.setAttribute('aria-pressed', String(isOn));
        var c = countWith({ cat: key ? [key] : [] });
        btn.querySelector('.mk-cat-strip__count').textContent = c;
        btn.disabled = !!key && !c && !isOn;
      });
      inputs('age').forEach(function (node) {
        var c = countWith({ age: [node.value] });
        node.checked = state.age.indexOf(node.value) !== -1;
        node.disabled = !c && !node.checked;
        setCount('age:' + node.value, c);
      });
      var ageAll = root.querySelector('[data-mk-age-all]');
      if (ageAll) { ageAll.checked = !state.age.length; }
      inputs('price').forEach(function (node) {
        var c = countWith({ price: [node.value] });
        node.checked = state.price.indexOf(node.value) !== -1;
        node.disabled = !c && !node.checked;
        setCount('price:' + node.value, c);
      });
      ['stock', 'sale'].forEach(function (type) {
        inputs(type).forEach(function (node) {
          var change = {};
          change[type] = true;
          var c = countWith(change);
          node.checked = state[type];
          node.disabled = !c && !node.checked;
          setCount(type + ':1', c);
        });
      });
      if (sortSelect) { sortSelect.value = state.sort; }

      root.querySelector('[data-mk-result-text]').textContent = text;
      document.querySelectorAll('[data-mk-live-count]').forEach(function (node) {
        node.textContent = fill(node.getAttribute(n === 1 ? 'data-one' : 'data-many'), { count: n });
      });
      var show = root.querySelector('[data-mk-show-results]');
      if (show) { show.textContent = fill(strings.showResults, { items: text }); }
      var badge = root.querySelector('[data-mk-active-count]');
      badge.textContent = active;
      badge.hidden = !active;
      all(root, '.mk-cat-panel__clear').forEach(function (b) { b.hidden = !active; });
      all(root, '.mk-cat-panel__foot [data-mk-clear]').forEach(function (b) { b.disabled = !active; });
      root.querySelector('[data-mk-empty]').hidden = n > 0;
      grid.hidden = n === 0;
      drawChips(active);

      if (!first) {
        announce(text);
        if (grid.animate && !REDUCED.matches) { grid.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }); }
      }
    }

    function drawChips(active) {
      var list = root.querySelector('[data-mk-chips]');
      var had = list.contains(document.activeElement);
      list.textContent = '';
      var add = function (label, type, value) {
        var li = make('li'), btn = make('button', 'mk-cat-chip');
        btn.type = 'button';
        btn.setAttribute('data-mk-chip', type);
        btn.setAttribute('data-value', value || '');
        btn.setAttribute('aria-label', 'Remove filter: ' + label);
        btn.appendChild(make('span', '', label));
        btn.insertAdjacentHTML('beforeend', X_ICON);
        li.appendChild(btn);
        list.appendChild(li);
      };
      ['cat', 'age', 'price'].forEach(function (type) {
        state[type].forEach(function (v) { add(names[type][v], type, v); });
      });
      if (state.stock) { add(strings.inStock, 'stock'); }
      if (state.sale) { add(strings.onSale, 'sale'); }
      if (active && strings.clearAll) {
        var li = make('li'), btn = make('button', 'mk-cat-link', strings.clearAll);
        btn.type = 'button';
        btn.setAttribute('data-mk-clear', '');
        li.appendChild(btn);
        list.appendChild(li);
      }
      root.querySelector('[data-mk-active]').hidden = !active;
      if (had) { (list.querySelector('button') || root.querySelector('[data-mk-filter-toggle]')).focus({ preventScroll: true }); }
    }

    function update() {
      draw();
      writeUrl();
      // Deep in the list, jump back to the first result instead of leaving the shopper in an empty area.
      var main = root.querySelector('[data-mk-main]');
      if (main.getBoundingClientRect().top < -40) { main.scrollIntoView({ block: 'start', behavior: 'instant' }); }
    }
    function toggle(list, value, isOn) {
      var rest = list.filter(function (v) { return v !== value; });
      return isOn ? rest.concat(value) : rest;
    }
    function clearFilters() {
      var sort = state.sort;
      state = blank();
      state.sort = sort;
      update();
    }

    /* ---------- Layers: filter sheet and quick view ---------- */
    // Opening adds a history entry, so the phone's Back button closes the layer instead of leaving the page.
    var layer = null;
    function openLayer(name, opener, close) {
      layer = { name: name, opener: opener, close: close, url: window.location.href, scroll: window.scrollY };
      document.documentElement.classList.add('mk-cat-lock');
      if (!designMode) { try { history.pushState({ mkLayer: name }, '', window.location.href); } catch (e) {} }
    }
    function closeLayer(fromHistory, keepFocus) {
      if (!layer) { return; }
      var was = layer;
      layer = null;
      was.close();
      document.documentElement.classList.remove('mk-cat-lock');
      if (!fromHistory && !designMode && history.state && history.state.mkLayer) {
        if (was.url === window.location.href) { history.back(); }
        else { history.replaceState(null, '', window.location.href); }
      }
      if (!keepFocus && was.opener && was.opener.isConnected) { was.opener.focus({ preventScroll: true }); }
    }
    on(window, 'popstate', function () {
      if (layer) { closeLayer(true); }
      var next = readUrl();
      if (urlFor(next) !== urlFor(state)) { state = next; draw(); }
    });
    on(document, 'keydown', function (e) {
      if (e.key === 'Escape') {
        if (layer) { e.preventDefault(); closeLayer(); }
        else if (tray) { var b = tray.button; closeTray(); b.focus(); }
      } else if (layer) {
        trapFocus(layer.name === 'sheet' ? panel : root.querySelector('[data-mk-qv-panel]'), e);
      }
    });
    on(DESKTOP, 'change', function () {
      if (layer && layer.name === 'sheet') { closeLayer(); }
      closeTray();
      drawToggle();
    });

    /* ---------- Filter panel ---------- */
    var toggleBtn = root.querySelector('[data-mk-filter-toggle]');
    function drawToggle() {
      var open = DESKTOP.matches ? !root.classList.contains('is-panel-hidden') : root.classList.contains('is-sheet-open');
      toggleBtn.setAttribute('aria-expanded', String(open));
      root.querySelector('[data-mk-toggle-text]').textContent = root.classList.contains('is-panel-hidden') ? strings.showFilters : strings.hideFilters;
    }
    on(toggleBtn, 'click', function () {
      if (DESKTOP.matches) {
        remember('mk_cat_panel', root.classList.toggle('is-panel-hidden') ? '0' : '1');
        drawToggle();
        return;
      }
      openLayer('sheet', toggleBtn, function () {
        root.classList.remove('is-sheet-open');
        panel.removeAttribute('role');
        panel.removeAttribute('aria-modal');
        drawToggle();
      });
      root.classList.add('is-sheet-open');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      drawToggle();
      panel.focus({ preventScroll: true });
    });
    on(root, 'change', function (e) {
      var node = e.target, type = node.getAttribute('data-mk-filter');
      if (node === sortSelect) { state.sort = node.value; update(); return; }
      if (node.hasAttribute('data-mk-age-all')) { state.age = []; update(); return; }
      if (!type) { return; }
      state[type] = type === 'stock' || type === 'sale' ? node.checked : toggle(state[type], node.value, node.checked);
      update();
    });

    var colsBtn = root.querySelector('[data-mk-cols]');
    function drawCols() { colsBtn.setAttribute('aria-pressed', String(root.classList.contains('is-one-col'))); }
    on(colsBtn, 'click', function () {
      remember('mk_cat_cols', root.classList.toggle('is-one-col') ? '1' : '2');
      drawCols();
    });

    /* ---------- Category strip ---------- */
    var strip = root.querySelector('[data-mk-strip-list]');
    function stripEdges() {
      if (!strip) { return; }
      var wrap = strip.parentNode, max = strip.scrollWidth - strip.clientWidth;
      wrap.classList.toggle('can-prev', strip.scrollLeft > 8);
      wrap.classList.toggle('can-next', strip.scrollLeft < max - 8);
    }
    function showSelected() {
      var btn = strip && strip.querySelector('[data-mk-strip].is-on');
      if (btn) { strip.scrollLeft = btn.parentNode.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2; }
      stripEdges();
    }
    if (strip) {
      on(strip, 'scroll', stripEdges);
      if (window.ResizeObserver) {
        var ro = new ResizeObserver(stripEdges);
        ro.observe(strip);
        abort.signal.addEventListener('abort', function () { ro.disconnect(); });
      }
    }

    /* ---------- Clicks ---------- */
    on(root, 'click', function (e) {
      var hit = function (sel) { return e.target.closest(sel); };
      var node;
      if ((node = hit('[data-mk-strip]'))) {
        var key = node.getAttribute('data-mk-strip');
        var only = state.cat.length === 1 && state.cat[0] === key;
        state.cat = key && !only ? [key] : [];
        update();
      } else if ((node = hit('[data-mk-strip-move]'))) {
        strip.scrollBy({ left: Number(node.getAttribute('data-mk-strip-move')) * strip.clientWidth * 0.7, behavior: REDUCED.matches ? 'auto' : 'smooth' });
      } else if ((node = hit('[data-mk-chip]'))) {
        var type = node.getAttribute('data-mk-chip');
        state[type] = type === 'stock' || type === 'sale' ? false : toggle(state[type], node.getAttribute('data-value'), false);
        update();
      } else if (hit('[data-mk-clear]')) {
        var fromEmpty = !!hit('[data-mk-empty]');
        clearFilters();
        if (fromEmpty) { toggleBtn.focus({ preventScroll: true }); }
      } else if (hit('[data-mk-sheet-close]') || hit('[data-mk-qv-close]')) {
        closeLayer();
      } else if ((node = hit('[data-mk-view]'))) {
        openQuickView(itemOf(node), node);
      } else if ((node = hit('[data-mk-add]'))) {
        startAdd(itemOf(node), node);
      } else if ((node = hit('a[href*="/products/"]'))) {
        // The product page can offer "Back to collection".
        saveReturnUrl();
      }
    });
    on(document, 'click', function (e) {
      if (tray && !tray.item.el.contains(e.target)) { closeTray(); }
    });
    function itemOf(node) {
      var li = node.closest('[data-mk-item]');
      return items.filter(function (i) { return i.el === li; })[0];
    }

    /* ---------- Add from a card ---------- */
    var tray = null;
    function closeTray() {
      if (!tray) { return; }
      tray.node.remove();
      tray.button.setAttribute('aria-expanded', 'false');
      tray = null;
    }
    function cardData(item, variant) {
      var img = item.el.querySelector('img');
      var price = item.el.querySelector('.mk-cat-price__now');
      return { id: variant.id, title: item.title, price: price ? price.textContent : '', image: img ? img.src : '', size: variant.title === 'Default Title' ? '' : variant.title, handle: item.handle };
    }
    function flashAdded(button) {
      var text = button.querySelector('[data-mk-add-text]');
      if (!text || !strings.added) { return; }
      var before = text.textContent;
      button.classList.add('is-done');
      text.textContent = strings.added;
      setTimeout(function () { button.classList.remove('is-done'); text.textContent = before; }, 1800);
    }
    function startAdd(item, button) {
      if (button.classList.contains('is-busy') || button.classList.contains('is-done')) { return; }
      if (item.variants.length === 1) {
        button.classList.add('is-busy');
        button.setAttribute('aria-busy', 'true');
        addToBag(strings, base, cardData(item, item.variants[0]), 1).then(function (error) {
          button.classList.remove('is-busy');
          button.removeAttribute('aria-busy');
          if (!error) { flashAdded(button); }
        });
        return;
      }
      if (item.options > 1 || !DESKTOP.matches || !HOVER.matches) { openQuickView(item, button); return; }
      if (tray && tray.item === item) { closeTray(); return; }
      openTray(item, button);
    }
    function openTray(item, button) {
      closeTray();
      var node = make('div', 'mk-cat-tray');
      node.setAttribute('role', 'group');
      node.setAttribute('aria-label', strings.chooseSize + ': ' + item.title);
      var head = make('div', 'mk-cat-tray__head');
      head.appendChild(make('span', '', strings.chooseSize));
      var close = make('button', 'mk-cat-icon-btn');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close sizes');
      close.innerHTML = X_ICON;
      close.addEventListener('click', function () { closeTray(); button.focus(); });
      head.appendChild(close);
      var sizes = make('div', 'mk-cat-tray__sizes');
      var error = make('p', 'mk-cat-tray__error');
      error.setAttribute('role', 'alert');
      item.variants.forEach(function (v) {
        var b = make('button', '', shortSize(v.title));
        b.type = 'button';
        b.disabled = !v.open;
        b.setAttribute('aria-label', v.title + (v.open ? '' : ', ' + strings.soldOut));
        b.addEventListener('click', function () {
          if (node.getAttribute('aria-busy')) { return; }
          node.setAttribute('aria-busy', 'true');
          b.classList.add('is-busy');
          error.textContent = '';
          addToBag(strings, base, cardData(item, v), 1).then(function (message) {
            node.removeAttribute('aria-busy');
            b.classList.remove('is-busy');
            if (message) { error.textContent = message; return; }
            if (tray && tray.node === node) { closeTray(); }
            button.focus({ preventScroll: true });
            flashAdded(button);
          });
        });
        sizes.appendChild(b);
      });
      node.append(head, sizes, error);
      item.el.querySelector('.mk-cat-card').appendChild(node);
      button.setAttribute('aria-expanded', 'true');
      tray = { item: item, node: node, button: button };
      var firstOpen = sizes.querySelector('button:not(:disabled)');
      if (firstOpen) { firstOpen.focus({ preventScroll: true }); }
    }

    /* ---------- Quick view ---------- */
    var qv = root.querySelector('[data-mk-qv]');
    var q = {};
    if (qv) {
      ['panel', 'scroll', 'prev', 'next', 'pos', 'nav', 'track', 'thumbs', 'title', 'price', 'form', 'options', 'error', 'minus', 'plus', 'qty', 'add', 'add-text', 'desc', 'fail', 'more'].forEach(function (name) {
        q[name] = qv.querySelector('[data-mk-qv-' + name + ']');
      });
    }
    var cache = {};
    var view = null; // { item, list, product, picked }

    function load(handle) {
      if (!cache[handle]) {
        cache[handle] = fetch(base + 'products/' + encodeURIComponent(handle) + '.js', { headers: { Accept: 'application/json' } })
          .then(function (res) { if (!res.ok) { throw new Error('HTTP ' + res.status); } return res.json(); });
        cache[handle].catch(function () { delete cache[handle]; });
      }
      return cache[handle];
    }
    function openQuickView(item, opener) {
      if (!item) { return; }
      if (!qv) { saveReturnUrl(); window.location.href = item.url; return; }
      closeTray();
      openLayer('quick-view', opener, function () { qv.hidden = true; view = null; });
      qv.hidden = false;
      showItem(item, visible.slice());
      q.panel.focus({ preventScroll: true });
    }
    function showItem(item, list) {
      view = { item: item, list: list, product: null, picked: [] };
      var at = list.indexOf(item);
      q.nav.style.visibility = list.length > 1 && at !== -1 ? '' : 'hidden';
      q.pos.textContent = (at + 1) + ' / ' + list.length;
      q.prev.disabled = at <= 0;
      q.next.disabled = at === list.length - 1;

      q.title.textContent = item.title;
      q.price.innerHTML = item.el.querySelector('[data-mk-card-price]').innerHTML;
      q.error.textContent = '';
      q.fail.hidden = true;
      q.form.hidden = false;
      q.desc.textContent = '';
      q.desc.classList.remove('is-long');
      if (q.more) { q.more.href = item.url; }
      q.options.innerHTML = '<span class="mk-cat-skel" style="width:7rem"></span><span class="mk-cat-skel mk-cat-skel--chips"></span>';
      q.desc.innerHTML = '<span class="mk-cat-skel"></span><span class="mk-cat-skel"></span><span class="mk-cat-skel" style="width:60%"></span>';
      setQty(1);
      q.add.disabled = true;
      q['add-text'].textContent = strings.add;
      var cardImg = item.el.querySelector('img');
      drawGallery(cardImg ? [cardImg.currentSrc || cardImg.src] : [], item.title);
      q.scroll.scrollTop = 0;
      qv.querySelector('.mk-cat-qv__info').scrollTop = 0;

      load(item.handle).then(function (product) {
        if (view && view.item === item) { view.product = product; drawProduct(); }
      }).catch(function () {
        if (!view || view.item !== item) { return; }
        q.options.textContent = '';
        q.desc.textContent = '';
        q.form.hidden = true;
        q.fail.hidden = false;
        if (!q.more) {
          var p = q.fail.querySelector('p'), a = make('a', '', p.textContent.trim() || item.title);
          a.href = item.url;
          p.textContent = '';
          p.appendChild(a);
        }
      });
    }

    function sized(src, width) {
      var url = String(src || '');
      if (!url) { return ''; }
      url = url.replace(/([?&])width=\d+&?/, '$1').replace(/[?&]$/, '');
      return url + (url.indexOf('?') === -1 ? '?' : '&') + 'width=' + width;
    }
    function drawGallery(images, title) {
      q.track.textContent = '';
      q.thumbs.textContent = '';
      images.forEach(function (src, i) {
        var slide = make('div', 'mk-cat-qv__slide'), img = make('img');
        if (i > 0) { img.loading = 'lazy'; }
        img.alt = images.length > 1 ? title + ', ' + (i + 1) + ' / ' + images.length : title;
        img.srcset = [480, 720, 1080].map(function (w) { return sized(src, w) + ' ' + w + 'w'; }).join(', ');
        img.sizes = '(min-width: 1030px) 490px, (min-width: 750px) 48vw, 100vw';
        img.src = sized(src, 720);
        slide.appendChild(img);
        q.track.appendChild(slide);
        if (images.length < 2) { return; }
        var btn = make('button', 'mk-cat-qv__thumb'), small = make('img');
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Show photo ' + (i + 1));
        btn.setAttribute('aria-current', String(i === 0));
        small.src = sized(src, 120);
        small.alt = '';
        btn.appendChild(small);
        btn.addEventListener('click', function () { goTo(i); });
        q.thumbs.appendChild(btn);
      });
      q.track.scrollLeft = 0;
    }
    function goTo(i) { q.track.scrollTo({ left: i * q.track.clientWidth, behavior: REDUCED.matches ? 'auto' : 'smooth' }); }
    function markThumb() {
      var at = Math.round(q.track.scrollLeft / (q.track.clientWidth || 1));
      Array.prototype.forEach.call(q.thumbs.children, function (b, i) { b.setAttribute('aria-current', String(i === at)); });
    }

    function drawProduct() {
      var p = view.product;
      q.title.textContent = p.title;
      drawGallery(p.images || [], p.title);
      q.desc.textContent = '';
      q.desc.appendChild(safeDescription(p.description));
      q.desc.classList.toggle('is-long', q.desc.scrollHeight > q.desc.clientHeight + 4);

      q.options.textContent = '';
      var simple = p.variants.length === 1 && p.variants[0].title === 'Default Title';
      var options = simple ? [] : (p.options || []).map(function (o, i) {
        if (typeof o !== 'string') { return o; }
        var values = [];
        p.variants.forEach(function (v) { var x = v.options[i]; if (values.indexOf(x) === -1) { values.push(x); } });
        return { name: o, values: values };
      });
      options.forEach(function (o) {
        var ranges = o.values.map(function (v) { return { value: v, range: parse(v) }; });
        if (ranges.every(function (r) { return r.range; })) { o.values = ranges.sort(bySize).map(function (r) { return r.value; }); }
      });
      view.options = options;
      view.picked = options.map(function (o) { return o.values.length === 1 ? o.values[0] : null; });
      options.forEach(function (o, i) {
        var group = make('fieldset', 'mk-cat-qv__group');
        group.appendChild(make('legend', '', String(o.name).trim()));
        var row = make('div', 'mk-cat-qv__values');
        o.values.forEach(function (value) {
          var label = make('label', 'mk-cat-opt'), input = make('input');
          input.type = 'radio';
          input.name = 'mk-qv-option-' + i;
          input.value = value;
          input.checked = view.picked[i] === value;
          input.addEventListener('change', function () {
            view.picked[i] = value;
            q.error.textContent = '';
            drawVariant(true);
          });
          label.append(input, make('span', '', value));
          row.appendChild(label);
        });
        group.appendChild(row);
        q.options.appendChild(group);
      });
      drawVariant(false);
    }
    function fits(variant, picked) { return picked.every(function (v, i) { return v == null || variant.options[i] === v; }); }
    function currentVariant() {
      var p = view.product;
      if (!view.options.length) { return p.variants[0]; }
      if (view.picked.some(function (v) { return v == null; })) { return null; }
      return p.variants.filter(function (v) { return fits(v, view.picked); })[0] || null;
    }
    function drawVariant(movePhoto) {
      var p = view.product, variant = currentVariant();
      all(q.options, 'fieldset').forEach(function (group, i) {
        all(group, 'input').forEach(function (input) {
          var picked = view.picked.slice();
          picked[i] = input.value;
          var open = p.variants.some(function (v) { return v.available && fits(v, picked); });
          var ever = p.variants.some(function (v) { return v.available && v.options[i] === input.value; });
          input.parentNode.classList.toggle('is-out', !open);
          input.disabled = !ever;
          if (open) { input.removeAttribute('aria-label'); } else { input.setAttribute('aria-label', input.value + ', ' + strings.soldOut); }
        });
      });

      if (variant || movePhoto) {
        var shown = variant || p.variants.filter(function (v) { return fits(v, view.picked); })[0];
        if (variant) {
          q.price.textContent = '';
          q.price.appendChild(make('span', 'mk-cat-price__now', money(variant.price)));
          if (variant.compare_at_price > variant.price) { q.price.appendChild(make('s', 'mk-cat-price__was', money(variant.compare_at_price))); }
        }
        var src = shown && shown.featured_image && shown.featured_image.src;
        if (movePhoto && src) {
          var file = function (u) { return String(u).split('?')[0].replace(/^https?:/, ''); };
          var at = (p.images || []).map(file).indexOf(file(src));
          if (at > -1) { goTo(at); }
        }
      }

      var anyOpen = p.variants.some(function (v) { return v.available; });
      var soldOut = !anyOpen || (view.picked.every(function (v) { return v != null; }) && (!variant || !variant.available));
      q.add.disabled = soldOut;
      q['add-text'].textContent = soldOut ? strings.soldOut : strings.add;
    }

    function setQty(n) {
      n = Math.max(1, Math.min(99, parseInt(n, 10) || 1));
      q.qty.value = n;
      q.minus.disabled = n <= 1;
    }
    function step(by) {
      if (!view) { return; }
      var next = view.list[view.list.indexOf(view.item) + by];
      if (!next) { return; }
      view.item.el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      showItem(next, view.list);
      layer.opener = next.el.querySelector('[data-mk-view]') || layer.opener;
      next.el.scrollIntoView({ block: 'center', behavior: 'instant' });
      if (document.activeElement === document.body || document.activeElement.disabled) { q.panel.focus({ preventScroll: true }); }
    }
    if (qv) {
      on(q.track, 'scroll', markThumb);
      on(q.prev, 'click', function () { step(-1); });
      on(q.next, 'click', function () { step(1); });
      on(q.minus, 'click', function () { setQty(Number(q.qty.value) - 1); });
      on(q.plus, 'click', function () { setQty(Number(q.qty.value) + 1); });
      on(q.qty, 'change', function () { setQty(q.qty.value); });
      on(q.track, 'keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') { return; }
        e.preventDefault();
        goTo(Math.round(q.track.scrollLeft / q.track.clientWidth) + (e.key === 'ArrowRight' ? 1 : -1));
      });
      on(q.form, 'submit', function (e) {
        e.preventDefault();
        if (!view || !view.product || q.add.disabled || q.add.classList.contains('is-busy')) { return; }
        setQty(q.qty.value);
        var variant = currentVariant();
        if (!variant) {
          var missing = view.options.filter(function (o, i) { return view.picked[i] == null; });
          q.error.textContent = fill(strings.chooseFirst, { options: missing.map(function (o) { return String(o.name).trim().toLowerCase(); }).join(', ') }) || strings.chooseSize;
          var input = all(q.options, 'fieldset')[view.options.indexOf(missing[0])].querySelector('input:not(:disabled)');
          if (input) { input.focus(); }
          return;
        }
        var mine = view;
        q.error.textContent = '';
        q.add.classList.add('is-busy');
        q.add.setAttribute('aria-busy', 'true');
        addToBag(strings, base, {
          id: variant.id, title: mine.product.title, price: money(variant.price), image: (mine.product.images || [])[0] || '',
          size: mine.options.length ? variant.title : '', handle: mine.product.handle || mine.item.handle
        }, Number(q.qty.value)).then(function (message) {
          q.add.classList.remove('is-busy');
          q.add.removeAttribute('aria-busy');
          if (view !== mine) { return; }
          if (message) { q.error.textContent = message; return; }
          var button = mine.item.el.querySelector('[data-mk-add]');
          closeLayer();
          if (button) { flashAdded(button); }
        });
      });
    }

    /* ---------- Start ---------- */
    state = readUrl();
    draw(true);
    drawToggle();
    drawCols();
    showSelected();
    root.classList.remove('is-settling');
  }

  function init(scope) {
    var roots = all(scope, '[data-mk-catalog]');
    if (scope.matches && scope.matches('[data-mk-catalog]')) { roots.push(scope); }
    roots.forEach(function (root) {
      if (root.hasAttribute('data-mk-ready')) { return; }
      root.setAttribute('data-mk-ready', '');
      root.classList.add('mk-js');
      live.push({ root: root, app: new Catalog(root) });
    });
  }
  function clean(scope) {
    live = live.filter(function (entry) {
      if (!scope.contains(entry.root)) { return true; }
      entry.app.destroy();
      return false;
    });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', function () { init(document); }); } else { init(document); }
  document.addEventListener('shopify:section:load', function (e) { init(e.target); });
  document.addEventListener('shopify:section:unload', function (e) { clean(e.target); });
})();
