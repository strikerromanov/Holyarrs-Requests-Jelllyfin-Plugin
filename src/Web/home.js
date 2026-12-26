    /* ---------- Home page: "Coming to your library" and "Your watchlist" ---------- */

    var HOME_ID = 'holyarrs-home-rows';
    var PEOPLE_ID = 'holyarrs-people-rows';

    function homeRequestCard(q, plain) {
        var st = requestStatus(q);
        var c = el('div', 'har-card har-home-card' + (plain ? ' har-plain' : ''));
        var p = el('button', 'har-poster');
        p.type = 'button';
        p.title = q.name || '';
        p.setAttribute('aria-label', (q.name || 'Unknown') + ', ' + st.text);
        if (q.poster) { var img = el('img'); img.loading = 'lazy'; img.alt = ''; img.src = q.poster; p.appendChild(img); }
        else p.appendChild(el('div', 'har-noimg', q.name || ''));
        // Titles that are already in the library open in Jellyfin itself.
        p.onclick = plain && q.jellyfinId ? function () { openInJellyfin(q.jellyfinId); }
            : function () { openTitle({ kind: q.kind, tmdbId: q.tmdbId, name: q.name, year: q.year, poster: q.poster, status: 'requested' }, p); };
        c.appendChild(p);
        c.appendChild(el('div', 'har-title', q.name || 'Unknown'));
        // The "Requested by …" rows only list titles that are already on the server, so they carry no status pill.
        if (plain) {
            if (q.year) c.appendChild(el('div', 'har-year', String(q.year)));
            return c;
        }
        c.appendChild(el('span', 'har-pill ' + st.cls, st.text));
        if (q.download && q.download.phase === 'downloading') c.appendChild(bar(q.download.progress));
        return c;
    }

    function homeRow(items, plain) {
        var row = el('div', 'har-row focuscontainer-x');
        items.forEach(function (q) { row.appendChild(homeRequestCard(q, plain)); });
        return row;
    }

    function askedTime(q) { return Date.parse(q.askedAt) || 0; }

    // Requests grouped by the first person who asked (null: nobody known), newest first in each group;
    // the busiest people first, then the most recent, the unknown group last.
    function byRequester(requests) {
        var groups = {};
        var list = [];
        requests.forEach(function (q) {
            var p = (q.askedByPeople || [])[0] || null;
            var k = p ? personKey(p) : '';
            if (!groups[k]) list.push(groups[k] = { key: k, person: p, items: [] });
            groups[k].items.push(q);
        });
        list.forEach(function (g) { g.items.sort(function (a, b) { return askedTime(b) - askedTime(a); }); });
        return list.sort(function (a, b) {
            return (!a.person - !b.person) || (b.items.length - a.items.length) || (askedTime(b.items[0]) - askedTime(a.items[0]));
        });
    }

    // "(avatar) Requested by **Sonja**" and, when cut off, "20 of 34" on the right.
    function personHomeRow(g) {
        var sec = el('div', 'har-sec');
        var h = el('h2', 'har-person-h');
        if (g.person) {
            h.appendChild(personAvatar(g.person, 1.5));
            var t = el('span', null, 'Requested by ');
            t.appendChild(el('b', null, personName(g.person)));
            h.appendChild(t);
        } else h.appendChild(el('span', null, 'Requested'));
        if (g.items.length > 20) h.appendChild(el('span', 'har-person-n', '20 of ' + g.items.length));
        sec.appendChild(h);
        sec.appendChild(homeRow(g.items.slice(0, 20), true));
        return sec;
    }

    function tickHome() {
        if (!info || info.homeRows === false || state.homeLoading) return;
        var page = visible(document.querySelectorAll('#indexPage'));
        var host = page && visible(page.querySelectorAll('.homeSectionsContainer'));
        if (!host) return;
        var have = host.querySelector('#' + HOME_ID);
        var busy = have && have.dataset.busy === '1';
        if (have && Date.now() - (state.homeAt || 0) < (busy ? 15000 : 60000)) return;
        state.homeLoading = true;
        state.homeAt = Date.now();
        var showEveryone = info.showEveryoneRequests === true;
        Promise.all([
            request('GET', showEveryone ? 'HolyArrsRequests/Activity' : 'HolyArrsRequests/Activity?scope=mine').catch(function () { return null; }),
            request('GET', 'HolyArrsRequests/Watchlist').catch(function () { return null; }),
            getLeaving().catch(function () { return null; })
        ]).then(function (r) {
            state.homeLoading = false;
            var pg = visible(document.querySelectorAll('#indexPage'));
            var h = pg && visible(pg.querySelectorAll('.homeSectionsContainer'));
            if (!h || !r[0]) return;
            // The server decides whose requests this user may see; turned-down ones stay off the home page.
            var all = (r[0].requests || []).filter(function (q) { return q.state !== 'turned_down'; });
            // Per-person rows only appear when the admin enabled ShowEveryoneRequests.
            var groups = showEveryone
                ? byRequester(all.filter(function (q) { return q.state === 'available' && q.jellyfinId; })).slice(0, 5)
                : [];
            var coming = all.filter(function (q) {
                return q.state !== 'available' && (!showEveryone || (q.askedByPeople || []).some(function (p) { return p.mine; }));
            }).slice(0, 20);
            var watch = ((r[1] && r[1].items) || []).filter(function (w) { return w.status !== 'available'; });
            var leaving = (r[2] && r[2].items) || [];
            function qk(q) { return q.kind + q.tmdbId + requestStatus(q).text; }
            var key = JSON.stringify([showEveryone ? 1 : 0, groups.map(function (g) { return [g.key, g.items.length, g.items.slice(0, 20).map(qk)]; }),
                coming.map(qk), watch.map(function (w) { return w.kind + w.tmdbId + w.status + w.sub; }),
                leaving.map(function (l) { return l.jellyfinId + leavesText(l.leavesAt) + r[2].canKeep; })]);
            var old = h.querySelector('#' + HOME_ID);
            if (old && old.dataset.key === key) return;
            var nb = el('div', 'har-home'); // the class is what gets it translated
            nb.id = HOME_ID;
            nb.dataset.key = key;
            nb.dataset.busy = (showEveryone ? all : coming).some(function (q) { return q.download; }) ? '1' : '0';
            if (coming.length) {
                var s1 = rowSection(null, 'Coming to your library', null);
                s1.appendChild(homeRow(coming));
                nb.appendChild(s1);
            }
            if (watch.length) {
                var s2 = rowSection(null, 'Your watchlist', null);
                fillRow(s2, watch, null);
                nb.appendChild(s2);
            }
            if (leaving.length) nb.appendChild(leavingRow(r[2]));
            addStyle();
            if (old) old.replaceWith(nb);
            else h.insertBefore(nb, h.children[1] || null);
            // The rows per person go last, under Jellyfin's own.
            var pb = h.querySelector('#' + PEOPLE_ID);
            if (pb) pb.remove();
            if (groups.length) {
                pb = el('div', 'har-home');
                pb.id = PEOPLE_ID;
                groups.forEach(function (g) { pb.appendChild(personHomeRow(g)); });
                h.appendChild(pb);
            }
        }).catch(function () { state.homeLoading = false; });
    }
