    /* ---------- search page ---------- */

    function visible(nodes) {
        for (var i = 0; i < nodes.length; i++) {
            if (!nodes[i].classList.contains('hide') && nodes[i].offsetParent !== null) return nodes[i];
        }
        return null;
    }

    function searchPage() { return visible(document.querySelectorAll('#searchPage')); }

    var SEARCH_INPUT = '.searchfields-txtSearch, input[type="search"]';

    function currentQuery(page) {
        var input = page && page.querySelector(SEARCH_INPUT);
        if (input) return input.value || '';
        var m = /[?&]query=([^&]*)/.exec(window.location.hash || '');
        return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
    }

    function mountPoint(page, id) {
        var sec = page.querySelector('#' + id);
        if (!sec) {
            sec = el('div');
            sec.id = id;
            page.appendChild(sec);
        }
        return sec;
    }

    var hideOwned = false;

    function showResults(sec, results, empty) {
        if (!results || !results.some(function (item) { return item.status === 'available'; })) {
            fillRow(sec, results, empty);
            return;
        }
        var toggle = chipButton(lang() === 'fr' ? 'Masquer les titres disponibles' : 'Hide in library', hideOwned, function () {
            hideOwned = !hideOwned;
            draw();
        });
        sec.appendChild(toggle);
        function draw() {
            toggle.setAttribute('aria-pressed', String(hideOwned));
            toggle.classList.toggle('har-on', hideOwned);
            var items = hideOwned ? results.filter(function (it) { return it.status !== 'available'; }) : results;
            fillRow(sec, items, lang() === 'fr' ? 'Tous ces titres sont disponibles.' : 'All results are in your library.');
        }
        draw();
    }

    function runSearch(page, query) {
        var root = mountPoint(page, SEARCH_ID);
        var my = state.seq;
        function current() {
            return my === state.seq && page === searchPage() && currentQuery(page).trim() === query;
        }
        root.innerHTML = '';
        root.dataset.key = query;
        if (query.length >= 2) {
            var sec = rowSection(null, 'Request from HolyArrs', 'Not finding it above? ' + tapWord() + ' a title to request it, or choose seasons for a show.');
            sec.appendChild(el('div', 'har-msg', 'Searching…'));
            root.appendChild(sec);
            cached('s:' + query.toLowerCase(), 120000, function () {
                return request('GET', 'HolyArrsRequests/Search?query=' + encodeURIComponent(query));
            }).then(function (d) {
                if (current()) showResults(sec, d.results, 'Nothing found for "' + query + '".');
            }).catch(function (e) {
                if (current()) fillRow(sec, null, e.message);
            });
            cached('pp:' + query.toLowerCase(), 300000, function () {
                return request('GET', 'HolyArrsRequests/People?query=' + encodeURIComponent(query));
            }).then(function (d) {
                if (!current() || !d.people || !d.people.length) return;
                var ps = rowSection(null, 'People', tapWord() + ' someone to see all their movies and shows.');
                var row = el('div', 'har-row focuscontainer-x');
                d.people.forEach(function (p) { row.appendChild(personCard(p)); });
                ps.appendChild(row);
                root.appendChild(ps);
            }).catch(function () { /* optional row */ });
            return;
        }
        // A single character is below the search threshold and isn't an empty Discover page.
        if (query) return;
        var rows = [
            ['Trending now', 'row=trending'],
            ['Popular movies', 'row=popular&kind=movie'],
            ['Popular shows', 'row=popular&kind=show'],
            ['Coming soon', 'row=upcoming&kind=movie']
        ];
        var genres = rowSection(null, 'Browse by genre');
        cached('genres', 3600000, function () { return request('GET', 'HolyArrsRequests/Genres'); }).then(function (d) {
            if (!current() || !d.genres || !d.genres.length) { genres.remove(); return; }
            var gc = el('div', 'har-chips');
            d.genres.forEach(function (g) { var c = chipButton(g.name, false, function () { openGenre(g.name, c); }); gc.appendChild(c); });
            genres.appendChild(gc);
        }).catch(function () { genres.remove(); });
        rows.forEach(function (r, i) {
            if (i === 1) root.appendChild(genres);
            var sec = rowSection(null, r[0], i === 0 ? 'Discover from HolyArrs. ' + tapWord() + ' a poster for details and seasons.' : null);
            sec.appendChild(el('div', 'har-msg', 'Loading…'));
            root.appendChild(sec);
            cached('d:' + r[1], 600000, function () {
                return request('GET', 'HolyArrsRequests/Discover?' + r[1]);
            }).then(function (d) {
                if (!current()) return;
                if (!fillRow(sec, d.results, null)) sec.remove();
            }).catch(function (e) {
                if (current()) fillRow(sec, null, e.message);
            });
        });
    }

    function resetSearch() {
        if (state.searchKey === null) return;
        ++state.seq;
        clearTimeout(state.timer);
        state.timer = null;
        state.searchKey = null;
        state.searchPage = null;
    }

    function tickSearch() {
        var page = searchPage();
        if (!page) { resetSearch(); return; }
        var q = currentQuery(page).trim();
        var root = page.querySelector('#' + SEARCH_ID);
        if (page === state.searchPage && q === state.searchKey &&
            (state.timer || (root && root.dataset.key === q))) return;

        // Invalidate callbacks immediately, including during the debounce window.
        resetSearch();
        state.searchPage = page;
        state.searchKey = q;
        if (root) root.innerHTML = '';
        var my = state.seq;
        state.timer = setTimeout(function () {
            if (my !== state.seq) return;
            state.timer = null;
            if (document.hidden || !authenticated() || !/#\/search/i.test(window.location.hash)) {
                resetSearch();
                return;
            }
            if (page !== searchPage() || currentQuery(page).trim() !== q) {
                tickSearch();
                return;
            }
            runSearch(page, q);
        }, q ? 300 : 50);
    }
