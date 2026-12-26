    /* ---------- Problems in the Requests tab ---------- */

    function problemCard(r, view) {
        var c = el('div', 'har-rq');
        var main = el('button', 'har-rq-main');
        main.type = 'button';
        main.appendChild(thumb(r.jellyfinId ? jellyfinPoster(r.jellyfinId) : null, r.name));
        var b = el('div', 'har-rq-body');
        b.appendChild(el('div', 'har-rq-title', nameYear(r.name, r.year)));
        b.appendChild(el('div', 'har-rq-meta', [r.what, r.kindLabel].filter(Boolean).join(' · ')));
        b.appendChild(el('span', 'har-pill ' + (r.state === 'fixed' ? 'har-st-ok' : 'har-st-wait'), r.state === 'fixed' ? 'Fixed' : 'Open'));
        if (r.note) b.appendChild(el('div', 'har-pb-note', r.note));
        if (r.reply) b.appendChild(el('div', 'har-pb-reply', 'Reply: ' + r.reply));
        var who = [];
        if (r.at) who.push('Reported ' + ago(r.at));
        if (r.canFix && r.reportedBy) who.push('by ' + r.reportedBy);
        b.appendChild(el('div', 'har-rq-who', who.join(' ')));
        main.appendChild(b);
        main.setAttribute('aria-label', (r.name || '') + ', ' + (r.kindLabel || '') + ', ' + (r.state === 'fixed' ? 'fixed' : 'open'));
        main.onclick = function () { if (r.jellyfinId) openInJellyfin(r.jellyfinId); };
        c.appendChild(main);
        if (r.canFix) {
            var acts = el('div', 'har-rq-acts');
            var a = el('button', 'har-btn ' + (r.state === 'fixed' ? '' : 'har-go'), r.state === 'fixed' ? 'Reopen' : 'Mark fixed');
            a.type = 'button';
            a.onclick = function () {
                var path;
                if (r.state === 'fixed') path = 'HolyArrsRequests/Problems/' + r.id + '/Reopen';
                else {
                    // TVs have no comfortable keyboard: skip the reply there.
                    var reply = isTv() ? '' : askText('Mark fixed. Optional reply to ' + (r.reportedBy || 'the person who reported it') + ':', '');
                    if (reply === null) return;
                    path = 'HolyArrsRequests/Problems/' + r.id + '/Fix' + (reply ? '?reply=' + encodeURIComponent(reply) : '');
                }
                a.disabled = true;
                request('POST', path).then(function () { toast(r.state === 'fixed' ? 'Reopened.' : 'Marked fixed.'); loadView(view, true); })
                    .catch(function (e) { a.disabled = false; toast(e.message); });
            };
            acts.appendChild(a);
            c.appendChild(acts);
        }
        return c;
    }

    function problemsSection(view) {
        var p = view.problems;
        if (!p || !p.reports || !p.reports.length) return null;
        var sec = el('section', 'har-act-sec');
        var open = p.reports.filter(function (r) { return r.state !== 'fixed'; });
        var fixed = p.reports.filter(function (r) { return r.state === 'fixed'; });
        sec.appendChild(el('h3', null, (p.isAdmin ? 'Problem reports' : 'My problem reports') + (open.length ? ' (' + open.length + ' open)' : '')));
        if (open.length) {
            var g = el('div', 'har-rq-grid');
            open.forEach(function (r) { g.appendChild(problemCard(r, view)); });
            sec.appendChild(g);
        }
        if (fixed.length) {
            var det = el('details', 'har-recent');
            if (view.fixedOpen) det.open = true;
            det.addEventListener('toggle', function () { view.fixedOpen = det.open; });
            det.appendChild(el('summary', null, 'Fixed (' + fixed.length + ')'));
            var g2 = el('div', 'har-rq-grid');
            fixed.forEach(function (r) { g2.appendChild(problemCard(r, view)); });
            det.appendChild(g2);
            sec.appendChild(det);
        }
        return sec;
    }
