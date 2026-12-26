    /* ---------- notices: requests approved, turned down, ready; reports fixed ---------- */

    var notices = { at: 0, loading: false, queue: [] };

    function tickNotices() {
        if (notices.loading || Date.now() - startedAt < 8000 || Date.now() - notices.at < 60000 || document.hidden) return;
        notices.loading = true;
        request('GET', 'HolyArrsRequests/Notices').then(function (d) {
            notices.loading = false;
            notices.at = Date.now();
            (d.notices || []).forEach(function (n) { notices.queue.push(n); });
            if (!notices.toldWaiting && info && info.isAdmin && info.waitingForAdmin > 0) {
                notices.toldWaiting = true;
                var w = info.waitingForAdmin;
                notices.queue.push({ text: (w === 1 ? '1 request waits' : w + ' requests wait') + ' for your approval in the Requests tab.' });
            }
            showNextNotice();
        }).catch(function () { notices.loading = false; notices.at = Date.now(); });
    }

    function showNextNotice() {
        if (notices.showing || !notices.queue.length) return;
        notices.showing = true;
        var n = notices.queue.shift();
        var t = n.title ? String(n.title).split(':') : null;
        toast(n.text, n.jellyfinId ? function () { openInJellyfin(n.jellyfinId); }
            : t && t.length === 2 ? function () { openTitle({ kind: t[0], tmdbId: t[1] }, null); } : null, 6000);
        // Something changed: the Requests tab shows it on its next refresh.
        views.forEach(function (v) { v.lastLoad = 0; });
        setTimeout(function () { notices.showing = false; showNextNotice(); }, 6500);
    }
