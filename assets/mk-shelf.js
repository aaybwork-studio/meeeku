/* Meeeku product cards: add to bag, size tray and quick view.
   Used everywhere the card in snippets/mk-catalog-card.liquid is shown.
   A root needs: class "mk-shop", data-mk-grid with the cards, and the pieces from snippets/mk-shelf-tools.liquid.
   [data-mk-shelf] roots start by themselves. The catalog (assets/mk-catalog.js) builds on MkShop and adds filters. */
(function () {
  'use strict';
  if (window.MkShop) { return; }

  var DESKTOP = window.matchMedia('(min-width: 990px)');
  var HOVER = window.matchMedia('(hover: hover) and (pointer: fine)');
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');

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
  function fill(template, values) {
    return String(template || '').replace(/\[(\w+)\]/g, function (m, key) { return key in values ? values[key] : m; });
  }
  function shortSize(text) {
    var s = String(text).replace(/\s?months?/i, 'M').replace(/\s?years?/i, 'Y').trim();
    return s.length < 7 ? s.toUpperCase() : s;
  }
  // A shop root carries its icons in one <template>, drawn by snippets/mk-icon.liquid.
  function iconFrom(root, name) {
    var box = root.querySelector('template[data-mk-icons]');
    var svg = box && box.content.querySelector('.mk-i--' + name);
    return svg ? svg.cloneNode(true) : document.createTextNode('');
  }

  /* PARSER-START */
  // Turns a size label into a range of months: {from, to} or null when it can't be read.
  // "0-6M", "6 - 12 M", "12–18M", "2-3Y", "1-2 years", "18-24 Months", "5-6" (years), "2-3Y / Red", "3Y" (= 36-48)
  function meeekuParseSizeRange(text) {
    var s = String(text == null ? '' : text).toLowerCase().replace(/[\u2010-\u2015\u2212]/g, '-');
    var unit = '(?:(months?|mos?|m|years?|yrs?|y)(?![a-z]))?';
    var num = '(\\d+(?:\\.\\d+)?)';
    var rangeRe = new RegExp(num + '\\s*' + unit + '\\s*(?:-|\\bto\\b)\\s*' + num + '\\s*' + unit);
    var singleRe = new RegExp(num + '\\s*(months?|mos?|m|years?|yrs?|y)(?![a-z])');
    function factor(u) { return /^m/.test(u) ? 1 : 12; }
    var m = rangeRe.exec(s);
    if (m) {
      var u1 = m[2], u2 = m[4];
      if (!u1 && !u2) { u1 = u2 = 'y'; }
      else if (!u1) { u1 = u2; }
      else if (!u2) { u2 = u1; }
      var from = parseFloat(m[1]) * factor(u1);
      var to = parseFloat(m[3]) * factor(u2);
      if (to < from) { return null; }
      return { from: from, to: to };
    }
    m = singleRe.exec(s);
    if (m) {
      var f = factor(m[2]);
      var n = parseFloat(m[1]) * f;
      return { from: n, to: n + f };
    }
    return null;
  }
  /* PARSER-END */
  window.meeekuParseSizeRange = meeekuParseSizeRange;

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

  /* hooks (all optional): list() = products for previous/next, leave() = runs before the product page opens,
     press() = runs after a card button opened something. */
  function MkShop(root, options) {
    var grid = root.querySelector('[data-mk-grid]');
    var strings = {};
    try { strings = JSON.parse(root.querySelector('[data-mk-strings]').textContent); } catch (e) {}
    var base = root.getAttribute('data-root') || '/';
    if (base.slice(-1) !== '/') { base += '/'; }
    var designMode = !!(window.Shopify && window.Shopify.designMode);
    var abort = new AbortController();
    var on = function (node, type, fn) { if (node) { node.addEventListener(type, fn, { signal: abort.signal }); } };
    var parse = meeekuParseSizeRange;
    var icon = function (name) { return iconFrom(root, name); };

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
        if (!x.open) { li.appendChild(make('span', 'visually-hidden', ' ' + strings.soldOut || '')); }
        list.appendChild(li);
      });
      if (sorted.length > 4) { list.appendChild(make('li', 'is-more', '+' + (sorted.length - 4))); }
    });

    var hooks = Object.assign({ list: function () { return items; }, leave: function () {} }, options);

    /* ---------- Layers: quick view, and the filter sheet in the catalog ---------- */
    // Opening adds a history entry, so the phone's Back button closes the layer instead of leaving the page.
    var layer = null;
    function openLayer(name, opener, close, trap) {
      layer = { name: name, opener: opener, close: close, trap: trap, url: window.location.href, scroll: window.scrollY };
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
    on(window, 'popstate', function () { if (layer) { closeLayer(true); } });
    on(document, 'keydown', function (e) {
      if (e.key === 'Escape') {
        if (layer) { e.preventDefault(); closeLayer(); }
        else if (tray) { var b = tray.button; closeTray(); b.focus(); }
      } else if (layer) {
        trapFocus(layer.trap, e);
      }
    });
    on(DESKTOP, 'change', function () { closeTray(); });

    on(root, 'click', function (e) {
      var node;
      if (e.target.closest('[data-mk-qv-close]')) { closeLayer(); }
      else if ((node = e.target.closest('[data-mk-view]'))) { openQuickView(itemOf(node), node); }
      else if ((node = e.target.closest('[data-mk-add]'))) { startAdd(itemOf(node), node); }
      else if (e.target.closest('a[href*="/products/"]')) { hooks.leave(); }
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
      var close = make('button', 'mk-cat-icon-btn mk-icon-hit');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close sizes');
      close.appendChild(icon('close'));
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
      if (!qv) { hooks.leave(); window.location.href = item.url; return; }
      closeTray();
      openLayer('quick-view', opener, function () { qv.hidden = true; view = null; }, q.panel);
      qv.hidden = false;
      showItem(item, hooks.list().slice());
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
            clearMissing();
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
    function clearMissing() { all(q.options, '.is-missing').forEach(function (g) { g.classList.remove('is-missing'); }); }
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
          clearMissing();
          var groups = all(q.options, 'fieldset');
          missing.forEach(function (o) { groups[view.options.indexOf(o)].classList.add('is-missing'); });
          var input = groups[view.options.indexOf(missing[0])].querySelector('input:not(:disabled)');
          if (input) {
            input.focus({ preventScroll: true });
            input.closest('fieldset').scrollIntoView({ block: 'center', behavior: REDUCED.matches ? 'auto' : 'smooth' });
          }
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

    this.items = items;
    this.strings = strings;
    this.designMode = designMode;
    this.on = on;
    this.signal = abort.signal;
    this.icon = icon;
    this.openLayer = openLayer;
    this.closeLayer = closeLayer;
    this.layerName = function () { return layer ? layer.name : ''; };
    this.closeTray = closeTray;
    this.destroy = function () {
      abort.abort();
      document.documentElement.classList.remove('mk-cat-lock');
    };
  }

  /* ---------- Sideways shelf: arrows on larger screens ---------- */
  function arrows(root, shop) {
    var track = root.querySelector('[data-mk-track]');
    var box = root.querySelector('[data-mk-arrows]');
    if (!track || !box) { return; }
    var prev = box.querySelector('[data-mk-move="-1"]'), next = box.querySelector('[data-mk-move="1"]');
    function draw() {
      var max = track.scrollWidth - track.clientWidth;
      box.hidden = max < 8;
      prev.disabled = track.scrollLeft < 8;
      next.disabled = track.scrollLeft > max - 8;
    }
    shop.on(box, 'click', function (e) {
      var btn = e.target.closest('[data-mk-move]'), card = track.firstElementChild;
      if (!btn || !card) { return; }
      var gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      var one = card.getBoundingClientRect().width + gap;
      var page = Math.max(1, Math.floor((track.clientWidth + gap + 2) / one));
      track.scrollBy({ left: Number(btn.getAttribute('data-mk-move')) * page * one, behavior: REDUCED.matches ? 'auto' : 'smooth' });
    });
    shop.on(track, 'scroll', draw);
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(draw);
      ro.observe(track);
      shop.signal.addEventListener('abort', function () { ro.disconnect(); });
    }
    draw();
  }

  /* ---------- Headings and first rows rise gently the first time they scroll in ----------
     Nothing is hidden beforehand, so the page is complete without this. */
  function rise(scope) {
    if (REDUCED.matches || !window.IntersectionObserver || !Element.prototype.animate) { return; }
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) { return; }
        seen.unobserve(entry.target);
        entry.target.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      });
    });
    all(scope, '[data-mk-rise]').forEach(function (node) {
      // Only what is still below the screen. Anything already in view stays still.
      if (node.getBoundingClientRect().top > window.innerHeight) { seen.observe(node); }
    });
  }

  /* ---------- Start and stop, also when the theme editor redraws a section ---------- */
  function mount(selector, create) {
    var live = [];
    function init(scope) {
      var roots = all(scope, selector);
      if (scope.matches && scope.matches(selector)) { roots.push(scope); }
      roots.forEach(function (root) {
        if (root.hasAttribute('data-mk-ready')) { return; }
        root.setAttribute('data-mk-ready', '');
        root.classList.add('mk-js');
        live.push({ root: root, app: create(root) });
      });
    }
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', function () { init(document); }); } else { init(document); }
    document.addEventListener('shopify:section:load', function (e) { init(e.target); });
    document.addEventListener('shopify:section:unload', function (e) {
      live = live.filter(function (entry) {
        if (!e.target.contains(entry.root)) { return true; }
        entry.app.destroy();
        return false;
      });
    });
  }

  MkShop.all = all;
  MkShop.make = make;
  MkShop.money = money;
  MkShop.fill = fill;
  MkShop.DESKTOP = DESKTOP;
  MkShop.REDUCED = REDUCED;
  MkShop.mount = mount;
  window.MkShop = MkShop;

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', function () { rise(document); }); } else { rise(document); }

  mount('[data-mk-shelf]', function (root) {
    var shop = new MkShop(root);
    arrows(root, shop);
    return shop;
  });
})();
