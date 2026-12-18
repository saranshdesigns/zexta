/* ZEXTA website. One file: the Play link, the consent bar, the Meta Pixel (only after Accept), scroll-in.
   The logic is tested in ../website-tests/site.test.js (node --test website-tests/). */
(function (root) {
  'use strict';

  // The owner's Meta Pixel ID (public by nature). Empty: no consent bar, nothing from Meta ever loads.
  var PIXEL_ID = '';

  var CONSENT_KEY = 'zexta-consent';
  var PLAY = 'https://play.google.com/store/apps/details';
  var UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

  // The Play link for a page address. Only the five utm_* tags are read; URLSearchParams encodes every value.
  function playHref(search) {
    var from = new URLSearchParams(search || '');
    var tags = new URLSearchParams();
    UTM.forEach(function (k) {
      var v = from.get(k);
      if (v) tags.set(k, v);
    });
    if (!tags.has('utm_source')) tags.set('utm_source', 'website');
    var out = new URLSearchParams();
    out.set('id', 'com.satya.zexta');
    out.set('referrer', tags.toString());
    tags.forEach(function (v, k) { out.set(k, v); });
    return PLAY + '?' + out.toString();
  }

  function consentAction(stored, pixelId) {
    if (!pixelId) return 'skip';
    if (stored === 'granted') return 'load';
    if (stored === 'denied') return 'skip';
    return 'ask';
  }

  function readChoice(storage) {
    try {
      var v = storage.getItem(CONSENT_KEY);
      return v === 'granted' || v === 'denied' ? v : null;
    } catch (e) { return null; } // storage blocked (private mode): ask again next visit
  }

  function saveChoice(storage, choice) {
    if (choice !== 'granted' && choice !== 'denied') return false;
    try { storage.setItem(CONSENT_KEY, choice); return true; } catch (e) { return false; }
  }

  // Meta's base code, manual-only mode (autoConfig off: no automatic button or form events). No image pixel.
  function loadPixel(win, doc, pixelId) {
    if (!pixelId || win.fbq) return false;
    var n = win.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    };
    if (!win._fbq) win._fbq = n;
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
    var t = doc.createElement('script');
    t.async = true;
    t.src = 'https://connect.facebook.net/en_US/fbevents.js';
    var s = doc.getElementsByTagName('script')[0];
    s.parentNode.insertBefore(t, s);
    win.fbq('set', 'autoConfig', false, pixelId);
    win.fbq('init', pixelId);
    win.fbq('track', 'PageView');
    return true;
  }

  function trackPlay(win, campaign) {
    if (typeof win.fbq === 'function') win.fbq('trackCustom', 'PlayStoreClick', { campaign: campaign });
  }

  var api = { playHref: playHref, consentAction: consentAction, readChoice: readChoice, saveChoice: saveChoice, loadPixel: loadPixel, trackPlay: trackPlay };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof document === 'undefined') return;

  // ---------- the page ----------
  var doc = document, html = doc.documentElement;
  html.classList.add('js');
  var storage = null;
  try { storage = root.localStorage; } catch (e) { /* blocked: readChoice and saveChoice cope with null */ }
  var $$ = function (sel) { return Array.prototype.slice.call(doc.querySelectorAll(sel)); };

  // Play buttons: carry the ad tags through; a tap is counted only after Accept. The link opens by itself.
  var campaign = new URLSearchParams(location.search).get('utm_campaign') || '';
  $$('a[data-play]').forEach(function (a) {
    a.href = playHref(location.search);
    a.addEventListener('click', function () {
      if (readChoice(storage) === 'granted') trackPlay(root, campaign);
    });
  });

  // Consent bar, built here so it exists only when there is something to ask.
  var bar = null, opener = null;
  function closeBar() {
    if (!bar) return;
    bar.remove(); bar = null;
    html.style.removeProperty('--bar-h');
    if (opener) { opener.focus(); opener = null; }
  }
  function choose(choice) {
    saveChoice(storage, choice);
    if (choice === 'granted') {
      // already loaded and then declined on this page: loadPixel does nothing, so give consent back
      if (!loadPixel(root, doc, PIXEL_ID) && typeof root.fbq === 'function') root.fbq('consent', 'grant');
    }
    else if (typeof root.fbq === 'function') root.fbq('consent', 'revoke'); // stop at once; next load nothing loads
    closeBar();
  }
  function button(label, choice) {
    var b = doc.createElement('button');
    b.type = 'button'; b.className = 'btn btn-quiet'; b.textContent = label;
    b.addEventListener('click', function () { choose(choice); });
    return b;
  }
  function openBar(from) {
    if (bar) return;
    opener = from || null;
    bar = doc.createElement('section');
    bar.className = 'consent';
    bar.setAttribute('aria-label', 'Cookie choice');
    var p = doc.createElement('p');
    p.textContent = 'This site uses the Meta Pixel to measure its ads. It loads only if you accept.';
    var row = doc.createElement('div');
    row.className = 'consent-row';
    row.appendChild(button('Decline', 'denied'));
    row.appendChild(button('Accept', 'granted'));
    bar.appendChild(p); bar.appendChild(row);
    doc.body.appendChild(bar);
    html.style.setProperty('--bar-h', bar.offsetHeight + 'px'); // the footer makes room, so nothing sits under the bar
    if (from) row.firstChild.focus();
  }
  if (PIXEL_ID) {
    var action = consentAction(readChoice(storage), PIXEL_ID);
    if (action === 'load') loadPixel(root, doc, PIXEL_ID);
    if (action === 'ask') openBar();
    $$('[data-cookie-settings]').forEach(function (b) {
      b.hidden = false;
      b.addEventListener('click', function () { openBar(b); });
    });
  }

  // Scroll-in: a block rises once as it comes on screen. No observer: everything simply shows.
  var blocks = $$('[data-reveal]');
  if ('IntersectionObserver' in root) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    blocks.forEach(function (b) { io.observe(b); });
  } else {
    blocks.forEach(function (b) { b.classList.add('in'); });
  }

  // How it works: the step in the middle of the screen picks the pinned phone's screen. No observer: step 1 stays.
  var story = doc.querySelector('[data-story]');
  if (story && 'IntersectionObserver' in root) {
    var so = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) story.setAttribute('data-step', en.target.getAttribute('data-step-n')); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    $$('[data-step-n]').forEach(function (li) { so.observe(li); });
  }

  // Hero phone: the loop rests while it is off screen, and the pause button stops it for good.
  var phone = doc.querySelector('.phone'), pause = doc.querySelector('[data-pause]');
  if (phone && 'IntersectionObserver' in root) {
    new IntersectionObserver(function (entries) {
      phone.classList.toggle('off', !entries[0].isIntersecting);
    }).observe(phone);
  }
  if (phone && pause) {
    pause.hidden = false;
    pause.addEventListener('click', function () {
      var paused = phone.classList.toggle('paused');
      pause.setAttribute('aria-pressed', paused);
    });
  }
})(typeof window !== 'undefined' ? window : this);
