    /* ---------- cards ---------- */

    var BADGES = { available: 'In library', requested: 'Requested', blocked: 'Not allowed' };

    function setBadge(poster, text, have) {
        var b = poster.querySelector('.har-badge');
        if (!b) { b = el('span', 'har-badge'); poster.appendChild(b); }
        b.textContent = text;
        b.classList.toggle('har-have', !!have);
    }

    function card(item) {
        var c = el('div', 'har-card');
        var p = el('button', 'har-poster');
        p.type = 'button';
        p.setAttribute('aria-label', (item.name || 'Unknown') + (item.year ? ' (' + item.year + ')' : '') + (BADGES[item.status] ? ', ' + BADGES[item.status] : ''));
        if (item.poster) {
            var img = el('img');
            img.loading = 'lazy';
            img.alt = '';
            img.src = item.poster;
            p.appendChild(img);
        } else {
            p.appendChild(el('div', 'har-noimg', item.name || ''));
        }
        if (BADGES[item.status]) setBadge(p, BADGES[item.status], item.status === 'available');
        p.title = item.name || '';
        p.addEventListener('click', function () { openTitle(item, p, null, function () { refreshCard(); }); });
        c.appendChild(p);
        c.appendChild(el('div', 'har-title', item.name || 'Unknown'));
        c.appendChild(el('div', 'har-meta', (item.kind === 'show' ? 'Show' : 'Movie') + (item.year ? ' · ' + item.year : '')));
        var sb = null;
        if (item.sub) { sb = el('div', 'har-meta har-sub2', item.sub); sb.title = item.sub; c.appendChild(sb); }

        var btn = el('button', 'har-btn');
        btn.type = 'button';
        c.appendChild(btn);
        wantScores(item, function (sc) {
            var t = cardScoreText(sc);
            if (!t) return;
            var line = el('div', 'har-meta har-cscore', t);
            line.title = scoreTitle(sc);
            // The IMDb / Rotten Tomatoes line takes the place of the TMDB star line, never of a character name.
            if (sb && /^★/.test(item.sub || '')) c.replaceChild(line, sb);
            else c.insertBefore(line, btn);
        });

        function refreshCard() {
            btn.className = 'har-btn';
            btn.disabled = false;
            btn.onclick = null;
            if (BADGES[item.status]) setBadge(p, BADGES[item.status], item.status === 'available');
            if (item.status === 'available') {
                btn.textContent = 'Open';
                if (item.jellyfinId) btn.onclick = function () { openInJellyfin(item.jellyfinId); };
                else btn.disabled = true;
            } else if (item.status === 'blocked') {
                btn.textContent = 'Not allowed';
                btn.disabled = true;
            } else if (item.kind === 'show') {
                btn.textContent = item.status === 'requested' ? 'Seasons…' : 'Request…';
                if (item.status !== 'requested') btn.classList.add('har-go');
                btn.onclick = function () { openTitle(item, btn, null, refreshCard); };
            } else if (item.status === 'requested') {
                btn.textContent = 'Requested';
                btn.disabled = true;
            } else {
                btn.textContent = 'Request';
                btn.classList.add('har-go');
                btn.onclick = function () { requestMovie(item, btn, refreshCard); };
            }
        }
        refreshCard();
        return c;
    }

    function requestMovie(item, btn, done, extra) {
        btn.disabled = true;
        btn.classList.remove('har-go');
        var label = btn.textContent;
        btn.textContent = 'Sending…';
        request('POST', 'HolyArrsRequests/Ask', merge({ kind: 'movie', tmdbId: item.tmdbId, name: item.name, poster: item.poster }, extra || {}))
            .then(function (res) {
                item.status = 'requested';
                forgetCaches();
                toast(res && res.held ? 'Sent ' + item.name + ' to an admin for approval.'
                    : (extra && extra.libraryFolderId !== undefined ? 'Added ' : 'Requested ') + item.name + '. HolyArrs is on it.');
                if (done) done();
            })
            .catch(function (e) {
                btn.disabled = false;
                btn.classList.add('har-go');
                btn.textContent = label;
                toast('Could not request: ' + e.message);
            });
    }

    function rowSection(id, title, sub) {
        var sec = el('div', 'har-sec');
        if (id) sec.id = id;
        sec.appendChild(el('h2', null, title));
        if (sub) sec.appendChild(el('p', 'har-sub', sub));
        return sec;
    }

    function fillRow(sec, items, emptyText) {
        var old = sec.querySelector('.har-row, .har-msg');
        while (old) { old.remove(); old = sec.querySelector('.har-row, .har-msg'); }
        if (!items || !items.length) {
            if (emptyText) sec.appendChild(el('div', 'har-msg', emptyText));
            return false;
        }
        // focuscontainer-x keeps Jellyfin's left/right remote navigation inside the row, like its own rows.
        var row = el('div', 'har-row focuscontainer-x');
        items.forEach(function (it) { row.appendChild(card(it)); });
        // Keep the focused card in view when moving with a remote or keyboard.
        row.addEventListener('focusin', function (e) {
            var cardEl = e.target.closest && e.target.closest('.har-card');
            if (!cardEl) return;
            var left = cardEl.offsetLeft - (row.clientWidth - cardEl.offsetWidth) / 2;
            if (isTv()) {
                try { row.scrollTo({ left: left, behavior: 'smooth' }); } catch (x) { row.scrollLeft = left; }
            }
        });
        sec.appendChild(row);
        return true;
    }
