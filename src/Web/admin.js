    /* ---------- admin tools: search now, releases, seasons ---------- */

    function adminPanel(sec, d, startOpen) {
        var box = el('details', 'har-adv har-admin');
        box.appendChild(el('summary', null, 'HolyArrs tools (admins)'));
        var body = el('div', 'har-admin-body');
        box.appendChild(body);
        sec.appendChild(box);
        var loaded = false;
        function load() {
            loaded = true;
            body.innerHTML = '';
            body.appendChild(el('div', 'har-msg', 'Loading…'));
            request('GET', 'HolyArrsRequests/Admin/Title?kind=' + d.kind + '&tmdbId=' + encodeURIComponent(d.tmdbId)).then(function (a) {
                body.innerHTML = '';
                if (!a.titleId) { body.appendChild(el('div', 'har-msg', 'HolyArrs doesn\'t keep this title yet.')); return; }
                (a.slots || []).forEach(function (s) {
                    body.appendChild(el('div', 'har-aline', (a.slots.length > 1 ? s.version + ': ' : '') + (s.label || s.state) + (s.reason ? ' · ' + s.reason : '')));
                });
                var where = [a.folder, a.rules ? 'Quality profile: ' + a.rules : null].filter(Boolean).join(' · ');
                if (where) body.appendChild(el('div', 'har-note', where));
                if (a.gate) body.appendChild(el('div', 'har-note', a.gate));
                if (a.outcome) body.appendChild(el('div', 'har-aline har-warn', a.outcome));
                var acts = el('div', 'har-links');
                acts.appendChild(actionButton('Search now', 'har-go', function (b) {
                    b.disabled = true;
                    request('POST', 'HolyArrsRequests/Admin/Title/' + a.titleId + '/Search').then(function () {
                        toast('Searching for ' + (a.name || d.name) + '…');
                        setTimeout(function () { if (document.body.contains(body)) load(); }, 9000);
                    }).catch(function (x) { b.disabled = false; toast(x.message); });
                }));
                acts.appendChild(actionButton('Refresh', '', function () { load(); }));
                body.appendChild(acts);

                if (a.seasons && a.seasons.length) {
                    body.appendChild(el('div', 'har-flabel', 'Keep seasons up to date'));
                    var list = el('div', 'har-seasons');
                    a.seasons.forEach(function (s) {
                        var row = el('label', 'har-season');
                        var cb = el('input');
                        cb.type = 'checkbox';
                        cb.checked = !!s.keep;
                        row.appendChild(cb);
                        row.appendChild(el('span', 'har-sname', s.name || seasonName(s.number)));
                        row.appendChild(el('span', 'har-scount', (s.inLibrary || 0) + ' of ' + (s.aired || s.episodes || 0) + ' here' + (s.downloading ? ' · ' + s.downloading + ' downloading' : '')));
                        cb.onchange = function () {
                            cb.disabled = true;
                            request('POST', 'HolyArrsRequests/Admin/Title/' + a.titleId + '/Season/' + s.number + '?keep=' + cb.checked).then(function () {
                                cb.disabled = false;
                                toast((cb.checked ? 'Keeping ' : 'Stopped keeping ') + (s.name || seasonName(s.number)) + ' up to date.');
                            }).catch(function (x) { cb.disabled = false; cb.checked = !cb.checked; toast(x.message); });
                        };
                        list.appendChild(row);
                    });
                    body.appendChild(list);
                }

                body.appendChild(el('div', 'har-flabel', 'Releases found' + (a.releasesTotal ? ' (' + a.releasesTotal + ')' : '')));
                if (!a.releases || !a.releases.length) {
                    body.appendChild(el('div', 'har-msg', 'No releases from the last search.'));
                    return;
                }
                var rl = el('div', 'har-rels');
                var rows = a.releases.map(function (r) {
                    var c = el('div', 'har-rel');
                    var top = el('div', 'har-rel-top');
                    var cls = r.state === 'chosen' ? 'har-st-ok' : r.passed ? 'har-st-busy' : 'har-st-bad';
                    var word = r.state === 'chosen' ? 'Chosen' : r.passed ? (r.rank ? '#' + r.rank : 'Passed') : 'Refused';
                    top.appendChild(el('span', 'har-pill ' + cls, word));
                    top.appendChild(el('span', 'har-rel-name', r.name));
                    c.appendChild(top);
                    var meta = [fmtSize(r.size), r.source, r.protocol, r.step ? r.step.replace(/_/g, ' ') : null, r.points != null ? r.points + ' points' : null, r.publishedAt ? ago(r.publishedAt) : null].filter(Boolean);
                    c.appendChild(el('div', 'har-note', meta.join(' · ')));
                    if (r.reasons && r.reasons.length) c.appendChild(el('div', 'har-rel-why', r.reasons.join(' · ')));
                    if (r.state !== 'chosen') {
                        var pick = actionButton(r.passed && !r.needsForce ? 'Download this' : 'Download anyway', '', function (b) {
                            var force = !r.passed || r.needsForce;
                            if (force && !askYesNo('HolyArrs refused this release' + (r.reasons && r.reasons.length ? ': ' + r.reasons[0] : '') + '. Download it anyway?')) return;
                            b.disabled = true;
                            request('POST', 'HolyArrsRequests/Admin/Release/' + r.id + '/Choose?force=' + force).then(function (res) {
                                toast('Sent to the downloader.' + (res && res.warning ? ' ' + res.warning : ''));
                                load();
                            }).catch(function (x) { b.disabled = false; toast(x.message); });
                        });
                        c.appendChild(pick);
                    }
                    return { node: c, release: r };
                });
                releaseControls(body, rl, rows);
                body.appendChild(rl);
            }).catch(function (x) {
                body.innerHTML = '';
                body.appendChild(el('div', 'har-msg', 'Could not load: ' + x.message));
            });
        }
        box.addEventListener('toggle', function () { if (box.open && !loaded) load(); });
        if (startOpen) {
            box.open = true;
            if (!loaded) load();
            setTimeout(function () { try { box.scrollIntoView({ block: 'start' }); } catch (x) { /* old browsers */ } focusEl(box.querySelector('summary')); }, 50);
        }
    }

    function downloadActions(d, view) {
        var acts = el('div', 'har-rq-acts har-dl-acts');
        function act(label, action, confirmText) {
            var b = el('button', 'har-btn', label);
            b.type = 'button';
            b.onclick = function () {
                if (confirmText && !askYesNo(confirmText)) return;
                b.disabled = true;
                request('POST', 'HolyArrsRequests/Admin/Download/' + d.id + '/' + action).then(function () {
                    toast(label + ': ' + (d.title || 'download') + '.');
                    loadView(view, true);
                }).catch(function (x) { b.disabled = false; toast(x.message); });
            };
            acts.appendChild(b);
        }
        if (d.phase === 'paused') act('Resume', 'resume');
        else act('Pause', 'pause');
        act('Find another', 'replace', 'Remove this download and look for a different release of ' + (d.title || 'this title') + '?');
        act('Remove', 'remove', 'Remove this download and its partial files? HolyArrs won\'t look for another release.');
        return acts;
    }

    // Keep the original buttons and their pending state when reordering releases.
    function releaseControls(body, list, rows) {
        var fr = lang() === 'fr';
        var tools = el('div', 'har-tools');
        function select(label, options) {
            var field = el('label', null, label + ' ');
            var input = el('select');
            options.forEach(function (text, i) { input.add(new Option(T(text), String(i))); });
            field.appendChild(input);
            tools.appendChild(field);
            input.onchange = draw;
            return input;
        }
        var filter = select(fr ? 'État' : 'Status', ['All', 'Passed', 'Refused', 'Chosen']);
        var sort = select(fr ? 'Trier par' : 'Sort by', fr
            ? ['Ordre initial', 'Points décroissants', 'Taille croissante', 'Plus récents']
            : ['Original order', 'Highest points', 'Smallest size', 'Newest']);
        var count = el('span', 'har-note');
        count.setAttribute('role', 'status');
        tools.appendChild(count);
        if (rows.length > 1) body.appendChild(tools);
        function score(r) {
            if (sort.value === '1') return r.points == null ? -Infinity : Number(r.points);
            if (sort.value === '2') return r.size > 0 ? -r.size : -Infinity;
            return Date.parse(r.publishedAt) || -Infinity;
        }
        function draw() {
            var visible = rows.filter(function (row) {
                var r = row.release;
                return filter.value === '0' || filter.value === (r.state === 'chosen' ? '3' : r.passed ? '1' : '2');
            });
            if (sort.value !== '0') visible.sort(function (a, b) { return score(b.release) - score(a.release); });
            list.innerHTML = '';
            visible.forEach(function (row) { list.appendChild(row.node); });
            count.textContent = visible.length + ' / ' + rows.length + (fr ? ' chargés' : ' loaded');
        }
        draw();
    }
