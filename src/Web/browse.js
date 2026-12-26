    /* ---------- title, person, genre and streaming service pages ---------- */

    // One full-screen page with its own history: title -> actor -> title -> ... Back goes one step back.
    var br = null;

    function inBrowse() { return !!(br && modalEl === br.ov); }

    function openTitle(item, opener, opts, onChange) {
        browseGo({ type: 'title', kind: item.kind, tmdbId: String(item.tmdbId), item: item, admin: !!(opts && opts.admin), onChange: onChange }, opener);
    }
    function openPerson(id, name, opener) { browseGo({ type: 'person', id: String(id), name: name }, opener); }
    function openGenre(name, opener) { browseGo({ type: 'genre', name: name }, opener); }
    function openService(s, opener) { browseGo({ type: 'service', id: s.id, name: s.name, logo: s.logo }, opener); }
    function openBrowse(type, x, opener) { browseGo({ type: type, id: x.id, name: x.name, logo: x.logo }, opener); }

    function iconButton(icon, label, fn) {
        var b = el('button', 'har-ibtn');
        b.type = 'button';
        b.title = label;
        b.setAttribute('aria-label', label);
        var s = el('span', 'material-icons ' + icon);
        s.setAttribute('aria-hidden', 'true');
        b.appendChild(s);
        b.onclick = fn;
        return b;
    }

    function browseGo(entry, opener) {
        if (!inBrowse()) {
            closeModal(true);
            addStyle();
            modalOpener = opener || document.activeElement;
            var ov = el('div', 'har-br focuscontainer');
            ov.setAttribute('role', 'dialog');
            ov.setAttribute('aria-modal', 'true');
            var top = el('div', 'har-br-bar');
            var back = iconButton('arrow_back', 'Back', function () { browseBack(); });
            var crumb = el('div', 'har-br-crumb');
            var close = iconButton('close', 'Close', function () { closeModal(); });
            top.appendChild(back);
            top.appendChild(crumb);
            top.appendChild(close);
            var body = el('div', 'har-br-body');
            ov.appendChild(top);
            ov.appendChild(body);
            document.body.appendChild(ov);
            br = { ov: ov, body: body, back: back, crumb: crumb, stack: [], seq: 0, trailer: null };
            modalEl = ov;
            savedOverflow = document.documentElement.style.overflow;
            document.documentElement.style.overflow = 'hidden';
            window.addEventListener('keydown', onKey, true);
        } else if (br.stack.length) {
            br.stack[br.stack.length - 1].scroll = br.ov.scrollTop;
        }
        br.stack.push(entry);
        browseRender(false);
    }

    function browseBack() {
        if (!br) return;
        if (br.trailer) { closeTrailer(); return; }
        if (br.stack.length <= 1) { closeModal(); return; }
        br.stack.pop();
        browseRender(true);
    }

    function stale(my) { return !br || br.seq !== my; }

    function browseRender(restore) {
        var e = br.stack[br.stack.length - 1];
        var my = ++br.seq;
        closeTrailer();
        br.body.innerHTML = '';
        br.ov.scrollTop = 0;
        br.back.title = br.stack.length > 1 ? 'Back' : 'Close';
        br.back.setAttribute('aria-label', br.back.title);
        br.crumb.textContent = e.type === 'genre' ? e.name : e.type === 'service' ? e.name : (e.name || (e.item && e.item.name) || '');
        br.ov.setAttribute('aria-label', br.crumb.textContent || 'Details');
        focusEl(br.back);
        function done(focusTarget) {
            if (stale(my)) return;
            if (restore && e.scroll) br.ov.scrollTop = e.scroll;
            if (focusTarget) focusEl(focusTarget);
        }
        if (e.type === 'title') renderTitle(e, my, done);
        else if (e.type === 'person') renderPerson(e, my, done);
        else renderBrowseList(e, my, done);
    }

    function closeTrailer() {
        if (br && br.trailer) {
            var opener = br.trailer.opener;
            br.trailer.remove();
            br.trailer = null;
            if (opener && document.body.contains(opener)) focusEl(opener);
        }
    }

    function openTrailer(key, name, opener) {
        closeTrailer();
        var t = el('div', 'har-trailer');
        var f = el('iframe');
        f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(key) + '?autoplay=1&rel=0&modestbranding=1';
        f.title = 'Trailer: ' + (name || '');
        f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
        f.setAttribute('allowfullscreen', '');
        var x = closeButton();
        x.type = 'button';
        x.setAttribute('aria-label', 'Close trailer');
        x.onclick = closeTrailer;
        t.appendChild(f);
        t.appendChild(x);
        t.addEventListener('click', function (ev) { if (ev.target === t) closeTrailer(); });
        t.opener = opener;
        br.ov.appendChild(t);
        br.trailer = t;
        focusEl(x);
    }

    // Scores from MDBList (IMDb, Rotten Tomatoes, Metacritic, Letterboxd, Trakt). The server saves them for a week;
    // here the latest 600 are kept and asked for in batches, one call for a whole page of cards.
    var scoreStore = {};
    var scoreQueue = [];
    var scoreTimer = null;
    var scoreWaits = 0;

    function wantScores(item, cb) {
        if (!item || !item.tmdbId || (item.kind !== 'movie' && item.kind !== 'show')) return;
        if (info && !info.scores) return;
        var key = item.kind + ':' + item.tmdbId;
        if (Object.prototype.hasOwnProperty.call(scoreStore, key)) {
            if (scoreStore[key]) cb(scoreStore[key]);
            return;
        }
        scoreQueue.push({ key: key, cb: cb });
        if (!scoreTimer) scoreTimer = setTimeout(flushScores, 80);
    }

    function flushScores() {
        scoreTimer = null;
        if (!info) {
            // Settings not loaded yet: wait a little, then give up quietly.
            if (++scoreWaits < 20) scoreTimer = setTimeout(flushScores, 300);
            else scoreQueue = [];
            return;
        }
        var q = scoreQueue;
        scoreQueue = [];
        if (!info.scores || !q.length) return;
        var keys = [];
        q.forEach(function (x) { if (keys.indexOf(x.key) < 0) keys.push(x.key); });
        for (var i = 0; i < keys.length; i += 60) {
            (function (part) {
                request('GET', 'HolyArrsRequests/Scores?items=' + encodeURIComponent(part.join(','))).then(function (r) {
                    var got = (r && r.scores) || {};
                    part.forEach(function (k) {
                        delete scoreStore[k];
                        scoreStore[k] = got[k] || null;
                    });
                    var stored = Object.keys(scoreStore);
                    for (var j = 0; j < stored.length - 600; j++) delete scoreStore[stored[j]];
                }).catch(function () { /* no scores this time */ }).then(function () {
                    q.forEach(function (x) {
                        if (part.indexOf(x.key) >= 0 && scoreStore[x.key]) {
                            try { x.cb(scoreStore[x.key]); } catch (e) { /* card gone */ }
                        }
                    });
                });
            })(keys.slice(i, i + 60));
        }
    }

    function cardScoreText(sc) {
        if (!sc) return '';
        var p = [];
        if (sc.imdb != null) p.push('IMDb ' + sc.imdb.toFixed(1));
        if (sc.rt != null) p.push((sc.rt >= 60 ? '🍅 ' : '🤢 ') + sc.rt + '%');
        if (!p.length && sc.metacritic != null) p.push('Metacritic ' + sc.metacritic);
        if (!p.length && sc.letterboxd != null) p.push('Letterboxd ' + sc.letterboxd.toFixed(1));
        return p.join(' · ');
    }

    function scoreTitle(sc) {
        var p = [];
        if (sc.imdb != null) p.push('IMDb ' + sc.imdb.toFixed(1) + '/10');
        if (sc.rt != null) p.push('Rotten Tomatoes critics ' + sc.rt + '%');
        if (sc.popcorn != null) p.push('audience ' + sc.popcorn + '%');
        if (sc.metacritic != null) p.push('Metacritic ' + sc.metacritic);
        if (sc.letterboxd != null) p.push('Letterboxd ' + sc.letterboxd.toFixed(1) + '/5');
        return p.join(', ');
    }

    function scoreBadges(d, sc) {
        var row = el('div', 'har-scores');
        var tv = isTv();
        var path = function (u) { return typeof u === 'string' && /^\/[^\s]*$/.test(u) ? u : null; };
        function add(cls, tag, value, suffix, title, href) {
            var b = el(href && !tv ? 'a' : 'span', 'har-score');
            if (href && !tv) { b.href = href; b.target = '_blank'; b.rel = 'noopener noreferrer'; }
            b.title = title;
            var t = el('span', 'har-ss ' + cls, tag);
            b.appendChild(t);
            b.appendChild(el('b', null, value));
            if (suffix) b.appendChild(el('i', null, suffix));
            row.appendChild(b);
            return t;
        }
        if (sc.imdb != null) add('har-ss-imdb', 'IMDb', sc.imdb.toFixed(1), '/10', 'IMDb' + (sc.imdbVotes ? ', ' + sc.imdbVotes.toLocaleString() + ' votes' : ''),
            sc.imdbId || d.imdbId ? 'https://www.imdb.com/title/' + encodeURIComponent(sc.imdbId || d.imdbId) + '/' : null);
        var rtLink = path(sc.rtUrl) ? 'https://www.rottentomatoes.com' + sc.rtUrl : null;
        if (sc.rt != null) add(sc.rt >= 60 ? 'har-ss-rt' : 'har-ss-rot', sc.rt >= 60 ? '🍅' : '🤢', sc.rt + '%', null, 'Rotten Tomatoes critics (Tomatometer)', rtLink);
        if (sc.popcorn != null) add('har-ss-rt', '🍿', sc.popcorn + '%', null, 'Rotten Tomatoes audience (Popcornmeter)', rtLink);
        if (sc.metacritic != null) {
            var mt = add('har-ss-mc', 'MC', String(sc.metacritic), null, 'Metacritic', path(sc.metacriticUrl) ? 'https://www.metacritic.com' + sc.metacriticUrl + '/' : null);
            mt.style.background = sc.metacritic >= 61 ? '#00ce7a' : sc.metacritic >= 40 ? '#ffbd3f' : '#ff6874';
            if (sc.metacritic >= 40 && sc.metacritic < 61) mt.style.color = '#000';
        }
        if (sc.letterboxd != null) add('har-ss-lb', 'LB', sc.letterboxd.toFixed(1), '/5', 'Letterboxd', path(sc.letterboxdUrl) ? 'https://letterboxd.com' + sc.letterboxdUrl : null);
        if (sc.trakt != null) add('har-ss-trakt', 'Trakt', sc.trakt + '%', null, 'Trakt', 'https://trakt.tv/search/tmdb/' + encodeURIComponent(d.tmdbId) + '?id_type=' + (d.kind === 'show' ? 'show' : 'movie'));
        if (d.score) add('har-ss-tmdb', 'TMDB', d.score.toFixed(1), '/10', 'TMDB' + (d.votes ? ', ' + d.votes.toLocaleString() + ' votes' : ''),
            'https://www.themoviedb.org/' + (d.kind === 'show' ? 'tv' : 'movie') + '/' + encodeURIComponent(d.tmdbId));
        return row.children.length > 1 ? row : null;
    }

    function linkButton(label, href) {
        var a = el('a', 'har-btn har-lbtn', label);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        return a;
    }

    function actionButton(label, cls, fn) {
        var b = el('button', 'har-btn har-lbtn ' + (cls || ''), label);
        b.type = 'button';
        b.onclick = function () { fn(b); };
        return b;
    }

    function runtimeText(min) {
        if (!min) return null;
        var h = Math.floor(min / 60), m = min % 60;
        return (h ? h + 'h ' : '') + (m ? m + 'm' : '');
    }

    function personCard(p) {
        var c = el('div', 'har-pcard');
        var b = el('button', 'har-pphoto');
        b.type = 'button';
        b.setAttribute('aria-label', (p.name || '') + (p.character ? ', ' + p.character : ''));
        if (p.profile) { var img = el('img'); img.loading = 'lazy'; img.alt = ''; img.src = p.profile; b.appendChild(img); }
        else b.appendChild(el('span', 'har-pinit', (p.name || '?').split(' ').map(function (w) { return w.charAt(0); }).slice(0, 2).join('')));
        b.onclick = function () { openPerson(p.id, p.name, b); };
        c.appendChild(b);
        c.appendChild(el('div', 'har-title', p.name || ''));
        var sub = p.character || (p.department && p.department !== 'Acting' ? p.department : null) || (p.knownFor && p.knownFor.length ? p.knownFor.join(', ') : null);
        if (sub) c.appendChild(el('div', 'har-meta', sub));
        return c;
    }

    function personRow(sec, people) {
        var row = el('div', 'har-row focuscontainer-x');
        people.forEach(function (p) { if (p.id) row.appendChild(personCard(p)); });
        sec.appendChild(row);
    }

    function pageSection(title) {
        var s = el('div', 'har-sec har-psec');
        if (title) s.appendChild(el('h2', null, title));
        br.body.appendChild(s);
        return s;
    }

    function grid(items) {
        var g = el('div', 'har-grid');
        items.forEach(function (it) { g.appendChild(card(it)); });
        return g;
    }

    function renderTitle(e, my, done) {
        var it = e.item || { kind: e.kind, tmdbId: e.tmdbId };
        var hero = el('div', 'har-hero');
        var bg = el('div', 'har-hero-bg');
        hero.appendChild(bg);
        var inner = el('div', 'har-hero-in');
        hero.appendChild(inner);
        var pw = el('div', 'har-hero-poster');
        inner.appendChild(pw);
        var hb = el('div', 'har-hero-body');
        inner.appendChild(hb);
        var h = el('h1', 'har-h1', it.name || '');
        hb.appendChild(h);
        var facts = el('div', 'har-facts', (it.kind === 'show' ? 'Show' : 'Movie') + (it.year ? ' · ' + it.year : ''));
        hb.appendChild(facts);
        var loading = el('div', 'har-msg', 'Loading…');
        hb.appendChild(loading);
        br.body.appendChild(hero);
        function poster(src) {
            pw.innerHTML = '';
            if (!src) { pw.style.display = 'none'; return; }
            pw.style.display = '';
            var img = el('img'); img.alt = ''; img.src = src; pw.appendChild(img);
        }
        poster(it.poster);

        cached('title:' + it.kind + ':' + it.tmdbId, 300000, function () {
            return request('GET', 'HolyArrsRequests/Title?kind=' + it.kind + '&tmdbId=' + encodeURIComponent(it.tmdbId));
        }).then(function (d) {
            if (stale(my)) return;
            loading.remove();
            it.name = d.name || it.name;
            it.year = d.year || it.year;
            it.poster = d.poster || it.poster;
            it.overview = d.overview || it.overview;
            it.status = d.status;
            it.jellyfinId = d.jellyfinId;
            br.crumb.textContent = it.name || '';
            if (d.backdrop) bg.style.backgroundImage = 'url("' + d.backdrop.replace(/"/g, '%22') + '")';
            poster(it.poster);
            if (d.logo) {
                h.textContent = '';
                var lg = el('img', 'har-hero-logo');
                lg.alt = it.name || '';
                lg.src = d.logo;
                h.appendChild(lg);
            } else {
                h.textContent = it.name || '';
            }

            var f = [it.kind === 'show' ? 'Show' : 'Movie'];
            if (d.year) f.push(d.kind === 'show' && d.lastAired && d.state === 'Ended' && d.lastAired.slice(0, 4) !== String(d.year) ? d.year + '–' + d.lastAired.slice(0, 4) : String(d.year));
            if (d.seasons) f.push(d.seasons + (d.seasons === 1 ? ' season' : ' seasons'));
            if (runtimeText(d.runtime)) f.push(runtimeText(d.runtime));
            if (d.rating) f.push(d.rating);
            if (d.score) f.push('★ ' + d.score.toFixed(1));
            if (d.kind === 'show' && d.state) f.push(d.state);
            facts.textContent = f.join(' · ');
            wantScores(d, function (sc) {
                var row = scoreBadges(d, sc);
                if (!row || !facts.parentNode) return;
                facts.parentNode.insertBefore(row, facts.nextSibling);
                // The TMDB score moves into the badge row.
                facts.textContent = f.filter(function (x) { return !/^★ /.test(x); }).join(' · ');
            });

            if (d.genres && d.genres.length) {
                var gc = el('div', 'har-chips har-genres');
                d.genres.forEach(function (g) {
                    var c = chipButton(g, false, function () { openGenre(g, c); });
                    gc.appendChild(c);
                });
                hb.appendChild(gc);
            }
            if (d.tagline) hb.appendChild(el('p', 'har-tagline', d.tagline));
            if (d.overview) hb.appendChild(el('p', 'har-over', d.overview));
            var lead = (d.crew || []).filter(function (p) { return p.role === 'director' || p.role === 'creator'; });
            if (lead.length) {
                var by = el('div', 'har-by');
                by.appendChild(el('span', null, (lead[0].role === 'creator' ? 'Created by ' : 'Directed by ')));
                lead.slice(0, 3).forEach(function (p, i) {
                    if (i) by.appendChild(el('span', null, ', '));
                    var a = el('button', 'har-link', p.name);
                    a.type = 'button';
                    a.onclick = function () { openPerson(p.id, p.name, a); };
                    by.appendChild(a);
                });
                hb.appendChild(by);
            }
            var from = (d.kind === 'show' ? (d.networks || []).map(function (x) { return { type: 'network', x: x }; }) : [])
                .concat((d.companies || []).slice(0, d.kind === 'show' ? 2 : 3).map(function (x) { return { type: 'company', x: x }; }));
            if (from.length) {
                var fr = el('div', 'har-by har-from');
                fr.appendChild(el('span', null, d.kind === 'show' ? 'On ' : 'From '));
                from.forEach(function (f, i) {
                    if (i) fr.appendChild(el('span', null, ', '));
                    var a = el('button', 'har-link', f.x.name);
                    a.type = 'button';
                    a.title = 'More from ' + f.x.name;
                    a.onclick = function () { openBrowse(f.type, f.x, a); };
                    fr.appendChild(a);
                });
                hb.appendChild(fr);
            }
            if (d.outDate && !d.isOut && d.status !== 'available') {
                var od = new Date(d.outDate + 'T00:00:00');
                hb.appendChild(el('div', 'har-outdate', (d.kind === 'show' ? 'First episode ' : 'Out to watch at home ') + od.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })));
            }

            // Request (or play), with the same choices as the request window.
            var area = el('div', 'har-req');
            hb.appendChild(area);
            var item = { kind: d.kind, tmdbId: d.tmdbId, name: it.name, year: it.year, poster: it.poster, overview: it.overview, status: d.status, jellyfinId: d.jellyfinId };
            var changed = function () {
                it.status = item.status;
                delete cache['title:' + it.kind + ':' + it.tmdbId];
                if (e.onChange) e.onChange();
            };
            if (d.kind === 'show') showSeasons(item, area, el('div'), changed);
            else movieActions(item, area, changed);

            var links = el('div', 'har-links');
            if (d.status !== 'available') {
                var wl = actionButton('', '', function (b) {
                    b.disabled = true;
                    var on = d.onWatchlist;
                    (on ? request('DELETE', 'HolyArrsRequests/Watchlist?kind=' + d.kind + '&tmdbId=' + encodeURIComponent(d.tmdbId))
                        : request('POST', 'HolyArrsRequests/Watchlist', { kind: d.kind, tmdbId: d.tmdbId, name: it.name, poster: it.poster }))
                        .then(function () {
                            d.onWatchlist = !on;
                            state.homeAt = 0;
                            toast(on ? 'Removed from your watchlist.' : d.isOut || !d.outDate ? 'Added to your watchlist.' : 'Added to your watchlist. You\'ll get a notice when it\'s out.');
                            wlLabel();
                        })
                        .catch(function (err) { toast(err.message); })
                        .then(function () { b.disabled = false; });
                });
                var wlLabel = function () { wl.textContent = d.onWatchlist ? '✓ On my watchlist' : d.isOut || !d.outDate ? '+ Watchlist' : '+ Tell me when it\'s out'; };
                wlLabel();
                links.appendChild(wl);
            }
            if (d.trailer && d.trailer.key) {
                links.appendChild(actionButton('▶ Trailer', '', function (b) { openTrailer(d.trailer.key, it.name, b); }));
            }
            if (!isTv()) {
                if (d.imdbId) links.appendChild(linkButton('IMDb ↗', 'https://www.imdb.com/title/' + encodeURIComponent(d.imdbId) + '/'));
                links.appendChild(linkButton('TMDB ↗', 'https://www.themoviedb.org/' + (d.kind === 'show' ? 'tv' : 'movie') + '/' + encodeURIComponent(d.tmdbId)));
                if (info && info.holyArrsWebUrl) links.appendChild(linkButton('HolyArrs ↗', info.holyArrsWebUrl + '/title/' + d.kind + '/' + encodeURIComponent(d.tmdbId)));
            }
            if (links.children.length) hb.appendChild(links);

            if (d.streaming && d.streaming.length) {
                var ws = pageSection('Where to watch');
                var sv = el('div', 'har-svcs');
                d.streaming.forEach(function (s) {
                    var b = el('button', 'har-svc');
                    b.type = 'button';
                    b.title = 'More on ' + s.name;
                    b.setAttribute('aria-label', 'More on ' + s.name);
                    if (s.logo) { var im = el('img'); im.alt = ''; im.src = s.logo; b.appendChild(im); }
                    b.appendChild(el('span', null, s.name));
                    b.onclick = function () { openService(s, b); };
                    sv.appendChild(b);
                });
                ws.appendChild(sv);
            }
            if (d.cast && d.cast.length) personRow(pageSection('Cast'), d.cast);
            if (d.collection && d.collection.parts && d.collection.parts.length > 1) collectionSection(d.collection);
            if (d.keywords && d.keywords.length) {
                var kc = el('div', 'har-chips har-tags');
                d.keywords.forEach(function (k) {
                    var c = chipButton(k.name, false, function () { openBrowse('keyword', k, c); });
                    kc.appendChild(c);
                });
                pageSection('Themes').appendChild(kc);
            }
            if (d.titleId) adminPanel(pageSection(null), d, e.admin);
            if (d.similar && d.similar.length) fillRow(pageSection('More like this'), d.similar, null);
            cached('more:' + it.kind + ':' + it.tmdbId, 600000, function () {
                return request('GET', 'HolyArrsRequests/MoreFrom?kind=' + it.kind + '&tmdbId=' + encodeURIComponent(it.tmdbId));
            }).then(function (m) {
                if (stale(my) || !m.results || !m.results.length) return;
                fillRow(pageSection('More from ' + m.person + (m.role === 'creator' ? ' (creator)' : ' (director)')), m.results, null);
            }).catch(function () { /* optional row */ });
            done();
        }).catch(function (err) {
            if (stale(my)) return;
            loading.textContent = 'Could not load: ' + err.message;
            done();
        });
    }

    function renderPerson(e, my, done) {
        var head = el('div', 'har-person');
        var ph = el('div', 'har-person-photo');
        head.appendChild(ph);
        var hb = el('div', 'har-hero-body');
        head.appendChild(hb);
        hb.appendChild(el('h1', 'har-h1', e.name || ''));
        var loading = el('div', 'har-msg', 'Loading…');
        hb.appendChild(loading);
        br.body.appendChild(head);

        cached('person:' + e.id, 600000, function () {
            return request('GET', 'HolyArrsRequests/Person?tmdbId=' + encodeURIComponent(e.id));
        }).then(function (p) {
            if (stale(my)) return;
            loading.remove();
            e.name = p.name || e.name;
            br.crumb.textContent = e.name || '';
            hb.firstChild.textContent = e.name || '';
            if (p.profile) { var img = el('img'); img.alt = ''; img.src = p.profile; ph.appendChild(img); } else ph.style.display = 'none';
            var f = [];
            if (p.department) f.push(p.department === 'Acting' ? 'Actor' : p.department);
            if (p.birthday) {
                var born = new Date(p.birthday + 'T00:00:00');
                var end = p.deathday ? new Date(p.deathday + 'T00:00:00') : new Date();
                var age = end.getFullYear() - born.getFullYear() - ((end.getMonth() < born.getMonth() || (end.getMonth() === born.getMonth() && end.getDate() < born.getDate())) ? 1 : 0);
                f.push('Born ' + born.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) + (p.deathday ? '' : ' (' + age + ')'));
                if (p.deathday) f.push('Died ' + end.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) + ' (' + age + ')');
            }
            if (p.birthplace) f.push(p.birthplace);
            if (f.length) hb.appendChild(el('div', 'har-facts', f.join(' · ')));
            if (p.biography) {
                var bio = el('p', 'har-over har-bio', p.biography);
                hb.appendChild(bio);
                if (p.biography.length > 420) {
                    var more = el('button', 'har-link', 'Read more');
                    more.type = 'button';
                    more.onclick = function () { var open = bio.classList.toggle('har-open'); more.textContent = open ? 'Show less' : 'Read more'; };
                    hb.appendChild(more);
                }
            }
            var links = el('div', 'har-links');
            if (p.jellyfinId) links.appendChild(actionButton('Open in Jellyfin', '', function () { openInJellyfin(p.jellyfinId); }));
            if (!isTv()) {
                if (p.imdbId) links.appendChild(linkButton('IMDb ↗', 'https://www.imdb.com/name/' + encodeURIComponent(p.imdbId) + '/'));
                links.appendChild(linkButton('TMDB ↗', 'https://www.themoviedb.org/person/' + encodeURIComponent(p.id)));
            }
            if (links.children.length) hb.appendChild(links);

            // Everything they're in, filtered by kind; "not in my library" hides what's already here.
            var all = (p.movies || []).concat(p.shows || []).sort(function (a, b) { return (b.year || 9999) - (a.year || 9999); });
            var sec = pageSection('Movies and shows');
            var bar = el('div', 'har-chips har-filters');
            sec.appendChild(bar);
            var holder = el('div');
            sec.appendChild(holder);
            var st = e.filter || (e.filter = { kind: 'all', missing: false });
            function draw() {
                var list = all.filter(function (x) { return (st.kind === 'all' || x.kind === st.kind) && (!st.missing || x.status !== 'available'); });
                keepFocus(sec, function () {
                    bar.innerHTML = '';
                    [['all', 'All', all.length], ['movie', 'Movies', (p.movies || []).length], ['show', 'Shows', (p.shows || []).length]].forEach(function (k) {
                        bar.appendChild(chipButton(k[1] + ' (' + k[2] + ')', st.kind === k[0], function () { st.kind = k[0]; draw(); }));
                    });
                    var have = all.filter(function (x) { return x.status === 'available'; }).length;
                    bar.appendChild(chipButton('Not in my library', st.missing, function () { st.missing = !st.missing; draw(); }));
                    if (have) bar.appendChild(el('span', 'har-note har-have-count', have + ' in your library'));
                    holder.innerHTML = '';
                    if (!list.length) holder.appendChild(el('div', 'har-msg', 'Nothing here.'));
                    else holder.appendChild(grid(list));
                    if (p.showsNote && st.kind !== 'movie') holder.appendChild(el('div', 'har-note', p.showsNote));
                });
            }
            draw();
            done(bar.querySelector('.har-chip'));
        }).catch(function (err) {
            if (stale(my)) return;
            loading.textContent = 'Could not load: ' + err.message;
            done();
        });
    }

    // A movie series ("Dune Collection"): every part, and one button for the ones nobody asked for yet.
    function collectionSection(col) {
        var cs = pageSection(null);
        var head = el('div', 'har-col-head');
        head.appendChild(el('h2', null, col.name || 'Collection'));
        cs.appendChild(head);
        var have = col.parts.filter(function (p) { return p.status === 'available'; }).length;
        var sub = el('p', 'har-sub', have ? 'You have ' + have + ' of ' + col.parts.length + '.' : col.parts.length + ' movies.');
        cs.appendChild(sub);
        function draw() {
            var missing = col.parts.filter(function (p) { return p.status === 'none'; });
            var old = head.querySelector('.har-btn');
            if (old) old.remove();
            if (missing.length && !(info && info.canRequest === false)) {
                head.appendChild(actionButton('Request all missing (' + missing.length + ')', 'har-go', function (bt) { requestAll(missing, bt, function () { draw(); }); }));
            }
            fillRow(cs, col.parts, null);
        }
        draw();
    }

    function requestAll(items, btn, done) {
        if (!askYesNo('Request ' + items.length + (items.length === 1 ? ' movie' : ' movies') + '?\n\n' + items.map(function (i) { return nameYear(i.name, i.year); }).join('\n'))) return;
        btn.disabled = true;
        var sent = 0, held = 0, failed = null;
        var chain = Promise.resolve();
        items.forEach(function (it, i) {
            chain = chain.then(function () {
                if (failed) return null;
                btn.textContent = 'Requesting ' + (i + 1) + ' of ' + items.length + '…';
                return request('POST', 'HolyArrsRequests/Ask', { kind: 'movie', tmdbId: it.tmdbId, name: it.name, poster: it.poster })
                    .then(function (res) { it.status = 'requested'; if (res && res.held) held++; else sent++; }, function (e) { failed = e.message; });
            });
        });
        chain.then(function () {
            forgetCaches();
            var parts = [];
            if (sent) parts.push('Requested ' + sent + (sent === 1 ? ' movie' : ' movies'));
            if (held) parts.push((sent ? 'sent ' : 'Sent ') + held + ' to an admin for approval');
            var msg = parts.join(', ');
            toast(failed ? (msg ? msg + '. Then stopped: ' : 'Could not request: ') + failed : msg + '.');
            btn.disabled = false;
            if (done) done();
        });
    }

    var LANGS = [['', 'Any language'], ['en', 'English'], ['fr', 'French'], ['nl', 'Dutch'], ['de', 'German'], ['es', 'Spanish'], ['it', 'Italian'], ['pt', 'Portuguese'],
        ['ja', 'Japanese'], ['ko', 'Korean'], ['zh', 'Chinese'], ['hi', 'Hindi'], ['da', 'Danish'], ['sv', 'Swedish'], ['no', 'Norwegian'], ['fi', 'Finnish'], ['pl', 'Polish'], ['tr', 'Turkish']];
    var DECADES = [['', 'Any year'], ['2020', '2020s'], ['2010', '2010s'], ['2000', '2000s'], ['1990', '1990s'], ['1980', '1980s'], ['1970', '1970s'], ['old', 'Before 1970']];
    var SORTS = [['popular', 'Popular'], ['rating', 'Top rated'], ['newest', 'Newest']];
    var SCORES = [['', 'Any score'], ['6', '★ 6+'], ['7', '★ 7+'], ['8', '★ 8+']];

    function selectBox(label, opts, value, fn) {
        var sel = el('select', 'har-sel');
        sel.setAttribute('aria-label', label);
        sel.title = label;
        opts.forEach(function (o) {
            var op = el('option', null, o[1]);
            op.value = o[0];
            if (o[0] === value) op.selected = true;
            sel.appendChild(op);
        });
        sel.onchange = function () { fn(sel.value); };
        return sel;
    }

    function browseQuery(e) {
        var q = [];
        if (e.type === 'genre') q.push('genre=' + encodeURIComponent(e.name));
        else if (e.type === 'service') q.push('services=' + encodeURIComponent(e.id));
        else q.push(e.type + '=' + encodeURIComponent(e.id));
        var f = e.f;
        q.push('sort=' + f.sort);
        if (f.lang) q.push('language=' + f.lang);
        if (f.decade === 'old') q.push('yearTo=1969');
        else if (f.decade) q.push('yearFrom=' + f.decade + '&yearTo=' + (+f.decade + 9));
        if (f.score) q.push('minScore=' + f.score);
        return q.join('&');
    }

    function browseSub(e) {
        var n = e.name || '';
        if (e.type === 'genre') return 'Popular ' + n.toLowerCase() + ' titles to request.';
        if (e.type === 'service') return 'Popular on ' + n + ' right now.';
        if (e.type === 'network') return 'Shows from ' + n + '.';
        if (e.type === 'keyword') return 'Movies and shows about \u201c' + n + '\u201d.';
        return 'Movies and shows from ' + n + '.';
    }

    // A genre, streaming service, studio, network or theme: movies and shows in a grid, with filters.
    function renderBrowseList(e, my, done) {
        var head = el('div', 'har-blist-head');
        var lg = el('img', 'har-blist-logo');
        lg.alt = '';
        if (e.logo) lg.src = e.logo; else lg.style.display = 'none';
        head.appendChild(lg);
        var h1 = el('h1', 'har-h1', e.name || '');
        head.appendChild(h1);
        var sub = el('p', 'har-sub', browseSub(e));
        head.appendChild(sub);
        br.body.appendChild(head);
        if (e.type === 'company' || e.type === 'network' || e.type === 'keyword') {
            cached('bn:' + e.type + ':' + e.id, 3600000, function () { return request('GET', 'HolyArrsRequests/BrowseName?type=' + e.type + '&id=' + e.id); })
                .then(function (n) {
                    if (stale(my)) return;
                    if (n.name && !e.name) { e.name = n.name; h1.textContent = n.name; br.crumb.textContent = n.name; sub.textContent = browseSub(e); }
                    if (n.logo && !e.logo) { e.logo = n.logo; lg.src = n.logo; lg.style.display = ''; }
                }).catch(function () { /* heading only */ });
        }
        var sec = pageSection(null);
        var bar = el('div', 'har-chips har-filters');
        sec.appendChild(bar);
        var holder = el('div');
        sec.appendChild(holder);
        var kinds = e.type === 'network' ? ['show'] : ['movie', 'show'];
        var f = e.f || (e.f = { kind: e.type === 'network' ? 'show' : null, sort: 'popular', lang: '', decade: '', score: '' });
        var lists = e.lists || (e.lists = {});
        var first = true;
        function key(kind) { return kind + '|' + browseQuery(e); }
        function fetchPage(kind, page) {
            return cached('b:' + key(kind) + '&p=' + page, 600000, function () {
                return request('GET', 'HolyArrsRequests/Browse?kind=' + kind + '&' + browseQuery(e) + '&page=' + page);
            });
        }
        function ensure(kind) {
            var k = key(kind);
            if (lists[k]) return Promise.resolve(lists[k]);
            return fetchPage(kind, 1).then(function (d) {
                return (lists[k] = { items: d.results || [], page: 1, total: d.totalPages || 1, limited: !!d.limited });
            }, function () { return (lists[k] = { items: [], page: 1, total: 1, error: true }); });
        }
        function draw() {
            var sel = document.activeElement && document.activeElement.tagName === 'SELECT' && sec.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
            holder.innerHTML = '';
            holder.appendChild(el('div', 'har-msg', 'Loading…'));
            Promise.all(kinds.map(ensure)).then(function (r) {
                if (stale(my)) return;
                var got = {};
                kinds.forEach(function (k, i) { got[k] = r[i]; });
                if (!f.kind) f.kind = got.movie.items.length || !got.show.items.length ? 'movie' : 'show';
                var L = got[f.kind];
                keepFocus(sec, function () {
                    bar.innerHTML = '';
                    if (kinds.length > 1) {
                        [['movie', 'Movies'], ['show', 'Shows']].forEach(function (k) {
                            bar.appendChild(chipButton(k[1], f.kind === k[0], function () { f.kind = k[0]; draw(); }));
                        });
                        bar.lastChild.classList.add('har-chip-gap');
                    }
                    if (!L.limited) {
                        SORTS.forEach(function (o) { bar.appendChild(chipButton(o[1], f.sort === o[0], function () { f.sort = o[0]; draw(); })); });
                        bar.appendChild(selectBox('Original language', LANGS, f.lang, function (v) { f.lang = v; draw(); }));
                        bar.appendChild(selectBox('Years', DECADES, f.decade, function (v) { f.decade = v; draw(); }));
                        bar.appendChild(selectBox('Score', SCORES, f.score, function (v) { f.score = v; draw(); }));
                    }
                    holder.innerHTML = '';
                    if (!L.items.length) {
                        holder.appendChild(el('div', 'har-msg', L.error ? 'Could not load this list.' : 'Nothing found. Try other filters.'));
                        return;
                    }
                    var g = grid(L.items);
                    holder.appendChild(g);
                    if (L.page < L.total) {
                        var more = actionButton('Show more', 'har-more', function () {
                            more.disabled = true;
                            more.textContent = 'Loading…';
                            fetchPage(f.kind, L.page + 1).then(function (d) {
                                if (stale(my)) return;
                                L.page++;
                                var seen = {};
                                L.items.forEach(function (x) { seen[x.kind + x.tmdbId] = 1; });
                                var add = (d.results || []).filter(function (x) { return !seen[x.kind + x.tmdbId]; });
                                L.items = L.items.concat(add);
                                add.forEach(function (x) { g.appendChild(card(x)); });
                                if (L.page >= L.total || !add.length) more.remove();
                                else { more.disabled = false; more.textContent = 'Show more'; }
                            }).catch(function (err) { more.disabled = false; more.textContent = 'Show more'; toast(err.message); });
                        });
                        holder.appendChild(more);
                    }
                    if (L.limited) holder.appendChild(el('div', 'har-note', 'Filters need Jellyfin\'s TMDB connection, which didn\'t answer.'));
                });
                if (sel) {
                    var again = [].filter.call(bar.querySelectorAll('select'), function (x) { return x.getAttribute('aria-label') === sel; })[0];
                    if (again) focusEl(again);
                }
                if (first) { first = false; done(bar.querySelector('.har-chip')); }
            });
        }
        draw();
    }
