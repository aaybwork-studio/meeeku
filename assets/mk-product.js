/* Meeeku product page: photos, size choice, adding to the bag, dialogs and the sticky bar.
   Markup: sections/main-product.liquid. Styles: mk-product.css. */
(function () {
  'use strict';
  if (window.__mkProductLoaded) { return; }
  window.__mkProductLoaded = true;

  var WIDE = window.matchMedia('(min-width: 750px)');
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
  var live = [];
  function all(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }

  function Product(root) {
    var data = {};
    try { data = JSON.parse(root.querySelector('[data-mk-data]').textContent); } catch (e) { return; }
    var text = data.strings, variants = data.variants;
    var base = root.getAttribute('data-root') || '/';
    if (base.slice(-1) !== '/') { base += '/'; }
    var abort = new AbortController();
    function one(sel) { return root.querySelector(sel); }
    function on(node, type, fn, opts) { if (node) { node.addEventListener(type, fn, Object.assign({ signal: abort.signal }, opts)); } }
    this.root = root;

    /* ---------- Back to the catalog page they came from ---------- */
    var back = one('[data-mk-back]');
    if (back) {
      try {
        var savedUrl = new URL(sessionStorage.getItem('meeeku_collection_return_url') || '');
        if (savedUrl.origin === location.origin && savedUrl.pathname.indexOf('/collections/') !== -1) {
          back.href = savedUrl.href;
          on(back, 'click', function (e) {
            // Straight from that page: the browser's own "back" also restores the scroll position
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || document.referrer !== savedUrl.href || history.length < 2) { return; }
            e.preventDefault();
            history.back();
          });
        }
      } catch (e) {}
    }

    /* ---------- Photos ---------- */
    var gallery = one('[data-mk-gallery]'), track = one('[data-mk-track]');
    var slides = all(root, '[data-mk-slide]'), thumbs = all(root, '[data-mk-thumb]'), dots = all(root, '.mk-pdp-pos__dots i');
    var thumbBox = one('[data-mk-thumbs]'), count = one('[data-mk-count]');
    var at = Math.max(0, slides.findIndex(function (s) { return s.classList.contains('is-active'); }));

    function mark(i) {
      at = i;
      gallery.style.setProperty('--i', i);
      slides.forEach(function (s, n) { s.classList.toggle('is-active', n === i); s.tabIndex = n === i ? 0 : -1; });
      dots.forEach(function (d, n) { d.classList.toggle('is-on', n === i); });
      thumbs.forEach(function (t, n) { if (n === i) { t.setAttribute('aria-current', 'true'); } else { t.removeAttribute('aria-current'); } });
      if (count) { count.textContent = (i + 1) + ' / ' + slides.length; }
      var img = slides[i] && slides[i].querySelector('img');
      if (img) { img.loading = 'eager'; }
      var t = thumbs[i];
      if (t && thumbBox && thumbBox.clientWidth) {
        thumbBox.scrollTo({ left: t.offsetLeft - (thumbBox.clientWidth - t.offsetWidth) / 2, top: t.offsetTop - (thumbBox.clientHeight - t.offsetHeight) / 2, behavior: REDUCED.matches ? 'auto' : 'smooth' });
      }
    }
    function slideTo(i, jump) {
      if (!WIDE.matches && track) { track.scrollTo({ left: i * track.clientWidth, behavior: jump || REDUCED.matches ? 'auto' : 'smooth' }); }
    }
    function show(i, jump) {
      if (slides.length < 2) { return; }
      i = (i + slides.length) % slides.length;
      if (i !== at) { mark(i); }
      slideTo(i, jump);
    }
    if (slides.length > 1) {
      thumbs.forEach(function (t, i) { on(t, 'click', function () { show(i); }); });
      on(one('[data-mk-prev]'), 'click', function () { show(at - 1); });
      on(one('[data-mk-next]'), 'click', function () { show(at + 1); });
      var settle;
      on(track, 'scroll', function () {
        if (WIDE.matches) { return; }
        clearTimeout(settle);
        settle = setTimeout(function () {
          var i = Math.round(track.scrollLeft / track.clientWidth);
          if (i !== at && slides[i]) { mark(i); }
        }, 60);
      }, { passive: true });
      on(one('.mk-pdp-stage'), 'keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') { return; }
        e.preventDefault();
        var held = document.activeElement && document.activeElement.hasAttribute('data-mk-slide');
        show(at + (e.key === 'ArrowRight' ? 1 : -1));
        if (held) { slides[at].focus({ preventScroll: true }); }
      });
      on(WIDE, 'change', function () { if (WIDE.matches) { track.scrollLeft = 0; } else { slideTo(at, true); } });
      mark(at);
      slideTo(at, true);
    }
    var sizer = window.ResizeObserver ? new ResizeObserver(function () {
      gallery.style.setProperty('--gallery-h', gallery.offsetHeight + 'px');
    }) : null;
    if (sizer) { sizer.observe(gallery); }

    /* ---------- Dialogs: the browser keeps focus inside and gives it back ---------- */
    function openDialog(dialog) {
      if (!dialog || dialog.open || !dialog.showModal) { return; }
      var gap = window.innerWidth - document.documentElement.clientWidth;
      dialog.showModal();
      document.documentElement.classList.add('mk-pdp-lock');
      if (gap > 0) { document.body.style.paddingRight = gap + 'px'; }
    }
    function unlock() {
      document.documentElement.classList.remove('mk-pdp-lock');
      document.body.style.paddingRight = '';
    }
    all(root, 'dialog').forEach(function (dialog) {
      on(dialog, 'close', unlock);
      on(dialog, 'click', function (e) {
        if (e.target === dialog || e.target.closest('[data-mk-close]')) { dialog.close(); }
      });
    });
    var guide = one('[data-mk-guide]');
    all(root, '[data-mk-guide-open]').forEach(function (b) { on(b, 'click', function () { openDialog(guide); }); });

    /* ---------- Full-screen photos ---------- */
    var viewer = one('[data-mk-viewer]');
    if (viewer) {
      var stage = one('[data-mk-viewer-stage]'), photo = one('[data-mk-viewer-zoom]'), big = photo.querySelector('img'), vCount = one('[data-mk-viewer-count]');
      var zoom = function (yes, x, y) {
        viewer.classList.toggle('is-zoomed', yes);
        photo.setAttribute('aria-pressed', String(yes));
        photo.setAttribute('aria-label', yes ? 'Zoom out' : 'Zoom in');
        if (yes) { stage.scrollTo((stage.scrollWidth - stage.clientWidth) * x, (stage.scrollHeight - stage.clientHeight) * y); }
      };
      var paint = function () {
        zoom(false);
        var small = slides[at].querySelector('img'), full = slides[at].href, mine = at;
        big.src = small.currentSrc || small.src;
        big.alt = small.alt;
        if (vCount) { vCount.textContent = slides.length > 1 ? (at + 1) + ' / ' + slides.length : ''; }
        var load = new Image();
        load.onload = function () { if (mine === at) { big.src = full; } };
        load.src = full;
        if (!REDUCED.matches && big.animate) { big.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease' }); }
      };
      var turn = function (by) { if (slides.length > 1) { show(at + by, true); paint(); } };
      slides.forEach(function (s, i) {
        on(s, 'click', function (e) {
          if (e.metaKey || e.ctrlKey || e.shiftKey || !viewer.showModal) { return; }
          e.preventDefault();
          if (i !== at) { mark(i); }
          openDialog(viewer);
          paint();
          photo.focus({ preventScroll: true });
        });
      });
      on(one('[data-mk-viewer-prev]'), 'click', function () { turn(-1); });
      on(one('[data-mk-viewer-next]'), 'click', function () { turn(1); });
      on(photo, 'click', function (e) {
        var box = photo.getBoundingClientRect(), keyed = e.detail === 0;
        zoom(!viewer.classList.contains('is-zoomed'), keyed ? 0.5 : (e.clientX - box.left) / box.width, keyed ? 0.5 : (e.clientY - box.top) / box.height);
      });
      on(viewer, 'keydown', function (e) {
        if (viewer.classList.contains('is-zoomed')) { return; }
        if (e.key === 'ArrowRight') { turn(1); } else if (e.key === 'ArrowLeft') { turn(-1); }
      });
      var sx = null, sy = 0;
      on(stage, 'touchstart', function (e) {
        sx = e.touches.length === 1 && !viewer.classList.contains('is-zoomed') ? e.touches[0].clientX : null;
        sy = e.touches[0].clientY;
      }, { passive: true });
      on(stage, 'touchmove', function (e) { if (e.touches.length > 1) { sx = null; } }, { passive: true });
      on(stage, 'touchend', function (e) {
        if (sx === null || (window.visualViewport && window.visualViewport.scale > 1.05)) { return; }
        var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        sx = null;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) { e.preventDefault(); turn(dx < 0 ? 1 : -1); }
      });
      on(viewer, 'close', function () { if (slides[at]) { slides[at].focus({ preventScroll: true }); } });
    }

    /* ---------- Choosing a size (and colour) ---------- */
    if (window.mkPdpSortSizes) { window.mkPdpSortSizes(root); }
    var groups = all(root, '[data-mk-option]'), error = one('[data-mk-error]');
    var idField = one('#MeeekuVariantIdInput'), qty = one('input[name="quantity"]');
    var priceBox = one('[data-mk-price]'), was = one('[data-mk-was]'), from = one('[data-mk-from]'), save = one('#MeeekuDisplayDiscountBadge');
    var buyNow = one('#MeeekuBuyNowBtn'), addButtons = all(root, '[data-mk-add]'), soldNote = one('[data-mk-soldout]');
    var bar = one('[data-mk-bar]'), barPrice = one('[data-mk-bar-price]'), barPick = one('[data-mk-bar-pick]'), barIdle = barPick ? barPick.textContent : '';
    var anyOpen = variants.some(function (v) { return v.available; });
    var current = null;

    function picked() {
      return groups.map(function (g) { var i = g.querySelector('input:checked'); return i ? i.value : null; });
    }
    function fits(v, picks) { return picks.every(function (p, i) { return p === null || v.options[i] === p; }); }
    function find(picks) {
      if (!groups.length) { return variants[0]; }
      if (picks.indexOf(null) !== -1) { return null; }
      return variants.filter(function (v) { return fits(v, picks); })[0] || null;
    }
    function drawOptions(picks) {
      groups.forEach(function (g, i) {
        g.classList.remove('is-missing');
        g.querySelector('[data-mk-picked]').textContent = picks[i] || '';
        all(g, '.mk-pdp-value').forEach(function (label) {
          var input = label.querySelector('input'), others = picks.slice();
          others[i] = input.value;
          var ever = variants.some(function (v) { return v.available && v.options[i] === input.value; });
          var open = variants.some(function (v) { return v.available && fits(v, others); });
          // Sold out everywhere: cannot be chosen. Sold out only with the other choice: choosing it clears that choice.
          input.disabled = !ever;
          label.classList.toggle('is-out', !open);
          label.querySelector('[data-mk-out]').textContent = open ? '' : ', ' + text.soldOut;
        });
      });
    }
    function drawPrice(v) {
      var now = one('#MeeekuDisplayPriceText'), mrp = one('#MeeekuDisplayMrpText');
      var changed = now.textContent.trim() !== v.price || (was.hidden ? '' : mrp.textContent.trim()) !== v.was || !from.hidden;
      all(priceBox, '.mk-pdp-price__ghost').forEach(function (g) { g.remove(); });
      if (changed && !REDUCED.matches && priceBox.animate) {
        // The old price fades out on top of the new one, so nothing moves
        var ghost = document.createElement('span'), parts = Array.prototype.slice.call(priceBox.children);
        ghost.className = 'mk-pdp-price mk-pdp-price__ghost';
        ghost.style.margin = '0';
        ghost.setAttribute('aria-hidden', 'true');
        parts.forEach(function (n) {
          var copy = n.cloneNode(true);
          copy.removeAttribute('id');
          all(copy, '[id]').forEach(function (x) { x.removeAttribute('id'); });
          ghost.appendChild(copy);
          n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease' });
        });
        priceBox.appendChild(ghost);
        ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease', fill: 'forwards' }).onfinish = function () { ghost.remove(); };
      }
      from.hidden = true;
      now.textContent = v.price;
      mrp.textContent = v.was;
      was.hidden = !v.was;
      save.hidden = !(v.percent > 0 && text.save);
      save.textContent = v.percent > 0 ? String(text.save || '').replace('[percent]', v.percent) : '';
      if (barPrice) { barPrice.textContent = v.price; }
    }
    function drawButtons() {
      var soldOut = !anyOpen || !!(current && !current.available);
      addButtons.forEach(function (b) {
        b.disabled = soldOut;
        b.querySelector('[data-mk-add-text]').textContent = soldOut ? text.soldOut : (text.add || (current || {}).price || one('#MeeekuDisplayPriceText').textContent);
      });
      if (buyNow) { buyNow.hidden = soldOut; buyNow.disabled = false; }
      if (soldNote) { soldNote.hidden = !soldOut; }
    }
    function choose(i) {
      var picks = picked();
      // Keep the latest choice; drop earlier ones it is not sold with
      if (i != null && !variants.some(function (v) { return v.available && fits(v, picks); })) {
        groups.forEach(function (g, n) {
          if (n === i || picks[n] === null || all(g, 'input').length === 1) { return; }
          g.querySelector('input:checked').checked = false;
          picks[n] = null;
        });
      }
      current = find(picks);
      drawOptions(picks);
      error.textContent = '';
      idField.disabled = !current;
      if (current) {
        idField.value = current.id;
        drawPrice(current);
        if (i != null && current.image >= 0) { show(current.image); }
      }
      if (barPick) { barPick.textContent = picks.some(Boolean) ? picks.filter(Boolean).join(', ') : barIdle; }
      drawButtons();
      if (i != null && groups.length) {
        try {
          var url = new URL(location.href);
          if (current) { url.searchParams.set('variant', current.id); } else { url.searchParams.delete('variant'); }
          history.replaceState(history.state, '', url.toString());
        } catch (e) {}
      }
    }
    groups.forEach(function (g, i) { on(g, 'change', function () { choose(i); }); });

    function askToChoose() {
      var picks = picked();
      var missing = groups.filter(function (g, i) { return picks[i] === null; });
      missing.forEach(function (g) { g.classList.add('is-missing'); });
      var names = missing.map(function (g) { return g.getAttribute('data-name'); }).join(', ');
      error.textContent = String(text.choose || 'Please choose a [option] first').replace('[option]', names);
      var first = missing[0] && missing[0].querySelector('input:not(:disabled)');
      if (first) {
        first.focus({ preventScroll: true });
        missing[0].scrollIntoView({ block: 'center', behavior: REDUCED.matches ? 'auto' : 'smooth' });
      }
    }

    /* ---------- Quantity ---------- */
    var minus = one('[data-mk-minus]'), plus = one('[data-mk-plus]');
    function setQty(n) {
      n = Math.min(99, Math.max(1, Math.round(Number(n)) || 1));
      qty.value = n;
      minus.disabled = n <= 1;
      plus.disabled = n >= 99;
      return n;
    }
    on(minus, 'click', function () { if (setQty(Number(qty.value) - 1) === 1) { plus.focus(); } });
    on(plus, 'click', function () { setQty(Number(qty.value) + 1); });
    on(qty, 'change', function () { setQty(qty.value); });

    /* ---------- Adding to the bag ---------- */
    var busy = false, timer;
    function state(value) {
      addButtons.forEach(function (b) { if (value) { b.setAttribute('data-state', value); } else { b.removeAttribute('data-state'); } });
    }
    function toastText() {
      var toast = document.getElementById('MeeekuCartToast');
      return toast && toast.classList.contains('show') ? toast.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim() : '';
    }
    // Resolves to '' when it worked, or to the message to show
    function send(n) {
      var failed = text.error || 'Please try again.';
      if (n > 1 || typeof window.meeekuAddToCartCatalog !== 'function') {
        // The shared cart function adds one piece. For more, one request keeps it all or nothing.
        return fetch(base + 'cart/add.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ id: current.id, quantity: n })
        }).then(function (res) {
          if (!res.ok) { return res.json().catch(function () { return {}; }).then(function (err) { return err.description || err.message || failed; }); }
          if (typeof window.openMeeekuCart === 'function') { window.openMeeekuCart(); } else { location.href = base + 'cart'; }
          return '';
        }).catch(function () { return failed; });
      }
      var img = one('#MeeekuMainPdpImage');
      return Promise.resolve(window.meeekuAddToCartCatalog(
        root.getAttribute('data-title') || '', current.price, img ? img.src : '', String(current.id), groups.length ? current.title : '', root.getAttribute('data-handle') || ''
      )).then(function (ok) { return ok === true ? '' : (toastText() || failed); }, function () { return failed; });
    }
    function add() {
      if (busy) { return Promise.resolve(false); }
      if (!current && anyOpen) { askToChoose(); return Promise.resolve(false); }
      if (!current || !current.available) { return Promise.resolve(false); }
      busy = true;
      error.textContent = '';
      return send(setQty(qty.value)).then(function (message) {
        busy = false;
        error.textContent = message;
        return !message;
      });
    }
    function addToBag() {
      var going = !busy && current && current.available;
      if (going) { clearTimeout(timer); state('busy'); }
      add().then(function (ok) {
        if (!going) { return; }
        state(ok ? 'done' : '');
        if (ok) { timer = setTimeout(function () { state(''); }, 1600); }
      });
    }
    on(one('#MeeekuPdpNativeForm'), 'submit', function (e) { e.preventDefault(); addToBag(); });
    on(one('[data-mk-bar-add]'), 'click', addToBag);
    on(buyNow, 'click', function () {
      add().then(function (ok) {
        if (!ok) { return; }
        if (typeof window.meeekuProceedToCheckout === 'function') { window.meeekuProceedToCheckout(buyNow); } else { location.href = base + 'checkout'; }
      });
    });
    // Back from checkout: the shared cart code re-enables the buttons, so draw the right state again
    on(window, 'pageshow', function (e) { if (e.persisted) { setTimeout(function () { state(''); choose(null); }, 0); } });

    /* ---------- Sticky bar on phones ---------- */
    var mainAdd = one('#MeeekuAddBtn'), watcher = null;
    if (bar && mainAdd && window.IntersectionObserver) {
      var header = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--meeeku-header-height'), 10) || 100;
      watcher = new IntersectionObserver(function (entries) {
        var last = entries[entries.length - 1];
        var yes = !last.isIntersecting && last.boundingClientRect.bottom < window.innerHeight / 2;
        bar.classList.toggle('is-on', yes);
        bar.inert = !yes;
        document.documentElement.classList.toggle('mk-pdp-has-bar', yes);
      }, { rootMargin: '-' + header + 'px 0px 0px 0px' });
      watcher.observe(mainAdd);
    }

    /* ---------- "Fabric: ..." lines: the words stay as they are, only wrapped for layout ---------- */
    all(root, '[data-mk-copy] li').forEach(function (li) {
      var first = li.firstChild;
      if (!first || first.nodeType !== 3 || li.querySelector('ul, ol, p, div, table')) { return; }
      var m = /^\s*[^:]{2,28}:(?=\s)/.exec(first.nodeValue);
      if (!m) { return; }
      var rest = first.splitText(m[0].length), name = document.createElement('b'), value = document.createElement('span');
      name.appendChild(first);
      for (var n = rest; n;) { var next = n.nextSibling; value.appendChild(n); n = next; }
      li.appendChild(name);
      li.appendChild(value);
      li.classList.add('is-pair');
    });

    setQty(qty.value);
    choose(null);

    this.openBlock = function (target) {
      if (target === guide) { openDialog(guide); }
      if (target.tagName === 'DETAILS') { target.open = true; }
    };
    this.closeBlock = function (target) { if (target === guide && guide.open) { guide.close(); } };
    this.destroy = function () {
      abort.abort();
      clearTimeout(timer);
      if (sizer) { sizer.disconnect(); }
      if (watcher) { watcher.disconnect(); }
      document.documentElement.classList.remove('mk-pdp-has-bar');
      unlock();
    };
  }

  function start(scope) {
    all(scope, '[data-mk-pdp]').forEach(function (root) {
      if (live.some(function (p) { return p.root === root; })) { return; }
      var p = new Product(root);
      if (p.destroy) { live.push(p); }
    });
  }
  function within(target, fn) { live.forEach(function (p) { if (target.contains(p.root) || p.root.contains(target)) { fn(p); } }); }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', function () { start(document); }); } else { start(document); }
  document.addEventListener('shopify:section:load', function (e) { start(e.target); });
  document.addEventListener('shopify:section:unload', function (e) {
    within(e.target, function (p) { p.destroy(); });
    live = live.filter(function (p) { return !e.target.contains(p.root); });
  });
  document.addEventListener('shopify:block:select', function (e) { within(e.target, function (p) { p.openBlock(e.target); }); });
  document.addEventListener('shopify:block:deselect', function (e) { within(e.target, function (p) { p.closeBlock(e.target); }); });
})();
