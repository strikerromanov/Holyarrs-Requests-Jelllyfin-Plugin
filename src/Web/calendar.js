    /* ---------- Calendar tab ---------- */

    var calViews = [];
    var CAL_KIND = { cinema: 'In cinemas', digital: 'Digital release', physical: 'On disc' };
    var CAL_FILTERS = [['all', 'All'], ['show', 'Shows'], ['movie', 'Movies']];

    function two(n) { return (n < 10 ? '0' : '') + n; }
    function localKey(d) { return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }

    // Episodes with an exact air time land on the viewer's own day; dates without a time stay on their air day.
    function calDay(e) {
        if (e.timed && e.date) { var t = new Date(e.date); if (!isNaN(t)) return localKey(t); }
        return e.airDay || (e.date || '').slice(0, 10);
    }

    function dayLabel(key) {
        var p = key.split('-');
        var d = new Date(+p[0], +p[1] - 1, +p[2]);
        var now = new Date();
        var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        var diff = Math.round((d - today) / 86400000);
        if (diff === 0) return 'Today';
        if (diff === 1) return 'Tomorrow';
        if (diff === -1) return 'Yesterday';
        try { return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }); } catch (x) { return d.toDateString(); }
    }

    function wide(src, name) {
        var t = el('div', 'har-wide');
        if (src) { var i = el('img'); i.loading = 'lazy'; i.alt = ''; i.src = src; t.appendChild(i); }
        else t.appendChild(el('span', null, (name || '?').charAt(0).toUpperCase()));
        return t;
    }

    function calendarHasItem(e) {
        return e.state === 'in_library' || e.state === 'better_wanted';
    }

    function calendarMissing(e, past) {
        return past && !calendarHasItem(e) && e.state !== 'not_out_yet';
    }

    function calendarCard(e, past, hideSpoilers) {
        var c = el('button', 'har-cal' + (past ? ' har-past' : ''));
        c.type = 'button';
        var isEp = e.kind === 'episode';
        var hidden = isEp && hideSpoilers;
        var img = hidden ? e.poster : e.image;
        if (!hidden && !img && e.jellyfinId) { try { img = api().getUrl('Items/' + e.jellyfinId + '/Images/Backdrop', { maxWidth: 400, quality: 85 }); } catch (x) { /* none */ } }
        c.appendChild(wide(img || e.poster, e.name));
        var b = el('div', 'har-cal-body');
        b.appendChild(el('div', 'har-dl-title', isEp ? (e.name || 'Unknown') : nameYear(e.name, e.year)));
        var sub = isEp ? 'S' + e.season + ' · E' + e.episode + (!hidden && e.episodeName ? ' · ' + e.episodeName : '') : CAL_KIND[e.kind] || '';
        b.appendChild(el('div', 'har-rq-meta', sub));
        var line = [];
        if (e.timed && e.date) { try { line.push(new Date(e.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })); } catch (x) { /* skip */ } }
        if (e.network) line.push(e.network);
        if (e.runtime) line.push(e.runtime + ' min');
        if (line.length) b.appendChild(el('div', 'har-cal-line', line.join(' · ')));
        if (calendarHasItem(e)) b.appendChild(el('span', 'har-pill har-st-ok', 'In library'));
        else if (calendarMissing(e, past)) b.appendChild(el('span', 'har-pill har-st-wait', 'Not here yet'));
        c.appendChild(b);
        c.setAttribute('aria-label', (e.name || '') + ', ' + sub + ', ' + dayLabel(calDay(e)));
        c.onclick = function () {
            var id = e.episodeJellyfinId || e.jellyfinId;
            if (id) { openInJellyfin(id); return; }
            openModal({ kind: e.titleKind, tmdbId: e.tmdbId, name: e.name, year: e.year, poster: e.poster, status: 'requested' }, null, c);
        };
        return c;
    }

    function chipButton(label, on, fn) {
        var s = el('button', 'har-chip' + (on ? ' har-on' : ''), label);
        s.type = 'button';
        s.setAttribute('aria-pressed', on ? 'true' : 'false');
        s.onclick = fn;
        return s;
    }

    function renderCalendar(cv) {
        var root = cv.root;
        var d = cv.data;
        root.innerHTML = '';
        var head = el('div', 'har-act-head');
        head.appendChild(el('h2', null, 'Calendar'));
        var tools = el('div', 'har-act-tools');
        var fr = lang() === 'fr';
        function control(parent, key, label, active, change) {
            var btn = chipButton(label, active, function () {
                var focused = document.activeElement === btn;
                change();
                renderCalendar(cv);
                if (focused) focusEl(root.querySelector('[data-cal="' + key + '"]'));
            });
            btn.dataset.cal = key;
            parent.appendChild(btn);
        }
        var seg = el('div', 'har-seg');
        CAL_FILTERS.forEach(function (f) {
            control(seg, f[0], f[1], cv.filter === f[0], function () {
                if (cv.filter !== f[0]) cv.kind = '';
                cv.filter = f[0];
            });
        });
        tools.appendChild(seg);
        if (cv.filter === 'movie') {
            Object.keys(CAL_KIND).forEach(function (kind) {
                control(tools, kind, CAL_KIND[kind], cv.kind === kind, function () { cv.kind = cv.kind === kind ? '' : kind; });
            });
        } else if (cv.filter === 'show') {
            control(tools, 'premieres', fr ? 'Débuts de saison' : 'Season premieres', cv.kind === 'premieres',
                function () { cv.kind = cv.kind ? '' : 'premieres'; });
        }
        control(tools, 'past', 'Past 2 weeks', cv.past, function () { cv.past = !cv.past; cv.missing = false; });
        if (cv.past) {
            control(tools, 'missing', fr ? 'Manquants uniquement' : 'Missing only', cv.missing, function () { cv.missing = !cv.missing; });
        }
        if (cv.filter !== 'movie') {
            control(tools, 'spoilers', fr ? 'Masquer les spoilers' : 'Hide spoilers', cv.hideSpoilers, function () {
                cv.hideSpoilers = !cv.hideSpoilers;
                try { if (cv.prefKey) localStorage.setItem(cv.prefKey, String(cv.hideSpoilers)); } catch (x) { /* session only */ }
            });
        }
        var rf = el('button', 'har-chip', 'Refresh');
        rf.type = 'button';
        rf.onclick = function () { loadCalendar(cv); };
        tools.appendChild(rf);
        head.appendChild(tools);
        root.appendChild(head);

        if (cv.error && !d) { root.appendChild(el('div', 'har-msg', cv.error)); return; }
        if (!d) { root.appendChild(el('div', 'har-msg', 'Loading…')); return; }

        var todayKey = localKey(new Date());
        var days = {};
        var order = [];
        d.entries.forEach(function (e) {
            if (cv.filter !== 'all' && e.titleKind !== cv.filter) return;
            if (cv.kind === 'premieres' ? !(e.season > 0 && e.episode === 1) : cv.kind && e.kind !== cv.kind) return;
            var k = calDay(e);
            if (!k || (!cv.past && k < todayKey)) return;
            if (cv.missing && !calendarMissing(e, k < todayKey)) return;
            if (!days[k]) { days[k] = []; order.push(k); }
            days[k].push(e);
        });
        order.sort();
        if (!order.length) {
            root.appendChild(el('div', 'har-msg', fr ? 'Aucune date ne correspond à ces filtres.' : 'No dates match these filters.'));
            return;
        }
        order.forEach(function (k) {
            var sec = el('section', 'har-cal-day' + (k === todayKey ? ' har-today' : ''));
            sec.appendChild(el('h3', null, dayLabel(k)));
            var g = el('div', 'har-dl-grid');
            days[k].sort(function (a, b) { return (a.date || '').localeCompare(b.date || '') || (a.name || '').localeCompare(b.name || ''); });
            days[k].forEach(function (e) { g.appendChild(calendarCard(e, k < todayKey, cv.hideSpoilers)); });
            sec.appendChild(g);
            root.appendChild(sec);
        });
    }

    function keepFocus(root, draw) {
        var a = document.activeElement;
        var hadFocus = a && root.contains(a);
        var key = hadFocus ? (a.textContent || '') + '|' + a.className : null;
        draw();
        if (hadFocus) {
            var same = [].filter.call(root.querySelectorAll('button'), function (b) { return (b.textContent || '') + '|' + b.className === key; })[0];
            focusEl(same || root.querySelector('button'));
        }
    }

    function loadCalendar(cv) {
        if (cv.loading) return;
        cv.loading = true;
        cv.lastLoad = Date.now();
        request('GET', 'HolyArrsRequests/Calendar').then(function (d) {
            cv.loading = false;
            cv.error = null;
            cv.data = d;
            keepFocus(cv.root, function () { renderCalendar(cv); });
        }).catch(function (e) {
            cv.loading = false;
            cv.error = 'Could not load the calendar: ' + e.message;
            if (!cv.data) renderCalendar(cv);
        });
    }

    function mountCalendar(container) {
        addStyle();
        var root = el('div', 'har-act');
        container.appendChild(root);
        var cv = { root: root, filter: 'all', kind: '', past: false, missing: false, hideSpoilers: false, data: null, lastLoad: 0, loading: false };
        try {
            var uid = api().getCurrentUserId();
            if (uid) {
                cv.prefKey = uid + '-har-calendar-hide-spoilers';
                cv.hideSpoilers = localStorage.getItem(cv.prefKey) === 'true';
            }
        } catch (x) { /* storage unavailable */ }
        calViews.push(cv);
        renderCalendar(cv);
        loadCalendar(cv);
        return cv;
    }
