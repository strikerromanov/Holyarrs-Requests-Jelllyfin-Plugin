    function seasonName(n) { return n === 0 ? 'Specials' : 'Season ' + n; }

    function showSeasons(item, area, meta, onChange) {
        area.innerHTML = '';
        area.appendChild(el('div', 'har-msg', 'Loading seasons…'));
        request('GET', 'HolyArrsRequests/Show?tmdbId=' + encodeURIComponent(item.tmdbId)).then(function (d) {
            if (!modalEl || !modalEl.contains(area)) return;
            area.innerHTML = '';
            if (d.status) meta.textContent += ' · ' + d.status.charAt(0).toUpperCase() + d.status.slice(1);
            if (d.jellyfinId) item.jellyfinId = d.jellyfinId;

            var seasons = d.seasons || [];
            if (d.neverAdd) {
                area.appendChild(el('div', 'har-msg', 'HolyArrs is set to never add this show.'));
                focusPrimary();
                return;
            }

            var picked = {};
            var boxes = [];
            var tools = el('div', 'har-tools');
            var selectAll = el('button', 'har-link', 'Select all missing');
            selectAll.type = 'button';
            var futureLbl = el('label');
            var future = el('input');
            future.type = 'checkbox';
            futureLbl.appendChild(future);
            futureLbl.appendChild(document.createTextNode('Only new episodes from now on'));
            tools.appendChild(selectAll);
            tools.appendChild(futureLbl);

            var list = el('div', 'har-seasons');
            var covered = el('details', 'har-adv');
            var counts = { have: 0, requested: 0 };
            var openable = 0;
            var sending = false;
            seasons.forEach(function (s) {
                var locked = s.state === 'have' || s.state === 'requested';
                var row = el('label', 'har-season' + (locked ? ' har-locked' : ''));
                var cb = el('input');
                cb.type = 'checkbox';
                cb.disabled = locked;
                cb.checked = locked;
                row.appendChild(cb);
                cb.addEventListener('focus', function () {
                    // Ring only for remotes and keyboards, not after a tap or click.
                    var ring = isTv();
                    if (!ring) { try { ring = cb.matches(':focus-visible'); } catch (x) { ring = !isTouch(); } }
                    if (ring) row.classList.add('har-focus');
                });
                cb.addEventListener('blur', function () { row.classList.remove('har-focus'); });
                row.appendChild(el('span', 'har-sname', seasonName(s.number)));
                if (s.episodes) row.appendChild(el('span', 'har-scount', s.episodes + ' ep'));
                var tag = { have: ['In library', 'har-have'], partial: ['Partly here', 'har-partial'], requested: ['Requested', 'har-req'] }[s.state];
                if (tag) row.appendChild(el('span', 'har-tag ' + tag[1], tag[0]));
                if (!locked) {
                    openable++;
                    boxes.push({ n: s.number, cb: cb });
                    cb.addEventListener('change', function () {
                        if (cb.checked) picked[s.number] = true; else delete picked[s.number];
                        update();
                    });
                }
                if (locked) counts[s.state]++;
                (locked ? covered : list).appendChild(row);
            });

            var actions = el('div', 'har-actions');
            var go = el('button', 'har-btn har-go');
            go.type = 'button';
            actions.appendChild(go);
            if (d.jellyfinId) {
                var open = el('button', 'har-btn', 'Open in Jellyfin');
                open.type = 'button';
                open.onclick = function () { openInJellyfin(d.jellyfinId); };
                actions.appendChild(open);
            }

            if (!seasons.length) {
                area.appendChild(el('div', 'har-msg', 'No season list yet. You can still request the whole show.'));
            } else if (!openable) {
                area.appendChild(el('div', 'har-msg', 'Every season is already here or requested.'));
            } else {
                area.appendChild(tools);
            }
            selectAll.hidden = !boxes.some(function (b) { return b.n !== 0; });
            if (openable) area.appendChild(list);
            if (covered.childElementCount) {
                var totals = [];
                if (counts.have) totals.push(T('In library') + ' (' + counts.have + ')');
                if (counts.requested) totals.push(T('Requested') + ' (' + counts.requested + ')');
                covered.insertBefore(el('summary', null, totals.join(' · ')), covered.firstChild);
                covered.open = !openable;
                area.appendChild(covered);
            }
            var opts = (openable || !seasons.length) ? optionsBlock('show', !!d.inHolyArrs) : null;
            if (opts) area.appendChild(opts.node);
            area.appendChild(actions);

            selectAll.onclick = function () {
                var all = boxes.every(function (b) { return b.n === 0 || b.cb.checked; });
                boxes.forEach(function (b) {
                    if (b.n === 0) return; // specials stay opt-in
                    b.cb.checked = !all;
                    if (b.cb.checked) picked[b.n] = true; else delete picked[b.n];
                });
                update();
            };
            future.addEventListener('change', update);

            function chosen() { return Object.keys(picked).map(Number).sort(function (a, b) { return a - b; }); }
            function update() {
                future.disabled = sending;
                selectAll.disabled = future.checked || sending;
                if (opts) opts.node.inert = sending;
                var n = chosen().length;
                boxes.forEach(function (b) { b.cb.disabled = sending || future.checked; });
                list.style.opacity = future.checked ? '.45' : '';
                selectAll.textContent = boxes.length && boxes.every(function (b) { return b.n === 0 || b.cb.checked; }) ? 'Clear' : 'Select all missing';
                if (sending) {
                    go.textContent = 'Sending…';
                    go.disabled = true;
                } else if (future.checked) {
                    go.textContent = 'Request new episodes';
                    go.disabled = false;
                } else if (!seasons.length) {
                    go.textContent = 'Request whole show';
                    go.disabled = false;
                } else {
                    go.textContent = n ? 'Request ' + n + ' season' + (n === 1 ? '' : 's') : 'Pick seasons';
                    go.disabled = !n;
                }
                if (go.disabled) go.classList.remove('har-go'); else go.classList.add('har-go');
                if (!openable && seasons.length) go.style.display = 'none';
            }
            update();
            var firstOpen = boxes.filter(function (b) { return b.n !== 0; })[0] || boxes[0];
            focusPrimary(firstOpen ? firstOpen.cb : (go.style.display === 'none' ? (open || null) : go));

            go.onclick = function () {
                if (sending || go.disabled) return;
                var body = { kind: 'show', tmdbId: item.tmdbId, name: item.name, poster: item.poster };
                if (future.checked) body.futureOnly = true;
                else if (seasons.length) body.seasons = chosen();
                var extra = opts ? opts.get() : {};
                merge(body, extra);
                sending = true;
                update();
                request('POST', 'HolyArrsRequests/Ask', body).then(function (res) {
                    forgetCaches();
                    if (res && res.state === 'Partial') {
                        if (onChange) onChange();
                        showPartial(area, res, function () {
                            forgetCaches();
                            if (onChange) onChange();
                            showSeasons(item, area, meta, onChange);
                        });
                        return;
                    }
                    var what = future.checked ? 'new episodes of ' + item.name
                        : body.seasons ? item.name + ' (' + body.seasons.map(seasonName).join(', ') + ')' : item.name;
                    toast(res && res.held ? 'Sent ' + what + ' to an admin for approval.'
                        : (extra.libraryFolderId !== undefined ? 'Added ' : 'Requested ') + what + '. HolyArrs is on it.');
                    if (item.status === 'none') item.status = 'requested';
                    if (onChange) onChange();
                    showSeasons(item, area, meta, onChange);
                    meta.textContent = (item.kind === 'show' ? 'Show' : 'Movie') + (item.year ? ' · ' + item.year : '');
                }, function (e) {
                    sending = false;
                    toast('Could not request: ' + e.message);
                    update();
                });
            };
        }).catch(function (e) {
            area.innerHTML = '';
            area.appendChild(el('div', 'har-msg', 'Could not load seasons: ' + e.message));
            focusPrimary();
        });
    }


    // The title exists. Retry only unconfirmed operations, never the original add.
    function showPartial(area, result, done) {
        var failed = result.failedSeasons.slice();
        var fr = lang() === 'fr';
        var title = 'HolyArrsRequests/Admin/Title/' + result.titleId;
        area.innerHTML = '';
        var notice = el('div', 'har-msg');
        notice.setAttribute('role', 'alert');
        area.appendChild(notice);
        var retry = el('button', 'har-btn har-go');
        retry.type = 'button';
        area.appendChild(retry);

        function render() {
            notice.textContent = fr ? 'Série ajoutée. ' : 'Show added. ';
            if (failed.length) {
                notice.textContent += (fr ? 'Saisons non confirmées : ' : 'Seasons not confirmed – ') + failed.join(', ') + '. ';
            }
            if (!result.searchStarted) notice.textContent += fr ? 'Recherche non confirmée.' : 'Search unconfirmed.';
            if (!(result.titleId > 0)) {
                notice.textContent += fr ? ' Vérifiez la série dans HolyArrs.' : ' Check the show in HolyArrs.';
                retry.remove();
                return;
            }
            retry.disabled = false;
            retry.textContent = failed.length ? (fr ? 'Réessayer les saisons' : 'Retry failed seasons')
                : (fr ? 'Relancer la recherche' : 'Retry search');
            if (modalEl && modalEl.contains(area)) focusPrimary(retry);
        }

        retry.onclick = function () {
            if (retry.disabled) return;
            retry.disabled = true;
            retry.textContent = T('Sending…');
            var remaining = [];
            failed.reduce(function (chain, n) {
                return chain.then(function () {
                    return request('POST', title + '/Season/' + n + '?keep=true').catch(function () { remaining.push(n); });
                });
            }, Promise.resolve()).then(function () {
                var changed = remaining.length < failed.length;
                failed = remaining;
                if (!changed && failed.length) { render(); return; }
                return request('POST', title + '/Search').then(function () {
                    result.searchStarted = true;
                    if (failed.length) render();
                    else { toast(fr ? 'Recherche lancée.' : 'Search started.'); done(); }
                }, function () { result.searchStarted = false; render(); });
            });
        };
        render();
        if (!modalEl || !modalEl.contains(area)) toast(notice.textContent);
    }
