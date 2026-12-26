    /* ---------- Download season: save a season's episodes to this device ----------
       Uses Jellyfin's own download address for each episode, so Jellyfin decides who may download what. */

    function sizeText(b) {
        if (!b) return '';
        return b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
    }

    function episodeFile(e) {
        return {
            url: api().getItemDownloadUrl(e.Id), item: e, itemId: e.Id, serverId: api().serverId(),
            title: e.Name, filename: (e.Path || '').replace(/^.*[\\/]/, '')
        };
    }

    // Jellyfin's phone apps have their own downloader; browsers get one ordinary download per episode.
    function saveEpisodes(list) {
        var files = list.map(episodeFile);
        var shell = window.NativeShell;
        if (shell && shell.downloadFiles) { shell.downloadFiles(files); return; }
        if (shell && shell.downloadFile) { files.forEach(function (f) { shell.downloadFile(f); }); return; }
        files.forEach(function (f, i) {
            setTimeout(function () {
                var a = document.createElement('a');
                a.href = f.url;
                a.download = '';
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                a.remove();
            }, i * 1000);
        });
    }

    function openSeasonDownload(target, opener) {
        closeModal(true);
        addStyle();
        modalOpener = opener || document.activeElement;
        var ov = el('div', 'har-overlay');
        var m = el('div', 'har-modal har-report har-sd focuscontainer');
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.setAttribute('aria-label', 'Download season');
        ov.appendChild(m);
        ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
        var x = closeButton();
        x.addEventListener('click', function () { closeModal(); });
        m.appendChild(x);
        m.appendChild(el('h3', null, 'Download season'));
        m.appendChild(el('div', 'har-mmeta', target.name));
        var pick = el('div', 'har-chips');
        m.appendChild(pick);
        var body = el('div', 'har-sd-list');
        m.appendChild(body);
        var note = el('div', 'har-sub', 'Each episode is saved as its own file. If your browser asks to download several files, choose Allow.');
        m.appendChild(note);
        var actions = el('div', 'har-actions');
        var go = el('button', 'har-btn har-go', 'Loading…');
        go.type = 'button';
        go.disabled = true;
        actions.appendChild(go);
        var cancel = el('button', 'har-btn', 'Close');
        cancel.type = 'button';
        cancel.onclick = function () { closeModal(); };
        actions.appendChild(cancel);
        m.appendChild(actions);

        document.body.appendChild(ov);
        modalEl = ov;
        savedOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey, true);
        focusEl(x);

        var c = api(), uid = c.getCurrentUserId(), shown = null;

        function fail(e) {
            body.innerHTML = '';
            body.appendChild(el('div', 'har-sub', 'Could not load: ' + ((e && e.message) || 'Error')));
            go.textContent = 'Download';
        }

        function showSeason(seasonId) {
            shown = seasonId;
            body.innerHTML = '';
            body.appendChild(el('div', 'har-sub', 'Loading…'));
            go.disabled = true;
            go.textContent = 'Loading…';
            c.getEpisodes(target.seriesId, { seasonId: seasonId, userId: uid, Fields: 'CanDownload,Path,MediaSources' }).then(function (r) {
                if (modalEl !== ov || shown !== seasonId) return;
                var eps = (r.Items || []).filter(function (e) { return e.CanDownload && e.LocationType !== 'Virtual'; });
                body.innerHTML = '';
                if (!eps.length) {
                    body.appendChild(el('div', 'har-sub', 'No episodes to download in this season.'));
                    go.textContent = 'Download';
                    return;
                }
                var rows = eps.map(function (e) {
                    var lab = el('label', 'har-sd-ep');
                    var cb = el('input');
                    cb.type = 'checkbox';
                    cb.checked = true;
                    lab.appendChild(cb);
                    lab.appendChild(el('span', 'har-sd-name', (e.IndexNumber == null ? '' : e.IndexNumber + '. ') + (e.Name || '')));
                    var src = (e.MediaSources || []).filter(function (s) { return s.Id === e.Id; })[0] || (e.MediaSources || [])[0] || {};
                    lab.appendChild(el('span', 'har-sd-size', sizeText(src.Size)));
                    body.appendChild(lab);
                    cb.onchange = update;
                    return { e: e, cb: cb, size: src.Size || 0 };
                });
                function chosen() { return rows.filter(function (w) { return w.cb.checked; }); }
                function update() {
                    var on = chosen(), total = on.reduce(function (n, w) { return n + w.size; }, 0);
                    go.disabled = !on.length;
                    go.textContent = on.length ? 'Download ' + on.length + (on.length === 1 ? ' episode' : ' episodes') + (total ? ' (' + sizeText(total) + ')' : '') : 'Download';
                }
                go.onclick = function () {
                    var on = chosen();
                    if (!on.length) return;
                    saveEpisodes(on.map(function (w) { return w.e; }));
                    closeModal();
                    toast('Starting ' + on.length + (on.length === 1 ? ' download' : ' downloads') + '. Keep this page open until they appear in your browser.', null, 6000);
                };
                update();
                focusEl(go);
            }).catch(function (e) { if (modalEl === ov && shown === seasonId) fail(e); });
        }

        if (target.seasonId) { showSeason(target.seasonId); return; }
        c.getSeasons(target.seriesId, { userId: uid }).then(function (r) {
            if (modalEl !== ov) return;
            var seasons = (r.Items || []).filter(function (s) { return s.LocationType !== 'Virtual'; });
            if (!seasons.length) { fail(new Error('No seasons')); return; }
            seasons.forEach(function (s) {
                var b = el('button', 'har-chip', s.Name);
                b.type = 'button';
                b.setAttribute('aria-pressed', 'false');
                b.onclick = function () {
                    [].forEach.call(pick.children, function (o) { o.classList.remove('har-on'); o.setAttribute('aria-pressed', 'false'); });
                    b.classList.add('har-on');
                    b.setAttribute('aria-pressed', 'true');
                    showSeason(s.Id);
                };
                pick.appendChild(b);
            });
            // Start on the first real season rather than the specials.
            var first = 0;
            for (var i = 0; i < seasons.length; i++) if (seasons[i].IndexNumber > 0) { first = i; break; }
            pick.children[first].click();
        }).catch(function (e) { if (modalEl === ov) fail(e); });
    }
