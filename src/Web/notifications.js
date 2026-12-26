    /* ---------- My notifications: messages on this person's own phone, through a private ntfy topic ---------- */

    function openNotifications(opener) {
        closeModal(true);
        addStyle();
        modalOpener = opener || document.activeElement;
        var ov = el('div', 'har-overlay');
        var m = el('div', 'har-modal har-report har-nt focuscontainer');
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.setAttribute('aria-label', 'Notifications on your phone');
        ov.appendChild(m);
        ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
        var x = closeButton();
        x.addEventListener('click', function () { closeModal(); });
        m.appendChild(x);
        m.appendChild(el('h3', null, 'Notifications on your phone'));
        var body = el('div');
        m.appendChild(body);
        body.appendChild(el('div', 'har-msg', 'Loading…'));
        document.body.appendChild(ov);
        modalEl = ov;
        savedOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey, true);
        focusEl(x);

        var now = null;
        function send(change) {
            var o = { on: now.on, requests: now.requests, watchlist: now.watchlist, problems: now.problems, leaving: now.leaving, admin: now.admin, language: lang(), address: '' };
            try { o.address = api().serverAddress() || ''; } catch (e) { /* only for the link in messages */ }
            return request('POST', 'HolyArrsRequests/Notify/Me', merge(o, change));
        }
        function button(text, cls, fn) {
            var b = el('button', 'har-btn ' + (cls || ''), text);
            b.type = 'button';
            b.onclick = function () {
                b.disabled = true;
                fn().then(function () { b.disabled = false; }, function (e) { b.disabled = false; toast(e.message); });
            };
            return b;
        }
        function step(n, title) {
            var s = el('div', 'har-nt-step');
            s.appendChild(el('span', 'har-nt-n', String(n)));
            var c = el('div', 'har-nt-c');
            c.appendChild(el('div', 'har-nt-t', title));
            s.appendChild(c);
            body.appendChild(s);
            return c;
        }
        function link(text, href) {
            var a = el('a', 'har-btn har-lbtn', text);
            a.href = href;
            if (/^https/.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
            return a;
        }

        function draw(d) {
            if (modalEl !== ov) return;
            now = d;
            body.innerHTML = '';
            var actions = el('div', 'har-actions');
            if (!d.on) {
                body.appendChild(el('p', 'har-over', 'Get a message when something you asked for is approved, turned down or ready to watch, even when Jellyfin is closed.'));
                body.appendChild(el('p', 'har-over', 'It uses ntfy, a free app for Android and iPhone. No account needed.'));
                body.appendChild(el('p', 'har-note', 'Messages contain the title and pass through ' + d.host + '.'));
                var on = button('Turn on', 'har-go', function () { return send({ on: true }).then(draw); });
                actions.appendChild(on);
                body.appendChild(actions);
                focusEl(on);
                return;
            }

            var ua = navigator.userAgent, android = /Android/i.test(ua) && !isTv(), iphone = /iPhone|iPad|iPod/i.test(ua);
            var s1 = step(1, 'Install the free ntfy app');
            if (!isTv()) {
                var stores = el('div', 'har-links');
                if (!iphone) stores.appendChild(link('Android ↗', 'https://play.google.com/store/apps/details?id=io.heckel.ntfy'));
                if (!android) stores.appendChild(link('iPhone ↗', 'https://apps.apple.com/us/app/ntfy/id1625396347'));
                s1.appendChild(stores);
            } else s1.appendChild(el('div', 'har-note', 'Search for “ntfy” in your phone\'s app store.'));

            var s2 = step(2, 'Connect it');
            if (android) {
                var open = el('div', 'har-links');
                open.appendChild(link('Open in the ntfy app', d.link));
                s2.appendChild(open);
            } else if (!iphone && d.qr) {
                s2.appendChild(el('div', 'har-nt-l', 'Android: scan this with the camera'));
                var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.setAttribute('viewBox', '0 0 ' + d.qrSize + ' ' + d.qrSize);
                svg.setAttribute('class', 'har-nt-qr');
                svg.setAttribute('role', 'img');
                svg.setAttribute('aria-label', 'QR code');
                svg.setAttribute('shape-rendering', 'crispEdges');
                var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                p.setAttribute('d', d.qr);
                svg.appendChild(p);
                s2.appendChild(svg);
            }
            s2.appendChild(el('div', 'har-nt-l', android ? 'Or add this topic in the app with +' : 'iPhone: tap + in the app and enter this topic'));
            var row = el('div', 'har-nt-row');
            row.appendChild(el('code', 'har-nt-topic', d.topic));
            if (navigator.clipboard && !isTv()) {
                row.appendChild(button('Copy', 'har-lbtn', function () { return navigator.clipboard.writeText(d.topic).then(function () { toast('Copied.'); }); }));
            }
            s2.appendChild(row);
            if (d.ownServer) {
                s2.appendChild(el('div', 'har-nt-l', 'Use another server, and enter:'));
                s2.appendChild(el('code', 'har-nt-topic', d.server));
            }
            s2.appendChild(el('div', 'har-note', 'Keep this topic to yourself: anyone who has it can read your messages.'));

            var s3 = step(3, 'Try it');
            var t = el('div', 'har-links');
            t.appendChild(button('Send me a test', 'har-lbtn har-go', function () {
                return request('POST', 'HolyArrsRequests/Notify/Me/Test').then(function () { toast('Sent. It should arrive in a few seconds.'); });
            }));
            s3.appendChild(t);

            body.appendChild(el('div', 'har-flabel', 'Tell me about'));
            [['requests', 'My requests: approved, turned down, ready to watch'], ['watchlist', 'Watchlist titles that come out'], ['problems', 'Problems I reported that are fixed'], ['leaving', 'Titles I asked for that are leaving soon']].filter(function (k) { return k[0] !== 'leaving' || (info && info.leavingSoon); })
                .concat(d.isAdmin ? [['admin', 'Admin: requests to approve and new problem reports']] : []).forEach(function (k) {
                    var l = el('label', 'har-season');
                    var cb = el('input');
                    cb.type = 'checkbox';
                    cb.checked = !!d[k[0]];
                    cb.onchange = function () {
                        var o = {};
                        o[k[0]] = now[k[0]] = cb.checked;
                        send(o).catch(function (e) { cb.checked = now[k[0]] = !cb.checked; toast(e.message); });
                    };
                    l.appendChild(cb);
                    l.appendChild(el('span', 'har-sname', k[1]));
                    body.appendChild(l);
                });

            actions.appendChild(button('Turn off', '', function () { return send({ on: false }).then(draw); }));
            actions.appendChild(button('New topic', '', function () {
                if (!askYesNo('Make a new topic? The old one stops working, so you connect the app again.')) return Promise.resolve();
                return request('POST', 'HolyArrsRequests/Notify/Me/NewTopic').then(draw);
            }));
            body.appendChild(actions);
            m.scrollTop = 0;
        }

        request('GET', 'HolyArrsRequests/Notify/Me').then(draw).catch(function (e) {
            if (modalEl !== ov) return;
            body.innerHTML = '';
            body.appendChild(el('div', 'har-msg', 'Could not load: ' + e.message));
        });
    }
