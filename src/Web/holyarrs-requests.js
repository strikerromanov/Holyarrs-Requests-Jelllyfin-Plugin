/* HolyArrs Requests: request movies and shows (by season) straight from Jellyfin.
   Search page: "Request from HolyArrs" results, or Discover rows when the box is empty.
   Movie and show pages: "More like this to request", download progress, and (admins) a link to HolyArrs.
   Home tabs: Requests (downloads and requests) and Calendar (upcoming episodes and release dates). */
(function () {
    'use strict';
    if (window.__holyArrsRequests) return;
    window.__holyArrsRequests = true;

    var P = 'har';
    var SEARCH_ID = 'holyarrs-requests-section';
    var SIMILAR_ID = 'holyarrs-similar-section';
    var state = { searchKey: null, detailsKey: null, timer: null, seq: 0 };
    var cache = {};
    var CACHE_LIMIT = 128;

    // The server expands these include markers in order, within this one closure.

    /* include styles.js */
    function api() { return window.ApiClient; }

    // Jellyfin's own icon font: some TVs have no ✕ in theirs.
    function closeButton() {
        var x = el('button', 'har-close');
        x.type = 'button';
        x.setAttribute('aria-label', 'Close');
        var i = el('span', 'material-icons close');
        i.setAttribute('aria-hidden', 'true');
        x.appendChild(i);
        return x;
    }

    /* ---------- devices ---------- */

    // Jellyfin puts layout-tv / layout-mobile / layout-desktop on <html>.
    function isTv() { return document.documentElement.classList.contains('layout-tv'); }
    function isTouch() {
        return document.documentElement.classList.contains('layout-mobile') ||
            (window.matchMedia && window.matchMedia('(hover: none)').matches);
    }
    function tapWord() { return isTv() ? 'Select' : isTouch() ? 'Tap' : 'Click'; }

    function focusEl(e) {
        if (!e) return;
        try { e.focus({ preventScroll: !isTv() }); } catch (x) { e.focus(); }
    }

    // Remote "Back" keys on webOS (461), Tizen (10009) and others, plus Escape.
    function isBackKey(e) {
        var k = e.key, c = e.keyCode;
        if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack' || k === 'XF86Back' || c === 27 || c === 461 || c === 10009) return true;
        if (k === 'Backspace' || c === 8) {
            var t = e.target, tag = t && t.tagName;
            return !(tag === 'INPUT' && /^(text|search|email|url|password|number)$/i.test(t.type)) && tag !== 'TEXTAREA' && !(t && t.isContentEditable);
        }
        return false;
    }

    function request(method, path, body) {
        var c = api();
        var opts = { method: method, headers: { 'Authorization': 'MediaBrowser Token="' + c.accessToken() + '"', 'Accept': 'application/json' } };
        if (body) {
            opts.headers['Content-Type'] = 'application/json';
            opts.body = JSON.stringify(body);
        }
        return fetch(c.getUrl(path), opts).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (!r.ok) throw new Error((j && j.error) || ('Error ' + r.status));
                return j;
            });
        });
    }

    function cached(key, ttlMs, fn) {
        var hit = cache[key];
        if (hit && Date.now() - hit.at < ttlMs) return hit.p;
        // Keys have non-numeric prefixes, so Object.keys returns them in insertion order.
        if (hit) delete cache[key];
        var keys = Object.keys(cache);
        if (keys.length >= CACHE_LIMIT) delete cache[keys[0]];
        var p = fn().catch(function (e) {
            // A previous request may fail after invalidation and a successful retry.
            if (cache[key] && cache[key].p === p) delete cache[key];
            throw e;
        });
        cache[key] = { at: Date.now(), p: p };
        return p;
    }

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    /* include language.js */
    // Jellyfin 12 has no AMD "toast" module any more, so draw our own (announced to screen readers).
    function toast(text, onClick, ms) {
        var old = document.querySelector('.har-toast');
        if (old) old.remove();
        var t = el(onClick ? 'button' : 'div', 'har-toast', text);
        t.setAttribute('role', 'status');
        t.setAttribute('aria-live', 'polite');
        t.style.cssText = 'position:fixed;left:50%;bottom:2em;transform:translateX(-50%);max-width:90vw;box-sizing:border-box;background:rgba(20,20,20,.94);color:#fff;border:0;padding:.85em 1.3em;border-radius:.6em;z-index:99999;font:inherit;font-size:.95em;text-align:left;box-shadow:0 .4em 1.2em rgba(0,0,0,.45);' + (onClick ? 'cursor:pointer;' : '');
        if (onClick) { t.type = 'button'; t.onclick = function () { t.remove(); onClick(); }; }
        document.body.appendChild(t);
        setTimeout(function () { t.remove(); }, ms || 3500);
    }

    function openInJellyfin(id) {
        closeModal(true);
        // Go through Jellyfin's own router, as Jellyfin's cards do; a bare hash change can leave a blank page.
        var page = window.Emby && window.Emby.Page;
        var serverId = api().serverId();
        try {
            if (page && typeof page.showItem === 'function') { page.showItem(id, serverId); return; }
            if (page && typeof page.show === 'function') { page.show('/details?id=' + id + '&serverId=' + serverId); return; }
        } catch (e) { /* fall back to the hash below */ }
        window.location.hash = '#/details?id=' + id + '&serverId=' + serverId;
    }

    function forgetCaches() { cache = {}; }

    /* include cards.js */
    /* include modal.js */
    /* include seasons.js */
    /* include requests.js */
    /* include reports.js */
    /* include notifications.js */
    /* include downloads.js */
    /* include buttons.js */
    /* include notices.js */
    /* include problems.js */
    /* include browse.js */
    /* include admin.js */
    /* include people.js */
    /* ---------- settings the server shares ---------- */

    function getInfo() {
        return cached('info', 300000, function () { return request('GET', 'HolyArrsRequests/Info'); });
    }

    /* include calendar.js */
    /* include progress.js */
    /* include details.js */
    /* include search.js */
    /* include similar.js */
    /* include home.js */

    function authenticated() {
        var c = api();
        return !!(c && c.accessToken && c.accessToken());
    }

    function tick() {
        if (document.hidden || !authenticated()) { resetSearch(); return; }
        var hash = window.location.hash || '';
        if (/#\/search/i.test(hash)) { addStyle(); tickSearch(); } else resetSearch();
        if (/#\/details/i.test(hash)) { addStyle(); tickDetails(); tickDetailsExtras(); } else { state.detailsKey = null; }
        if (!info && !state.infoLoading) {
            state.infoLoading = true;
            getInfo().then(function (i) { info = i; }).catch(function () { state.infoLoading = false; });
        }
        ensureRequestsTab();
        if (/^#\/home/i.test(hash) || hash === '' || hash === '#/') tickHome();
    }

    // Input and navigation react immediately. Poll for delayed Jellyfin mounts and TV keyboards.
    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    document.addEventListener('input', function (e) {
        if (!document.hidden && /#\/search/i.test(window.location.hash) &&
            e.target.matches && e.target.matches(SEARCH_INPUT) && authenticated()) tickSearch();
    }, true);
    setInterval(function () { if (!document.hidden && authenticated()) { tickViews(); tickProgress(); tickNotices(); } }, 1000);
    window.addEventListener('hashchange', function () { closeModal(true); state.personFor = null; tick(); });
})();
