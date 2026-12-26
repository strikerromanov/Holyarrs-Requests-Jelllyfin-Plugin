    /* ---------- movie and show pages ---------- */

    function detailsId() {
        var m = /[?&]id=([0-9a-fA-F-]{32,36})/.exec(window.location.hash || '');
        return m ? m[1].replace(/-/g, '').toLowerCase() : null;
    }

    function tickDetails() {
        var id = detailsId();
        if (!id) return;
        var page = visible(document.querySelectorAll('.itemDetailPage'));
        if (!page) return;
        var host = page.querySelector('.detailPageContent') || page;
        var existing = host.querySelector('#' + SIMILAR_ID);
        if (existing && existing.dataset.key === id) return;
        if (state.detailsKey === id && !existing) return; // nothing to show for this one
        if (existing) existing.remove();
        state.detailsKey = id;
        cached('sim:' + id, 600000, function () {
            return request('GET', 'HolyArrsRequests/Similar?itemId=' + id);
        }).then(function (d) {
            if (detailsId() !== id || !d.results || !d.results.length) return;
            var pg = visible(document.querySelectorAll('.itemDetailPage'));
            if (!pg) return;
            var h = pg.querySelector('.detailPageContent') || pg;
            if (h.querySelector('#' + SIMILAR_ID)) return;
            var sec = rowSection(SIMILAR_ID, 'More like this to request', 'Not in your library yet. ' + tapWord() + ' a poster for details' + (isTv() ? '.' : ', or request it from here.'));
            sec.dataset.key = id;
            fillRow(sec, d.results, null);
            h.appendChild(sec);
        }).catch(function () { /* quiet on details pages */ });
    }
