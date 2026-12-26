    /* ---------- report a problem ---------- */

    var REPORT_KINDS = [['picture', 'Picture'], ['sound', 'Sound'], ['subtitles', 'Subtitles'], ['wont_play', 'Won\'t play'], ['other', 'Something else']];

    function openReportModal(target, opener) {
        closeModal(true);
        addStyle();
        modalOpener = opener || document.activeElement;
        var ov = el('div', 'har-overlay');
        var m = el('div', 'har-modal har-report focuscontainer');
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.setAttribute('aria-label', 'Report a problem');
        ov.appendChild(m);
        ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
        var x = closeButton();
        x.addEventListener('click', function () { closeModal(); });
        m.appendChild(x);
        m.appendChild(el('h3', null, 'Report a problem'));
        m.appendChild(el('div', 'har-mmeta', [target.name, target.what].filter(Boolean).join(' · ')));

        m.appendChild(el('div', 'har-flabel', 'What\'s wrong?'));
        var kinds = el('div', 'har-chips');
        kinds.setAttribute('role', 'radiogroup');
        var chosen = null;
        var send;
        REPORT_KINDS.forEach(function (k) {
            var c = el('button', 'har-chip', k[1]);
            c.type = 'button';
            c.setAttribute('role', 'radio');
            c.setAttribute('aria-checked', 'false');
            c.onclick = function () {
                chosen = k[0];
                [].forEach.call(kinds.children, function (o) { o.classList.remove('har-on'); o.setAttribute('aria-checked', 'false'); });
                c.classList.add('har-on');
                c.setAttribute('aria-checked', 'true');
                send.disabled = false;
            };
            kinds.appendChild(c);
        });
        m.appendChild(kinds);

        var lbl = el('label', 'har-flabel', 'Details (optional)');
        lbl.setAttribute('for', 'har-report-note');
        lbl.style.display = 'block';
        lbl.style.marginTop = '.8em';
        m.appendChild(lbl);
        var note = el('textarea', 'har-text');
        note.id = 'har-report-note';
        note.maxLength = 400;
        note.placeholder = target.what ? 'For example: the sound is out of sync from 12:30' : 'For example: the picture freezes after 20 minutes';
        m.appendChild(note);

        var actions = el('div', 'har-actions');
        send = el('button', 'har-btn har-go', 'Send report');
        send.type = 'button';
        send.disabled = true;
        send.onclick = function () {
            if (!chosen) return;
            send.disabled = true;
            send.textContent = 'Sending…';
            request('POST', 'HolyArrsRequests/Report', { itemId: target.itemId, kind: chosen, note: note.value }).then(function () {
                closeModal();
                toast('Thanks. Your report was sent to HolyArrs; you\'ll get a notice here when it\'s fixed.');
            }).catch(function (e) {
                send.disabled = false;
                send.textContent = 'Send report';
                toast(e.message);
            });
        };
        actions.appendChild(send);
        var cancel = el('button', 'har-btn', 'Cancel');
        cancel.type = 'button';
        cancel.onclick = function () { closeModal(); };
        actions.appendChild(cancel);
        m.appendChild(actions);

        document.body.appendChild(ov);
        modalEl = ov;
        savedOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey, true);
        focusEl(kinds.firstChild);
    }
