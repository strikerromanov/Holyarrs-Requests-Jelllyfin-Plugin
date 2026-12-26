    /* ---------- people on Jellyfin's own person pages ---------- */

    var PERSON_ID = 'holyarrs-person-section';

    function placePersonRows(page, id, it) {
        var host = page.querySelector('.detailPageContent') || page;
        var existing = host.querySelector('#' + PERSON_ID);
        if (existing && existing.dataset.key === id) return;
        if (state.personFor === id) return;
        if (existing) existing.remove();
        state.personFor = id;
        cached('person:' + it.tmdb, 600000, function () {
            return request('GET', 'HolyArrsRequests/Person?tmdbId=' + encodeURIComponent(it.tmdb));
        }).then(function (p) {
            if (detailsId() !== id || host.querySelector('#' + PERSON_ID)) return;
            var wrap = el('div');
            wrap.id = PERSON_ID;
            wrap.dataset.key = id;
            var movies = (p.movies || []).filter(function (x) { return x.status !== 'available'; });
            var shows = (p.shows || []).filter(function (x) { return x.status !== 'available'; });
            if (!movies.length && !shows.length) return;
            var s1 = rowSection(null, 'Request from HolyArrs', 'Movies and shows with ' + (p.name || it.name) + ' that aren\'t in your library. ' + tapWord() + ' a poster for details.');
            var all = el('button', 'har-link', 'See everything with ' + (p.name || it.name) + ' →');
            all.type = 'button';
            all.onclick = function () { openPerson(it.tmdb, p.name || it.name, all); };
            s1.appendChild(all);
            wrap.appendChild(s1);
            if (movies.length) { var m = rowSection(null, 'Movies'); fillRow(m, movies.slice(0, 30), null); wrap.appendChild(m); }
            if (shows.length) { var s = rowSection(null, 'Shows'); fillRow(s, shows.slice(0, 30), null); wrap.appendChild(s); }
            host.appendChild(wrap);
        }).catch(function () { /* quiet on details pages */ });
    }
