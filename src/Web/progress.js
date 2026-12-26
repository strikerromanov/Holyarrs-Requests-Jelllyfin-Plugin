    /* ---------- download progress on posters ---------- */

    var prog = { map: {}, at: 0, loading: false, any: false, paintedAt: 0 };

    function progText(it) {
        if (it.phase === 'downloading') {
            var t = 'Downloading ' + pct(it.progress) + '%';
            var eta = fmtEta(it.etaSeconds);
            return eta ? t + ' · ' + eta : t;
        }
        if (it.phase === 'importing' || it.phase === 'waiting_to_import') return 'Adding to library';
        return it.label || 'Downloading';
    }

    function progClass(it) {
        return it.phase === 'stalled' || it.phase === 'paused' || it.phase === 'needs_a_decision' || it.phase === 'import_refused' ? 'har-bar-wait' : '';
    }

    function paintCards() {
        var cards = document.querySelectorAll('.card[data-id]');
        for (var i = 0; i < cards.length; i++) {
            var card = cards[i];
            var it = prog.map[card.getAttribute('data-id')];
            var box = card.querySelector('.cardScalable') || card.querySelector('.cardBox');
            if (!box) continue;
            var o = box.querySelector('.har-cprog');
            if (!it) { if (o) o.remove(); continue; }
            var text = it.phase === 'downloading' ? pct(it.progress) + '%' : progText(it);
            var key = text + '|' + pct(it.progress) + '|' + it.phase;
            if (o && o.getAttribute('data-k') === key) continue;
            if (!o) { o = el('div', 'har-cprog'); o.setAttribute('aria-hidden', 'true'); box.appendChild(o); }
            o.setAttribute('data-k', key);
            o.innerHTML = '';
            o.appendChild(el('div', null, text));
            o.appendChild(bar(it.progress, progClass(it)));
        }
    }

    function tickProgress() {
        if (!info || !info.posterProgress) return;
        var due = Date.now() - prog.at > (prog.any ? 8000 : 60000);
        if (!due && !prog.any) return;
        var hasCards = document.querySelector('.card[data-id]');
        if (!hasCards && !detailsId()) return;
        if (!prog.loading && due) {
            prog.loading = true;
            request('GET', 'HolyArrsRequests/Progress').then(function (d) {
                var m = {};
                (d.items || []).forEach(function (x) { m[x.jellyfinId] = x; });
                var hadProgress = prog.any;
                prog.map = m;
                prog.any = (d.items || []).length > 0;
                prog.at = Date.now();
                prog.loading = false;
                // Paint once when the last download finishes to remove stale badges.
                if (prog.any || hadProgress) { prog.paintedAt = prog.at; paintCards(); }
            }).catch(function () { prog.loading = false; prog.at = Date.now(); });
        }
        if (prog.any && Date.now() - prog.paintedAt > 1500) { prog.paintedAt = Date.now(); paintCards(); }
    }
