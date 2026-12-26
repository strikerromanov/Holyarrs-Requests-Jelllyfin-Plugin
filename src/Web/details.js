    /* ---------- title pages: progress line and the admin link ---------- */

    function itemInfo(id) {
        return cached('item:' + id, 600000, function () {
            var c = api();
            return c.getItem(c.getCurrentUserId(), id).then(function (item) {
                if (item.Type === 'Person') return { type: 'Person', tmdb: (item.ProviderIds || {}).Tmdb, name: item.Name };
                if (item.Type === 'Movie' || item.Type === 'Series') return { kind: item.Type === 'Movie' ? 'movie' : 'show', tmdb: (item.ProviderIds || {}).Tmdb, progressId: item.Id, type: item.Type, name: item.Name, year: item.ProductionYear };
                if (!item.SeriesId || (item.Type !== 'Season' && item.Type !== 'Episode')) return null;
                var what = item.Type === 'Season' ? item.Name
                    : 'S' + (item.ParentIndexNumber == null ? '?' : item.ParentIndexNumber) + ' · E' + (item.IndexNumber == null ? '?' : item.IndexNumber) + (item.Name ? ' · ' + item.Name : '');
                return c.getItem(c.getCurrentUserId(), item.SeriesId).then(function (s) {
                    return { kind: 'show', tmdb: (s.ProviderIds || {}).Tmdb, progressId: s.Id, type: item.Type, name: s.Name, year: s.ProductionYear, what: what };
                });
            });
        });
    }

    // A round Jellyfin profile picture; the person's initials in a filled circle when there is none.
    function personAvatar(person, size) {
        var name = (person && person.name) || '';
        var box = el('span', 'har-av');
        box.style.width = box.style.height = size + 'em';
        box.setAttribute('aria-hidden', 'true');
        function initials() {
            box.textContent = '';
            var parts = name.split(/[\s._-]+/).filter(Boolean);
            var i = el('span', 'har-av-i', (parts.length > 1 ? parts[0].charAt(0) + parts[1].charAt(0) : (parts[0] || '?').charAt(0)).toUpperCase());
            i.style.fontSize = (size * 0.42) + 'em';
            box.appendChild(i);
        }
        if (person && person.id) {
            var img = el('img');
            img.alt = '';
            img.onerror = initials;
            img.src = api().getUrl('Users/' + person.id + '/Images/Primary', { maxHeight: 90, quality: 90 });
            box.appendChild(img);
        } else {
            initials();
        }
        return box;
    }

    // Up to three overlapping avatars.
    function avatarStack(people, size) {
        var s = el('span', 'har-avs');
        people.slice(0, 3).forEach(function (p) { s.appendChild(personAvatar(p, size)); });
        return s;
    }

    // "**you**", "**Sonja**" or "**Sonja** and 2 others" (the server puts the viewer first).
    function personName(p) {
        var me = String(api().getCurrentUserId() || '').replace(/-/g, '').toLowerCase();
        return p.mine || (p.id && p.id.toLowerCase() === me) ? 'you' : p.name;
    }

    // One key per person: the Jellyfin user id, else the name.
    function personKey(p) {
        return p.id ? String(p.id).toLowerCase() : 'n:' + String(p.name || '').toLowerCase();
    }

    // Everyone who asked for one of these requests, the busiest first.
    function requestPeople(requests) {
        var seen = {};
        var list = [];
        requests.forEach(function (r) {
            (r.askedByPeople || []).forEach(function (p) {
                var k = personKey(p);
                if (!seen[k]) list.push(seen[k] = { p: p, n: 0 });
                seen[k].n++;
            });
        });
        return list.sort(function (a, b) { return b.n - a.n; }).map(function (x) { return x.p; });
    }

    function peopleText(node, people) {
        node.appendChild(el('b', null, personName(people[0])));
        var n = people.length - 1;
        if (n > 0) node.appendChild(document.createTextNode(' and ' + n + (n === 1 ? ' other' : ' others')));
    }

    // "Requested by sonja and 1 other · 15 h ago" (also the cache key for the details row).
    function askedLine(r) {
        if (!r || !r.asked || !r.people || !r.people.length) return '';
        var n = r.people.length - 1;
        var when = ago(r.askedAt);
        return 'Requested by ' + personName(r.people[0]) + (n > 0 ? ' and ' + n + (n === 1 ? ' other' : ' others') : '') + (when ? ' · ' + when : '');
    }

    /* ---------- Leaving soon: what HolyArrs's clean-up rules are about to remove, and "Keep it" ---------- */

    function getLeaving() {
        if (!info || !info.leavingSoon) return Promise.resolve({ items: [] });
        return cached('leaving:' + api().getCurrentUserId(), 60000, function () { return request('GET', 'HolyArrsRequests/LeavingSoon'); });
    }

    function leavesText(at) {
        var d = new Date(at), a = new Date();
        var n = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
        return n <= 0 ? 'Leaves today' : n === 1 ? 'Leaves tomorrow' : 'Leaves in ' + n + ' days';
    }

    function keepButton(l, done) {
        var b = el('button', 'har-btn har-keep', 'Keep it');
        b.type = 'button';
        b.setAttribute('aria-label', 'Keep it: ' + l.name);
        b.onclick = function () {
            function set(keep) {
                return request('POST', 'HolyArrsRequests/LeavingSoon/Keep', { kind: l.kind, tmdbId: l.tmdbId, keep: keep }).then(function () {
                    delete cache['leaving:' + api().getCurrentUserId()];
                    state.homeAt = 0;
                });
            }
            b.disabled = true;
            set(true).then(function () {
                done();
                toast('Kept. It stays in the library. Undo?', function () {
                    set(false).then(function () { toast('Undone. It can be cleaned up again.'); }).catch(function (e) { toast(e.message); });
                }, 7000);
            }).catch(function (e) { b.disabled = false; toast(e.message); });
        };
        return b;
    }

    function leavingRow(d) {
        var sec = rowSection(null, 'Leaving soon', 'These will be cleaned up. Keep the ones you still want.');
        var row = el('div', 'har-row focuscontainer-x');
        d.items.slice(0, 20).forEach(function (l) {
            var c = el('div', 'har-card har-home-card');
            var p = el('button', 'har-poster');
            p.type = 'button';
            p.setAttribute('aria-label', l.name + ', ' + leavesText(l.leavesAt));
            var img = el('img');
            img.loading = 'lazy';
            img.alt = '';
            img.src = jellyfinPoster(l.jellyfinId);
            p.appendChild(img);
            p.onclick = function () { openInJellyfin(l.jellyfinId); };
            c.appendChild(p);
            c.appendChild(el('div', 'har-title', l.name));
            if (l.episodes) c.appendChild(el('div', 'har-meta', l.episodes + (l.episodes === 1 ? ' episode' : ' episodes')));
            c.appendChild(el('span', 'har-pill har-st-wait', leavesText(l.leavesAt)));
            if (d.canKeep) c.appendChild(keepButton(l, function () { c.remove(); if (!row.children.length) sec.remove(); }));
            row.appendChild(c);
        });
        sec.appendChild(row);
        return sec;
    }

    // TV: Jellyfin's own navigation jumps over the line under the buttons, so lead the remote there and back.
    window.addEventListener('keydown', function (e) {
        if ((e.keyCode !== 40 && e.keyCode !== 38) || modalEl || !isTv() || !detailsId()) return;
        var at = document.activeElement, page = at && at.closest && at.closest('.itemDetailPage');
        var keep = page && page.querySelector('.har-leave .har-btn');
        if (!keep) return;
        var to = null;
        if (e.keyCode === 40 && at.closest('.mainDetailButtons')) to = keep;
        else if (e.keyCode === 38 && at === keep) {
            to = [].filter.call(page.querySelectorAll('.mainDetailButtons button'), function (b) { return b.offsetParent !== null && !b.disabled; })[0];
        }
        if (!to) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        focusEl(to);
    }, true);

    // "Leaves in 5 days [Keep it]" under the buttons of a movie or show page.
    function placeLeaving(page, it) {
        getLeaving().then(function (d) {
            var row = page.querySelector('.mainDetailButtons');
            var box = page.querySelector('.har-leave');
            var id = (it && it.progressId || '').replace(/-/g, '').toLowerCase();
            var l = (d.items || []).filter(function (x) { return x.jellyfinId === id; })[0];
            if (!l || !row || !row.parentNode) { if (box) box.remove(); return; }
            var key = id + l.leavesAt;
            if (box && box.getAttribute('data-k') === key) return;
            if (box) box.remove();
            box = el('div', 'har-leave');
            box.setAttribute('data-k', key);
            box.appendChild(el('span', 'har-pill har-st-wait', leavesText(l.leavesAt)));
            box.appendChild(el('span', 'har-leave-why', l.episodes ? l.episodes + (l.episodes === 1 ? ' episode' : ' episodes') : 'It will be cleaned up from the library.'));
            if (d.canKeep) box.appendChild(keepButton(l, function () { box.remove(); }));
            row.parentNode.insertBefore(box, row.nextSibling);
        }).catch(function () { /* quiet on details pages */ });
    }

    // A pill with avatar(s) and "Requested by **sonja** · 15 h ago" right under the buttons, visible without opening More details.
    function placeAsked(page, r) {
        var text = askedLine(r);
        var row = page.querySelector('.mainDetailButtons');
        var box = page.querySelector('.har-askedby');
        if (!text) {
            if (box) box.remove();
            return;
        }

        if (!box) {
            box = el('div', 'har-askedby');
        }

        if (box.getAttribute('data-k') !== text) {
            box.setAttribute('data-k', text);
            box.textContent = '';
            var pill = el('span', 'har-askedby-pill');
            pill.appendChild(avatarStack(r.people, 1.9));
            var t = el('span', 'har-askedby-text', 'Requested by ');
            peopleText(t, r.people);
            var when = ago(r.askedAt);
            if (when) t.appendChild(el('span', 'har-askedby-when', ' · ' + when));
            pill.appendChild(t);
            box.appendChild(pill);
        }

        // Follow the buttons' alignment when a theme centres them.
        try { box.style.textAlign = /center/.test(window.getComputedStyle(row).justifyContent) ? 'center' : ''; } catch (x) { /* keep left */ }
        if (row && row.parentNode && box.previousSibling !== row) row.parentNode.insertBefore(box, row.nextSibling);
    }

    function tickDetailsExtras() {
        if (!info) return;
        var id = detailsId();
        if (!id) return;
        var page = visible(document.querySelectorAll('.itemDetailPage'));
        if (!page) return;
        var anchor = page.querySelector('.itemMiscInfo-primary');
        if (!anchor || !anchor.parentNode) return;
        itemInfo(id).then(function (it) {
            if (!info.showEveryoneRequests || !it || !it.kind) return [it, null];
            return cached('asked:' + id + ':' + api().getCurrentUserId(), 60000, function () {
                return request('GET', 'HolyArrsRequests/ItemRequest?itemId=' + id);
            }).then(function (r) { return [it, r]; }, function () { return [it, null]; });
        }).then(function (res) {
            var it = res[0];
            if (detailsId() !== id) return;
            if (it && it.type === 'Person') { if (it.tmdb) placePersonRows(page, id, it); return; }
            placeDetailButtons(page, id, it);
            placeAsked(page, res[1]);
            placeLeaving(page, it);
            var link = it && it.tmdb && it.kind && info.holyArrsWebUrl ? info.holyArrsWebUrl + '/title/' + it.kind + '/' + encodeURIComponent(it.tmdb) : null;
            var p = it && info.posterProgress ? prog.map[(it.progressId || '').replace(/-/g, '')] : null;
            var key = id + '|' + (link || '') + '|' + (p ? progText(p) + pct(p.progress) : '');
            var box = page.querySelector('.har-dmeta');
            if (box && box.getAttribute('data-k') === key) return;
            if (!link && !p) { if (box) box.remove(); return; }
            if (!box) { box = el('div', 'har-dmeta'); }
            if (box.previousSibling !== anchor) anchor.parentNode.insertBefore(box, anchor.nextSibling);
            // Follow the page's own alignment (some themes centre the title block).
            try { box.style.justifyContent = window.getComputedStyle(anchor).justifyContent || ''; } catch (x) { /* keep default */ }
            box.setAttribute('data-k', key);
            box.innerHTML = '';
            if (p) {
                var pr = el('div', 'har-dprog');
                pr.appendChild(el('div', 'har-dl-line', progText(p) + (p.covers ? ' · ' + p.covers : '')));
                pr.appendChild(bar(p.progress, progClass(p)));
                box.appendChild(pr);
            }
            if (link) {
                var a = el('a', 'har-hlink', 'Manage in HolyArrs ↗');
                a.href = link;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                box.appendChild(a);
            }
        }).catch(function () { /* quiet on details pages */ });
    }
