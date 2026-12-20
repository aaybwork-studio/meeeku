/* Meeeku catalog: filters, sorting and the category strip.
   Markup: sections/main-collection-product-grid.liquid. Cards, size tray and quick view: assets/mk-shelf.js (loaded first). */
(function () {
  'use strict';
  if (window.__mkCatalogLoaded || !window.MkShop) { return; }
  window.__mkCatalogLoaded = true;

  var MkShop = window.MkShop;
  var all = MkShop.all, make = MkShop.make, fill = MkShop.fill, DESKTOP = MkShop.DESKTOP, REDUCED = MkShop.REDUCED;
  var PARAMS = ['category', 'age', 'price', 'stock', 'sale', 'sort'];

  function roundMoney(cents) { return MkShop.money(cents).replace(/[.,]00(?!\d)/, ''); }
  function remember(key, value) { try { sessionStorage.setItem(key, value); } catch (e) {} }

  function Catalog(root) {
    var grid = root.querySelector('[data-mk-grid]');
    this.destroy = function () {};
    if (!grid) { root.classList.remove('is-settling'); return; }

    var visible = [];
    var shop = new MkShop(root, {
      list: function () { return visible; },
      // The product page can offer "Back to collection".
      leave: function () { remember('meeeku_collection_return_url', window.location.href); }
    });
    var items = shop.items, strings = shop.strings, on = shop.on;
    this.destroy = shop.destroy;
    visible = items;

    /* ---------- State ---------- */
    var sortSelect = root.querySelector('[data-mk-sort]');
    var panel = root.querySelector('[data-mk-panel]');
    var inputs = function (type) { return all(root, '[data-mk-filter="' + type + '"]'); };
    var state = blank();
    var shownOrder = 'featured';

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
        var tick = make('span', 'mk-cat-tick');
        tick.appendChild(shop.icon('check'));
        box.appendChild(tick);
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
      try { history[shop.designMode || shop.layerName() ? 'replaceState' : 'pushState'](history.state, '', next); } catch (e) {}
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
      shop.closeTray();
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
        btn.appendChild(shop.icon('close'));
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

    on(window, 'popstate', function () {
      var next = readUrl();
      if (urlFor(next) !== urlFor(state)) { state = next; draw(); }
    });
    on(DESKTOP, 'change', function () {
      if (shop.layerName() === 'sheet') { shop.closeLayer(); }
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
      shop.openLayer('sheet', toggleBtn, function () {
        root.classList.remove('is-sheet-open');
        panel.removeAttribute('role');
        panel.removeAttribute('aria-modal');
        drawToggle();
      }, panel);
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
        shop.signal.addEventListener('abort', function () { ro.disconnect(); });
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
      } else if (hit('[data-mk-sheet-close]')) {
        shop.closeLayer();
      }
    });

    /* ---------- Start ---------- */
    state = readUrl();
    draw(true);
    drawToggle();
    drawCols();
    showSelected();
    root.classList.remove('is-settling');
  }

  MkShop.mount('[data-mk-catalog]', function (root) { return new Catalog(root); });
})();
