    /* ---------- Requests tab: downloads and requests from HolyArrs ---------- */

    var views = [];          // mounted Requests views, refreshed while visible
    var tabRegistered = false;
    var calRegistered = false;
    var info = null;         // what the server allows: calendar, poster progress, admin link
    var fallbackButton = false;
    var startedAt = Date.now();

    function pct(p) { return Math.max(0, Math.min(100, Math.round((p || 0) * 100))); }

    function fmtSpeed(b) {
        if (!b) return '';
        if (b >= 1048576) return (b / 1048576).toFixed(b >= 10485760 ? 0 : 1) + ' MB/s';
        return Math.max(1, Math.round(b / 1024)) + ' KB/s';
    }

    function fmtSize(b) {
        if (!b) return '';
        if (b >= 1073741824) return (b / 1073741824).toFixed(1) + ' GB';
        return Math.round(b / 1048576) + ' MB';
    }

    function fmtEta(s) {
        if (!s || s < 0 || !isFinite(s)) return '';
        if (s < 60) return 'under a minute left';
        var m = Math.round(s / 60);
        if (m < 60) return m + ' min left';
        var h = Math.floor(m / 60);
        if (h < 48) return h + ' h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + ' min left';
        return Math.round(h / 24) + ' days left';
    }

    function ago(iso) {
        var t = iso ? Date.parse(iso) : NaN;
        if (isNaN(t)) return '';
        var s = Math.max(0, (Date.now() - t) / 1000);
        if (s < 60) return 'just now';
        if (s < 3600) return Math.floor(s / 60) + ' min ago';
        if (s < 86400) return Math.floor(s / 3600) + ' h ago';
        var d = Math.floor(s / 86400);
        return d === 1 ? 'yesterday' : d < 30 ? d + ' days ago' : new Date(t).toLocaleDateString();
    }

    // HolyArrs ask state (plus its live download) -> what the person sees.
    function requestStatus(r) {
        if (r.state === 'available') return { text: 'Ready to watch', cls: 'har-st-ok', group: 'ready' };
        if (r.state === 'turned_down') return { text: 'Turned down', cls: 'har-st-bad', group: 'declined' };
        if (r.state === 'asked') return { text: 'Waiting for approval', cls: 'har-st-wait', group: 'waiting' };
        if (r.download) {
            var p = r.download.phase;
            var text = p === 'downloading' ? 'Downloading ' + pct(r.download.progress) + '%'
                : p === 'importing' || p === 'waiting_to_import' ? 'Adding to library'
                : r.download.label || 'Downloading';
            return { text: text, cls: p === 'stalled' || p === 'import_refused' || p === 'needs_a_decision' ? 'har-st-wait' : 'har-st-busy', group: 'progress' };
        }
        if (r.state === 'approved') return { text: 'Approved · looking for a release', cls: 'har-st-busy', group: 'progress' };
        return { text: r.stateLabel || r.state, cls: '', group: 'progress' };
    }

    // Some HolyArrs names already end in "(2026)"; don't add the year twice.
    function nameYear(name, year) {
        name = name || 'Unknown';
        return year && name.indexOf('(' + year + ')') < 0 ? name + ' (' + year + ')' : name;
    }

    function thumb(src, name) {
        var t = el('div', 'har-thumb');
        if (src) { var i = el('img'); i.loading = 'lazy'; i.alt = ''; i.src = src; t.appendChild(i); }
        else t.appendChild(el('span', null, (name || '?').charAt(0).toUpperCase()));
        return t;
    }

    function bar(progress, cls) {
        var b = el('div', 'har-bar' + (cls ? ' ' + cls : ''));
        var f = el('div', 'har-bar-fill');
        f.style.width = pct(progress) + '%';
        b.appendChild(f);
        b.setAttribute('role', 'progressbar');
        b.setAttribute('aria-valuenow', String(pct(progress)));
        b.setAttribute('aria-valuemin', '0');
        b.setAttribute('aria-valuemax', '100');
        return b;
    }

    function jellyfinPoster(id) {
        try { return api().getUrl('Items/' + id + '/Images/Primary', { maxHeight: 360, quality: 90 }); } catch (e) { return null; }
    }

    // Change only what is different, so nothing flickers and screen readers stay quiet.
    function setText(e, text) { text = T(text); if (e.textContent !== text) e.textContent = text; }

    function setBar(b, progress) {
        var p = String(pct(progress));
        if (b.getAttribute('aria-valuenow') === p) return;
        b.setAttribute('aria-valuenow', p);
        b.firstChild.style.width = p + '%';
    }

    // live: collects a function per card that updates its numbers without redrawing it.
    function downloadCard(d, live) {
        // Opens the title in Jellyfin when it is there.
        var c = el(d.jellyfinId ? 'button' : 'div', 'har-dl');
        if (d.jellyfinId) {
            c.type = 'button';
            c.classList.add('har-dl-link');
            c.onclick = function () { openInJellyfin(d.jellyfinId); };
        }
        c.appendChild(thumb(d.poster || (d.jellyfinId ? jellyfinPoster(d.jellyfinId) : null), d.title));
        var b = el('div', 'har-dl-body');
        b.appendChild(el('div', 'har-dl-title', nameYear(d.title, d.year)));
        if (d.covers) b.appendChild(el('div', 'har-dl-sub', d.covers));
        var failed = d.phase === 'failed';
        var finished = d.phase === 'done';
        var progress = bar(finished ? 1 : d.progress, failed ? 'har-bar-bad' : finished ? 'har-bar-ok' : d.phase === 'stalled' || d.phase === 'paused' ? 'har-bar-wait' : '');
        b.appendChild(progress);
        function lineText(x) {
            var line = [];
            if (!finished && !failed) {
                line.push((x.phase === 'downloading' ? pct(x.progress) + '%' : x.label || x.phase));
                if (x.speed) line.push(fmtSpeed(x.speed));
                if (x.etaSeconds) line.push(fmtEta(x.etaSeconds));
                if (x.size) line.push(fmtSize(x.size));
            } else {
                line.push(x.label || (failed ? 'Failed' : 'Done'));
                if (x.finishedAt) line.push(ago(x.finishedAt));
            }
            return line.join(' · ');
        }
        var info2 = el('div', 'har-dl-line', lineText(d));
        b.appendChild(info2);
        if (live && !finished && !failed) live.push(function (data, i) {
            var x = data.downloads[i];
            setBar(progress, x.progress);
            setText(info2, lineText(x));
        });
        if (d.text && (failed || d.phase === 'stalled' || d.phase === 'needs_a_decision' || d.phase === 'import_refused')) b.appendChild(el('div', 'har-dl-note', d.text));
        c.appendChild(b);
        return c;
    }

    function requestCard(r, view) {
        var st = requestStatus(r);
        var c = el('div', 'har-rq');
        var main = el('button', 'har-rq-main');
        main.type = 'button';
        main.appendChild(thumb(r.poster, r.name));
        var b = el('div', 'har-rq-body');
        b.appendChild(el('div', 'har-rq-title', nameYear(r.name, r.year)));
        var meta = [r.kind === 'show' ? 'Show' : 'Movie'];
        if (r.futureOnly) meta.push('New episodes');
        else if (r.seasons) meta.push(r.seasons.charAt(0).toUpperCase() + r.seasons.slice(1));
        if (r.quality) meta.push(r.quality);
        b.appendChild(el('div', 'har-rq-meta', meta.join(' · ')));
        var pill = el('span', 'har-pill ' + st.cls, st.text);
        b.appendChild(pill);
        if (r.download && r.download.phase === 'downloading') {
            var rb = bar(r.download.progress);
            b.appendChild(rb);
            view.liveRequests.push(function (data) {
                var x = data.requests[view.data.requests.indexOf(r)] || r;
                setBar(rb, x.download.progress);
                setText(pill, requestStatus(x).text);
            });
        }
        var people = view.data && view.data.scope === 'all' ? r.askedByPeople || [] : [];
        if (people.length) {
            // Avatar(s), then "Asked 16 h ago by **Sonja**".
            var line = el('div', 'har-rq-who har-who-people');
            line.appendChild(avatarStack(people, 2.1));
            var txt = el('span', 'har-askedby-text', 'Asked ' + (r.askedAt ? ago(r.askedAt) + ' ' : '') + 'by ');
            peopleText(txt, people);
            line.appendChild(txt);
            b.appendChild(line);
        } else if (r.askedAt) b.appendChild(el('div', 'har-rq-who', 'Asked ' + ago(r.askedAt)));
        if (r.reason) b.appendChild(el('div', 'har-reason', 'Reason: ' + r.reason));
        main.appendChild(b);
        main.setAttribute('aria-label', (r.name || 'Unknown') + ', ' + st.text);
        main.onclick = function () {
            if (r.jellyfinId) { openInJellyfin(r.jellyfinId); return; }
            openTitle({ kind: r.kind, tmdbId: r.tmdbId, name: r.name, year: r.year, poster: r.poster, status: 'requested' },
                main, null, function () { loadView(view, true); });
        };
        c.appendChild(main);

        var acts = el('div', 'har-rq-acts');
        function act(label, cls, fn) {
            var a = el('button', 'har-btn ' + (cls || ''), label);
            a.type = 'button';
            a.onclick = function () {
                a.disabled = true;
                fn().then(function () { forgetCaches(); loadView(view, true); })
                    .catch(function (e) { a.disabled = false; if (!e.quiet) toast(e.message); });
            };
            acts.appendChild(a);
            return a;
        }
        var path = r.actionPath || ('Requests/' + r.id);
        if (r.canDecide) {
            act('Approve', 'har-go', function () { return request('POST', 'HolyArrsRequests/' + path + '/Decide?approve=true').then(function () { toast('Approved ' + r.name + '.'); }); });
            act('Turn down', '', function () {
                var why = askText('Turn down ' + r.name + '?\n\nReason for ' + (r.askedBy || 'the person who asked') + ' (optional):', '');
                if (why === null) return Promise.reject({ quiet: true });
                why = why.trim().slice(0, 300);
                return request('POST', 'HolyArrsRequests/' + path + '/Decide?approve=false' + (why ? '&reason=' + encodeURIComponent(why) : ''))
                    .then(function () { toast('Turned down ' + r.name + '.'); });
            });
        }
        if (r.canCancel) {
            var label = r.state === 'asked' ? 'Cancel request' : 'Remove request';
            act(label, '', function () {
                var msg = r.state === 'asked' ? 'Cancel the request for ' + r.name + '?'
                    : r.held ? 'Remove the turned-down request for ' + r.name + '?'
                    : 'Remove the request for ' + r.name + '? Files already downloaded stay.';
                if (!askYesNo(msg)) return Promise.reject({ quiet: true });
                return request('POST', 'HolyArrsRequests/' + path + '/Cancel').then(function () { toast('Request removed.'); });
            });
        }
        if (acts.children.length) c.appendChild(acts);
        return c;
    }

    var FILTERS = [['all', 'All'], ['waiting', 'Waiting'], ['progress', 'In progress'], ['ready', 'Ready'], ['declined', 'Turned down']];

    function renderView(view) {
        var root = view.root;
        var d = view.data;
        root.innerHTML = '';
        view.drawnAt = Date.now();
        view.liveDownloads = [];
        view.liveRequests = [];
        var head = el('div', 'har-act-head');
        var dlMode = view.mode === 'downloads';
        // With the Downloads tab on, downloads live there and Requests shows requests only.
        var showDl = dlMode || !(info && info.downloadsTab);
        head.appendChild(el('h2', null, dlMode ? 'Downloads' : 'Requests'));
        var tools = el('div', 'har-act-tools');
        if (d && (d.isAdmin || d.canSeeEveryone)) {
            var seg = el('div', 'har-seg');
            [['mine', 'Mine'], ['all', 'Everyone']].forEach(function (o) {
                var s = el('button', 'har-chip' + (view.scope === o[0] ? ' har-on' : ''), o[1]);
                s.type = 'button';
                s.setAttribute('aria-pressed', view.scope === o[0] ? 'true' : 'false');
                s.onclick = function () { if (view.scope !== o[0]) { view.scope = o[0]; loadView(view, true); } };
                seg.appendChild(s);
            });
            tools.appendChild(seg);
        }
        var rf = el('button', 'har-chip har-refresh', 'Refresh');
        rf.type = 'button';
        rf.onclick = function () { loadView(view, true); };
        tools.appendChild(rf);
        if (!dlMode && info && info.personalNotifications) {
            var nt = el('button', 'har-chip har-nt-open', 'Notifications');
            nt.type = 'button';
            nt.onclick = function () { openNotifications(nt); };
            tools.appendChild(nt);
        }
        head.appendChild(tools);
        root.appendChild(head);

        if (view.error && !d) { root.appendChild(el('div', 'har-msg', view.error)); return; }
        if (!d) { root.appendChild(el('div', 'har-msg', 'Loading…')); return; }

        // Downloading now
        var s1 = el('section', 'har-act-sec');
        if (!showDl) s1.style.display = 'none';
        s1.appendChild(el('h3', null, 'Downloading now'));
        if (d.downloads.length) {
            var g = el('div', 'har-dl-grid');
            d.downloads.forEach(function (x) {
                if (!x.canControl || !x.id) { g.appendChild(downloadCard(x, view.liveDownloads)); return; }
                var box = el('div', 'har-dl-box');
                box.appendChild(downloadCard(x, view.liveDownloads));
                box.appendChild(downloadActions(x, view));
                g.appendChild(box);
            });
            s1.appendChild(g);
        } else {
            s1.appendChild(el('div', 'har-msg', 'Nothing is downloading right now.'));
        }
        root.appendChild(s1);

        if (d.recent && d.recent.length) {
            var det = el('details', 'har-recent');
            if (view.recentOpen) det.open = true;
            det.addEventListener('toggle', function () { view.recentOpen = det.open; });
            det.appendChild(el('summary', null, 'Finished in the last 2 days (' + d.recent.length + ')'));
            var g2 = el('div', 'har-dl-grid');
            d.recent.forEach(function (x) { g2.appendChild(downloadCard(x)); });
            if (!showDl) det.style.display = 'none';
            det.appendChild(g2);
            root.appendChild(det);
        }
        if (dlMode) {
            if (!d.downloads.length && !(d.recent && d.recent.length)) root.appendChild(el('p', 'har-note', 'Your requests show here while they download, with speed and time left.'));
            return;
        }

        // Problems: first while something is open, else after the requests.
        var pb = problemsSection(view);
        var pbFirst = pb && view.problems.open > 0;
        if (pbFirst) root.appendChild(pb);

        // Requests
        var s2 = el('section', 'har-act-sec');
        s2.appendChild(el('h3', null, d.scope === 'all' ? 'All requests' : 'My requests'));
        var people = requestPeople(d.requests);
        if (view.person && !people.some(function (p) { return personKey(p) === view.person; })) view.person = null;
        var reqs = !view.person ? d.requests : d.requests.filter(function (r) {
            return (r.askedByPeople || []).some(function (p) { return personKey(p) === view.person; });
        });
        var counts = { all: reqs.length, waiting: 0, progress: 0, ready: 0, declined: 0 };
        reqs.forEach(function (r) { counts[requestStatus(r).group]++; });
        if (people.length > 1) s2.appendChild(personChips(view, people));
        var chips = el('div', 'har-chips har-filter');
        FILTERS.forEach(function (f) {
            if (f[0] !== 'all' && !counts[f[0]]) return;
            var c = el('button', 'har-chip' + (view.filter === f[0] ? ' har-on' : ''), f[1] + ' ' + counts[f[0]]);
            c.type = 'button';
            c.onclick = function () { view.filter = f[0]; renderView(view); };
            chips.appendChild(c);
        });
        if (reqs.length) s2.appendChild(chips);
        var list = reqs.filter(function (r) { return view.filter === 'all' || requestStatus(r).group === view.filter; });
        if (!counts[view.filter] && view.filter !== 'all') { view.filter = 'all'; list = reqs; }
        if (list.length) {
            var g3 = el('div', 'har-rq-grid');
            list.forEach(function (r) { g3.appendChild(requestCard(r, view)); });
            s2.appendChild(g3);
        } else {
            s2.appendChild(el('div', 'har-msg', d.scope === 'all' ? 'No requests yet.'
                : 'You haven\'t requested anything yet. Search for a movie or show and choose "Request".'));
        }
        root.appendChild(s2);
        if (pb && !pbFirst) root.appendChild(pb);
        var ws = watchSection(view);
        if (ws) root.appendChild(ws);
    }

    // "Everyone" plus one chip per person the server showed; filters the request grid to that person.
    function personChips(view, people) {
        var row = el('div', 'har-chips har-filter');
        [null].concat(people).forEach(function (p) {
            var k = p ? personKey(p) : null;
            var on = (view.person || null) === k;
            var c = el('button', 'har-chip har-chip-p' + (on ? ' har-on' : ''));
            c.type = 'button';
            c.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (p) c.appendChild(personAvatar(p, 1.4));
            c.appendChild(document.createTextNode(!p ? 'Everyone' : personName(p) === 'you' ? 'You' : p.name));
            c.onclick = function () { view.person = k; renderView(view); };
            row.appendChild(c);
        });
        return row;
    }

    function watchSection(view) {
        if (!view.watch || !view.watch.length) return null;
        var sec = el('section', 'har-act-sec');
        sec.appendChild(el('h3', null, 'My watchlist (' + view.watch.length + ')'));
        sec.appendChild(el('p', 'har-note', 'Titles to request later. You get a notice when one comes out.'));
        var g = el('div', 'har-grid');
        view.watch.forEach(function (it) {
            var c = card(it);
            var x = el('button', 'har-link har-wl-x', 'Remove');
            x.type = 'button';
            x.setAttribute('aria-label', 'Remove ' + (it.name || '') + ' from your watchlist');
            x.onclick = function () {
                x.disabled = true;
                request('DELETE', 'HolyArrsRequests/Watchlist?kind=' + it.kind + '&tmdbId=' + encodeURIComponent(it.tmdbId)).then(function () {
                    view.watch = view.watch.filter(function (w) { return w !== it; });
                    state.homeAt = 0;
                    renderView(view);
                }).catch(function (err) { x.disabled = false; toast(err.message); });
            };
            c.appendChild(x);
            g.appendChild(c);
        });
        sec.appendChild(g);
        return sec;
    }

    // Everything a view shows except the numbers that move while something downloads.
    function viewShape(view, d) {
        var moving = { progress: 1, speed: 1, etaSeconds: 1, size: 1 };
        return JSON.stringify([d, view.problems, view.watch, view.scope], function (k, v) { return moving[k] ? undefined : v; });
    }

    function updateNumbers(view, d) {
        view.liveDownloads.forEach(function (f, i) { f(d, i); });
        view.liveRequests.forEach(function (f) { f(d); });
        // Keep the same row objects: cards and buttons point at them.
        d.downloads.forEach(function (x, i) { Object.assign(view.data.downloads[i], x); });
        d.requests.forEach(function (x, i) { Object.assign(view.data.requests[i], x); });
    }

    function loadView(view, now) {
        if (view.loading) return;
        view.loading = true;
        view.lastLoad = Date.now();
        var dlOnly = view.mode === 'downloads';
        var problems = dlOnly ? Promise.resolve(null) : request('GET', 'HolyArrsRequests/Problems').catch(function () { return null; });
        var watch = dlOnly ? Promise.resolve(null) : request('GET', 'HolyArrsRequests/Watchlist').catch(function () { return null; });
        request('GET', 'HolyArrsRequests/Activity' + (view.scope ? '?scope=' + view.scope : '')).then(function (d) {
            return Promise.all([problems, watch]).then(function (pw) { view.problems = pw[0]; view.watch = pw[1] ? pw[1].items || [] : view.watch; return d; });
        }).then(function (d) {
            view.loading = false;
            view.error = null;
            view.scope = d.scope;
            if (d.scope === 'mine') view.person = null;
            // Only numbers moved: update those in place. A full redraw now and then keeps "2 h ago" right.
            var shape = viewShape(view, d);
            if (view.shape === shape && Date.now() - view.drawnAt < 300000) { updateNumbers(view, d); return; }
            view.shape = shape;
            view.data = d;
            // Keep the remote's place: re-focus the same control after redrawing.
            var a = document.activeElement;
            var hadFocus = a && view.root.contains(a);
            var key = hadFocus ? (a.textContent || '') + '|' + a.className : null;
            renderView(view);
            if (hadFocus) {
                var same = [].filter.call(view.root.querySelectorAll('button'), function (b) { return (b.textContent || '') + '|' + b.className === key; })[0];
                focusEl(same || view.root.querySelector('button'));
            }
        }).catch(function (e) {
            view.loading = false;
            view.error = 'Could not load requests: ' + e.message;
            if (!view.data) renderView(view);
        });
    }

    function mountView(container, mode) {
        addStyle();
        var root = el('div', 'har-act');
        container.appendChild(root);
        // No scope at first: the server picks (everyone for admins, own requests for members).
        var view = { root: root, mode: mode || 'requests', scope: '', filter: 'all', person: null, data: null, lastLoad: 0, loading: false };
        views.push(view);
        renderView(view);
        loadView(view, true);
        return view;
    }

    function viewVisible(v) { return document.body.contains(v.root) && v.root.offsetParent !== null; }

    // Refresh visible views: every 5 s while something downloads, otherwise every 30 s.
    function tickViews() {
        views = views.filter(function (v) { return document.body.contains(v.root); });
        if (document.hidden) return;
        views.forEach(function (v) {
            if (!viewVisible(v)) return;
            var busy = v.data && v.data.downloads && v.data.downloads.length;
            // Downloads tab: live, every 3 s while something downloads.
            var every = v.mode === 'downloads' ? (busy ? 3000 : 15000) : (busy ? 5000 : 30000);
            if (Date.now() - v.lastLoad > every) loadView(v);
        });
        calViews = calViews.filter(function (v) { return document.body.contains(v.root); });
        calViews.forEach(function (v) { if (viewVisible(v) && Date.now() - v.lastLoad > 900000) loadCalendar(v); });
    }

    // Prefer a real Home tab next to Home and Favorites, through Jellyfin Enhanced's tab API.
    function ensureRequestsTab() {
        if (tabRegistered) { ensureDownloadsTab(window.JellyfinEnhanced); ensureCalendarTab(window.JellyfinEnhanced); return; }
        var je = window.JellyfinEnhanced;
        if (je && je.nativeTabs && typeof je.nativeTabs.register === 'function') {
            je.nativeTabs.register('holyarrs-requests', T('Requests'), function (panel) {
                var wrap = el('div', 'har-act-wrap padded-left padded-right');
                panel.appendChild(wrap);
                mountView(wrap);
            }, 'download');
            tabRegistered = true;
        }
        if (tabRegistered) { ensureDownloadsTab(je); ensureCalendarTab(je); return; }
        // Without Jellyfin Enhanced: header buttons that open the same views.
        if (!fallbackButton && info && Date.now() - startedAt > 12000) addHeaderButton();
    }

    var dlRegistered = false;
    function ensureDownloadsTab(je) {
        if (dlRegistered || !info || !info.downloadsTab) return;
        dlRegistered = true;
        je.nativeTabs.register('holyarrs-downloads', T('Downloads'), function (panel) {
            var wrap = el('div', 'har-act-wrap padded-left padded-right');
            panel.appendChild(wrap);
            mountView(wrap, 'downloads');
        }, 'downloading');
    }

    function ensureCalendarTab(je) {
        if (calRegistered || !info || !info.calendar) return;
        calRegistered = true;
        je.nativeTabs.register('holyarrs-calendar', T('Calendar'), function (panel) {
            var wrap = el('div', 'har-act-wrap padded-left padded-right');
            panel.appendChild(wrap);
            mountCalendar(wrap);
        }, 'calendar_month');
    }

    function addHeaderButton() {
        var right = document.querySelector('.headerRight');
        if (!right) return;
        if (right.querySelector('.har-hdr-btn')) { fallbackButton = true; return; }
        if (info.calendar) right.insertBefore(headerButton('Calendar', 'calendar_month', function () { openPage('Calendar', mountCalendar); }), right.firstChild);
        if (info.downloadsTab) right.insertBefore(headerButton('Downloads', 'downloading', function () { openPage('Downloads', function (c) { mountView(c, 'downloads'); }); }), right.firstChild);
        right.insertBefore(headerButton('Requests', 'list_alt', function () { openPage('Requests', mountView); }), right.firstChild);
        fallbackButton = true;
    }

    function headerButton(label, icon, fn) {
        var b = el('button', 'headerButton headerButtonRight paper-icon-button-light har-hdr-btn');
        b.type = 'button';
        b.title = label;
        b.setAttribute('aria-label', label);
        var s = el('span', 'material-icons ' + icon, null);
        s.setAttribute('aria-hidden', 'true');
        b.appendChild(s);
        b.onclick = fn;
        return b;
    }

    function openPage(label, mount) {
        closeModal(true);
        addStyle();
        modalOpener = document.activeElement;
        var ov = el('div', 'har-overlay har-page-ov');
        var pg = el('div', 'har-modal har-page focuscontainer');
        pg.setAttribute('role', 'dialog');
        pg.setAttribute('aria-modal', 'true');
        pg.setAttribute('aria-label', label);
        var x = closeButton();
        x.addEventListener('click', function () { closeModal(); });
        pg.appendChild(x);
        ov.appendChild(pg);
        ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
        document.body.appendChild(ov);
        modalEl = ov;
        savedOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey, true);
        mount(pg);
        focusEl(x);
    }
