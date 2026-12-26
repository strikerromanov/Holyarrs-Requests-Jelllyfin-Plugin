    /* ---------- title-page buttons: Report a problem, Request more seasons ---------- */

    function detailButton(cls, icon, label, fn) {
        var b = el('button', 'button-flat detailButton emby-button har-dbtn ' + (isTv() ? 'show-focus ' : '') + cls);
        b.type = 'button';
        b.title = label;
        b.setAttribute('aria-label', label);
        var c = el('div', 'detailButton-content');
        var s = el('span', 'material-icons detailButton-icon ' + icon);
        s.setAttribute('aria-hidden', 'true');
        c.appendChild(s);
        b.appendChild(c);
        b.onclick = function () { fn(b); };
        return b;
    }

    // How many seasons of a show could still be requested.
    function missingSeasons(tmdb) {
        return cached('show:' + tmdb, 120000, function () {
            return request('GET', 'HolyArrsRequests/Show?tmdbId=' + encodeURIComponent(tmdb));
        }).then(function (d) {
            return (d.seasons || []).filter(function (s) { return s.number > 0 && (s.state === 'none' || s.state === 'partial'); }).length;
        });
    }

    function placeDetailButtons(page, id, it) {
        var row = page.querySelector('.mainDetailButtons');
        if (!row) return;
        [].forEach.call(row.querySelectorAll('.har-dbtn'), function (b) { if (b.getAttribute('data-for') !== id) b.remove(); });
        if (!it) return;
        if (info.seasonDownload && !isTv() && (it.type === 'Season' || it.type === 'Series') && it.progressId && !row.querySelector('.har-sd-btn')) {
            var sd = detailButton('har-sd-btn', 'file_download', 'Download season', function (b) {
                openSeasonDownload({ seriesId: it.progressId, seasonId: it.type === 'Season' ? id : null, name: it.type === 'Season' ? it.name + ' · ' + it.what : it.name }, b);
            });
            sd.setAttribute('data-for', id);
            row.appendChild(sd);
        }
        if (!row.querySelector('.har-report-btn') && state.reportFor !== id) {
            state.reportFor = id;
            cached('canreport:' + id, 600000, function () { return request('GET', 'HolyArrsRequests/CanReport?itemId=' + id); }).then(function (r) {
                state.reportFor = null;
                if (!r.ok || detailsId() !== id || row.querySelector('.har-report-btn')) return;
                var rb = detailButton('har-report-btn', 'flag', 'Report a problem', function (b) {
                    openReportModal({ itemId: id, name: it.name, what: it.what }, b);
                });
                rb.setAttribute('data-for', id);
                row.insertBefore(rb, row.querySelector('.har-tools-btn'));
            }).catch(function () { state.reportFor = null; });
        }
        // Admins: search now, releases and seasons, on the title page's admin panel.
        if (info.isAdmin && it.tmdb && it.kind && (it.type === 'Movie' || it.type === 'Series') && !row.querySelector('.har-tools-btn')) {
            var tb = detailButton('har-tools-btn', 'tune', 'HolyArrs tools', function (b) {
                openTitle({ kind: it.kind, tmdbId: it.tmdb, name: it.name, year: it.year, poster: jellyfinPoster(id) }, b, { admin: true });
            });
            tb.setAttribute('data-for', id);
            row.appendChild(tb);
        }
        if (it.type === 'Series' && it.tmdb && info.canRequest && !row.querySelector('.har-more-btn') && state.moreFor !== id) {
            state.moreFor = id;
            missingSeasons(it.tmdb).then(function (n) {
                state.moreFor = null;
                if (!n || detailsId() !== id || row.querySelector('.har-more-btn')) return;
                var mb = detailButton('har-more-btn', 'playlist_add', 'Request more seasons (' + n + ' missing)', function (b) {
                    openModal({ kind: 'show', tmdbId: it.tmdb, name: it.name, year: it.year, poster: jellyfinPoster(id), status: 'available' },
                        function () { forgetCaches(); state.moreFor = null; var x = row.querySelector('.har-more-btn'); if (x) x.remove(); }, b);
                });
                mb.setAttribute('data-for', id);
                var report = row.querySelector('.har-report-btn');
                row.insertBefore(mb, report || null);
            }).catch(function () { state.moreFor = null; });
        }
    }
