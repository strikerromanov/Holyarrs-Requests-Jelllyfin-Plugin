    /* ---------- modal with season picker ---------- */

    var modalEl = null;
    var modalOpener = null;
    var savedOverflow = null;

    function closeModal(noRestore) {
        if (!modalEl) return;
        if (noRestore === true) modalOpener = null;
        if (br && modalEl === br.ov) br = null;
        modalEl.remove();
        modalEl = null;
        window.removeEventListener('keydown', onKey, true);
        if (savedOverflow !== null) { document.documentElement.style.overflow = savedOverflow; savedOverflow = null; }
        var back = modalOpener;
        modalOpener = null;
        // Give focus back to the card the window came from, so a remote doesn't lose its place.
        if (back && document.body.contains(back)) focusEl(back);
    }

    function focusables() {
        if (!modalEl) return [];
        var all = modalEl.querySelectorAll('button, select, input, textarea, summary, [tabindex]:not([tabindex="-1"])');
        var out = [];
        for (var i = 0; i < all.length; i++) {
            if (all[i].disabled || all[i].offsetParent === null) continue;
            // Things inside a closed section can't take focus.
            var shut = all[i].closest && all[i].closest('details:not([open])');
            if (shut && !(all[i].tagName === 'SUMMARY' && all[i].parentNode === shut)) continue;
            out.push(all[i]);
        }
        return out;
    }

    // TV remotes: move to the nearest thing in the arrow's direction. Jellyfin's own navigation gets stuck on full-screen pages.
    function moveFocus(dir) {
        var from = document.activeElement;
        var list = focusables();
        if (!from || !modalEl.contains(from)) { focusPrimary(); return; }
        var a = from.getBoundingClientRect(), best = null, bestScore = Infinity;
        var side = dir === 'left' || dir === 'right';
        function bar(e) { return !!(e.closest && e.closest('.har-br-bar')); }
        list.forEach(function (e) {
            if (e === from) return;
            var r = e.getBoundingClientRect(), ahead, across;
            if (side) {
                ahead = dir === 'right' ? r.left - a.right : a.left - r.right;
                across = Math.max(0, r.top - a.bottom, a.top - r.bottom);
                if (across > 0) return; // left and right stay on the same line
            } else {
                ahead = dir === 'down' ? r.top - a.bottom : a.top - r.bottom;
                across = Math.max(0, r.left - a.right, a.left - r.right);
            }
            if (ahead < -6) return;
            var score = Math.max(0, ahead) + across * 0.3 + (side ? 0 : Math.abs(r.left - a.left) * 0.05);
            // The top bar floats over the page: go there only when nothing else is left above.
            if (dir === 'up' && bar(e) && !bar(from)) score += 100000;
            if (score < bestScore) { bestScore = score; best = e; }
        });
        if (!best) return;
        try { best.focus({ preventScroll: true }); } catch (x) { best.focus(); }
        if (!bar(best)) {
            try { best.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (x) { best.scrollIntoView(false); }
        }
    }

    // Runs before Jellyfin's own key handling (window, capture phase).
    function onKey(e) {
        if (!modalEl) return;
        if (isBackKey(e)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (inBrowse()) browseBack(); else closeModal();
            return;
        }
        var t = e.target;
        // TV remotes send Enter for OK; checkboxes only toggle on Space by default.
        if ((e.key === 'Enter' || e.keyCode === 13) && t && t.tagName === 'INPUT' && t.type === 'checkbox' && modalEl.contains(t)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (!t.disabled) t.click();
            return;
        }
        var dir = isTv() ? { 37: 'left', 38: 'up', 39: 'right', 40: 'down' }[e.keyCode] : null;
        // In a text box, left and right move the cursor.
        var typing = t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'checkbox'));
        if (dir && !(typing && (dir === 'left' || dir === 'right'))) {
            e.preventDefault();
            e.stopImmediatePropagation();
            moveFocus(dir);
            return;
        }
        // Keep Tab inside the window.
        if (e.key === 'Tab') {
            var f = focusables();
            if (!f.length) return;
            var i = f.indexOf(document.activeElement);
            if (e.shiftKey && (i <= 0)) { e.preventDefault(); focusEl(f[f.length - 1]); }
            else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); focusEl(f[0]); }
        }
    }

    // Put focus on the main action once the window has content (remote and keyboard users start there).
    function focusPrimary(preferred) {
        if (!modalEl) return;
        if (preferred && !preferred.disabled && preferred.offsetParent !== null) { focusEl(preferred); return; }
        var f = focusables().filter(function (x) { return !x.classList.contains('har-close'); });
        focusEl(f[0] || modalEl.querySelector('.har-close'));
    }

    function openModal(item, onChange, opener) {
        closeModal();
        addStyle();
        modalOpener = opener || document.activeElement;
        var ov = el('div', 'har-overlay');
        // focuscontainer keeps Jellyfin's remote navigation inside the window.
        var m = el('div', 'har-modal focuscontainer');
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.setAttribute('aria-labelledby', 'har-mtitle');
        ov.appendChild(m);
        ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
        var x = closeButton();
        x.addEventListener('click', function () { closeModal(); });
        m.appendChild(x);

        var mp = el('div', 'har-mposter');
        if (item.poster) { var img = el('img'); img.src = item.poster; img.alt = ''; mp.appendChild(img); }
        m.appendChild(mp);
        var body = el('div', 'har-mbody');
        m.appendChild(body);
        var h = el('h3', null, item.name || 'Unknown');
        h.id = 'har-mtitle';
        body.appendChild(h);
        var meta = el('div', 'har-mmeta', (item.kind === 'show' ? 'Show' : 'Movie') + (item.year ? ' · ' + item.year : ''));
        body.appendChild(meta);
        if (item.overview) body.appendChild(el('p', 'har-over', item.overview));
        var area = el('div');
        body.appendChild(area);

        document.body.appendChild(ov);
        modalEl = ov;
        // Stop the page behind from scrolling (phones especially).
        savedOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey, true);
        focusEl(x); // something inside the window has focus right away; the main action takes it once loaded

        if (item.kind === 'show') showSeasons(item, area, meta, onChange);
        else movieActions(item, area, onChange);
    }

    function movieActions(item, area, onChange) {
        area.innerHTML = '';
        var actions = el('div', 'har-actions');
        area.appendChild(actions);
        if (item.jellyfinId) {
            var open = el('button', 'har-btn har-go', 'Play in Jellyfin');
            open.type = 'button';
            open.onclick = function () { openInJellyfin(item.jellyfinId); };
            actions.appendChild(open);
            focusPrimary(open);
            return;
        }
        var b = el('button', 'har-btn');
        b.type = 'button';
        actions.appendChild(b);
        if (item.status === 'blocked') { b.textContent = 'Not allowed'; b.disabled = true; focusPrimary(); return; }
        if (item.status === 'requested') { b.textContent = 'Already requested'; b.disabled = true; focusPrimary(); return; }
        b.textContent = 'Request movie';
        var opts = optionsBlock('movie', false);
        area.insertBefore(opts.node, actions);
        b.classList.add('har-go');
        focusPrimary(b);
        b.onclick = function () {
            requestMovie(item, b, function () {
                b.textContent = 'Requested ✓';
                if (opts.node.parentNode) opts.node.remove();
                if (onChange) onChange();
            }, opts.get());
        };
    }

    /* Quality chips for everyone; folder and quality profile for admins, like Seerr's advanced options. */
    function optionsBlock(kind, inHolyArrs) {
        var wrap = el('div', 'har-opts');
        var choice = { quality: null, libraryFolderId: 0, pickRulesId: 0 };
        var api_ = {
            node: wrap,
            get: function () {
                var o = {};
                if (choice.libraryFolderId || choice.pickRulesId) {
                    o.libraryFolderId = choice.libraryFolderId;
                    o.pickRulesId = choice.pickRulesId;
                } else if (choice.quality) {
                    o.quality = choice.quality;
                }
                return o;
            }
        };
        cached('opt:' + kind, 300000, function () {
            return request('GET', 'HolyArrsRequests/Options?kind=' + kind);
        }).then(function (o) {
            var chips = [];
            if (o.note) wrap.appendChild(el('p', 'har-rules', o.note));
            if (o.qualities && o.qualities.length > 1) {
                var qf = el('div');
                qf.appendChild(el('div', 'har-flabel', 'Quality'));
                var row = el('div', 'har-chips');
                o.qualities.forEach(function (q, i) {
                    var c = el('button', 'har-chip' + (i === 0 ? ' har-on' : ''), q.label);
                    c.type = 'button';
                    c.onclick = function () {
                        chips.forEach(function (x) { x.classList.remove('har-on'); });
                        c.classList.add('har-on');
                        choice.quality = q.id;
                    };
                    chips.push(c);
                    row.appendChild(c);
                });
                choice.quality = o.qualities[0].id;
                qf.appendChild(row);
                wrap.appendChild(qf);
            }
            if (!o.isAdmin || inHolyArrs || !o.folders || !o.folders.length) return;

            var adv = el('details', 'har-adv');
            adv.appendChild(el('summary', null, 'Advanced: folder and quality profile'));
            var grid = el('div', 'har-adv-body');
            adv.appendChild(grid);

            function select(label, options) {
                var f = el('div');
                f.appendChild(el('div', 'har-flabel', label));
                var s = el('select');
                options.forEach(function (op) {
                    var e = el('option', null, op[1]);
                    e.value = String(op[0]);
                    s.appendChild(e);
                });
                f.appendChild(s);
                grid.appendChild(f);
                return s;
            }
            var fs = select('Folder', [[0, 'Automatic']].concat(o.folders.map(function (f) { return [f.id, f.label + ' (' + f.path + ')']; })));
            var rs = select('Quality profile', [[0, 'Automatic']].concat(o.rules.map(function (r) { return [r.id, r.name]; })));
            var note = el('div', 'har-note', 'Automatic lets HolyArrs choose, as for any request. Picking a folder or profile adds the title straight to HolyArrs with your choice.');
            grid.appendChild(note);

            function sync() {
                choice.libraryFolderId = parseInt(fs.value, 10) || 0;
                choice.pickRulesId = parseInt(rs.value, 10) || 0;
                var custom = choice.libraryFolderId || choice.pickRulesId;
                chips.forEach(function (c) { c.disabled = !!custom; });
            }
            fs.onchange = function () {
                var f = o.folders.filter(function (x) { return String(x.id) === fs.value; })[0];
                if (f && f.defaultRulesId) rs.value = String(f.defaultRulesId);
                if (!f) rs.value = '0';
                sync();
            };
            rs.onchange = sync;
            wrap.appendChild(adv);
        }).catch(function () { /* options are optional; plain requests still work */ });
        return api_;
    }

    function merge(a, b) { for (var k in b) a[k] = b[k]; return a; }
