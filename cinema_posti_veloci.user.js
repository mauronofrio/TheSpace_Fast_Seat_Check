// ==UserScript==
// @name         The Space Cinema - Posti in Tempo Reale
// @namespace    http://tampermonkey.net/
// @version      2.0
// @description  Popup posti disponibili al passaggio del mouse sugli orari; mappa completa nella pagina di prenotazione
// @match        https://www.thespacecinema.it/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    // ═══════════════════════════════════════════════════════════════
    //  UTILITIES CONDIVISE
    // ═══════════════════════════════════════════════════════════════

    function isSeatingData(data) {
        return data && data.result && Array.isArray(data.result.seatRows) && data.result.seatingData;
    }

    function isAvailable(status) { return status === 0; }

    function statusLabel(status) {
        return ({ 0: 'Disponibile', 1: 'Occupato', 2: 'Occupato', 4: 'Riservato', 8: 'Riservato', 9: 'Occupato', 7: 'Speciale', 11: 'Accessibilità' })[status] || 'N/A';
    }

    // Aggrega posti liberi/totali per area categoria
    function aggregateByArea(data) {
        const { seatRows, areaCategories } = data.result;
        const map = {};
        areaCategories.forEach(cat => { map[cat.areaCategoryCode] = { ...cat, free: 0, total: 0 }; });
        seatRows.forEach(row => {
            row.columns.forEach(seat => {
                if (!seat || !map[seat.areaCategoryCode]) return;
                map[seat.areaCategoryCode].total++;
                if (isAvailable(seat.status)) map[seat.areaCategoryCode].free++;
            });
        });
        return Object.values(map).filter(a => a.total > 0);
    }

    // ═══════════════════════════════════════════════════════════════
    //  FEATURE 1 — POPUP AL PASSAGGIO DEL MOUSE SUGLI ORARI
    // ═══════════════════════════════════════════════════════════════

    const seatCache = {};          // { "cinemaId_sessionId": data }
    let hoverTimer  = null;
    let popup       = null;        // elemento DOM del popover corrente
    let popupAnchor = null;        // link a cui è agganciato il popover

    // Estrae cinemaId e sessionId dall'href del link orario
    function parseSessionLink(link) {
        const m = link.href.match(/\/summary\/(\d+)\/[^/]+\/(\d+)/);
        return m ? { cinemaId: m[1], sessionId: m[2] } : null;
    }

    // Legge ora, sala e formato dal DOM del link
    function readTimeInfo(link) {
        const q = sel => { const el = link.querySelector(sel); return el ? (el.getAttribute('datetime') || el.textContent).trim() : ''; };
        return {
            start:  q('.session-time__start'),
            end:    q('.session-time__end'),
            sala:   q('.session-special-attributes__screen-name'),
            format: q('.session-special-attributes__label'),
        };
    }

    function ensurePopup() {
        if (!popup || !document.body.contains(popup)) {
            popup = document.createElement('div');
            popup.id = 'tsci-hover-popup';
            popup.style.cssText = [
                'position:absolute', 'z-index:2147483646',
                'background:#1a1a2e', 'color:#fff',
                'border-radius:10px', 'padding:14px 16px',
                'min-width:230px', 'max-width:290px',
                'box-shadow:0 8px 32px rgba(0,0,0,.75)',
                'font-family:system-ui,sans-serif', 'font-size:13px',
                'pointer-events:none', 'transition:opacity .08s',
                'border:1px solid #2d2d50',
            ].join(';');
            document.body.appendChild(popup);
        }
        return popup;
    }

    function positionPopup(anchor) {
        const p   = ensurePopup();
        const rect = anchor.getBoundingClientRect();
        const sy  = window.scrollY;
        const sx  = window.scrollX;

        // Misura dimensioni con visibilità nascosta
        p.style.visibility = 'hidden';
        p.style.display = 'block';
        const pw = p.offsetWidth;
        const ph = p.offsetHeight;
        p.style.visibility = '';

        let top  = rect.bottom + sy + 8;
        let left = rect.left + sx;

        if (left + pw > window.innerWidth + sx - 12)
            left = window.innerWidth + sx - pw - 12;
        if (left < sx + 4) left = sx + 4;
        if (rect.bottom + ph + 8 > window.innerHeight)
            top = rect.top + sy - ph - 8;

        p.style.top  = top  + 'px';
        p.style.left = left + 'px';
    }

    function setPopupHtml(html) {
        ensurePopup().innerHTML = html;
    }

    function showLoading(timeInfo) {
        setPopupHtml(`
            <div style="font-weight:700;margin-bottom:2px;">${timeInfo.sala} · ${timeInfo.start}→${timeInfo.end}</div>
            <div style="color:#aaa;font-size:11px;margin-bottom:10px;">${timeInfo.format}</div>
            <div style="color:#888;font-size:12px;">⏳ Caricamento posti…</div>
        `);
        ensurePopup().style.opacity = '1';
    }

    function showError(timeInfo) {
        setPopupHtml(`
            <div style="font-weight:700;margin-bottom:8px;">${timeInfo.sala} · ${timeInfo.start}</div>
            <div style="color:#f87171;font-size:12px;">⚠ Impossibile caricare i posti</div>
        `);
    }

    function showData(timeInfo, data) {
        const areas = aggregateByArea(data);
        const totalFree  = areas.reduce((s, a) => s + a.free,  0);
        const totalSeats = areas.reduce((s, a) => s + a.total, 0);
        const occ = data.result.sessionOccupancy;

        const rows = areas.map(a => {
            const pct = a.total > 0 ? (a.free / a.total) * 100 : 0;
            const barColor = a.free > 0 ? a.areaColor : '#555';
            return `
              <div style="display:flex;align-items:center;gap:7px;margin-bottom:5px;">
                <span style="width:11px;height:11px;background:${a.areaColor};border-radius:2px;flex-shrink:0;"></span>
                <span style="flex:1;color:#ddd;">${a.areaName}</span>
                <span style="color:${a.free > 0 ? '#4ade80' : '#f87171'};font-weight:600;min-width:28px;text-align:right;">${a.free}</span>
                <span style="color:#444;">/</span>
                <span style="color:#777;min-width:20px;">${a.total}</span>
                <div style="width:46px;height:5px;background:#2d2d44;border-radius:3px;overflow:hidden;flex-shrink:0;">
                  <div style="height:100%;width:${pct.toFixed(0)}%;background:${barColor};border-radius:3px;"></div>
                </div>
              </div>`;
        }).join('');

        const freeColor = totalFree > 0 ? '#4ade80' : '#f87171';

        setPopupHtml(`
            <div style="font-weight:700;margin-bottom:2px;">${timeInfo.sala} · <span style="color:#a5b4fc;">${timeInfo.start}→${timeInfo.end}</span></div>
            <div style="color:#aaa;font-size:11px;margin-bottom:10px;">${timeInfo.format}</div>
            ${rows}
            <div style="border-top:1px solid #2d2d44;margin-top:7px;padding-top:8px;display:flex;justify-content:space-between;align-items:baseline;">
              <span style="color:#999;font-size:12px;">Totale liberi</span>
              <span style="color:${freeColor};font-weight:700;font-size:15px;">
                ${totalFree}<span style="color:#555;font-weight:400;font-size:11px;"> / ${totalSeats}</span>
              </span>
            </div>
            <div style="margin-top:6px;">
              <div style="background:#2d2d44;border-radius:3px;height:4px;overflow:hidden;">
                <div style="height:100%;width:${(occ*100).toFixed(0)}%;background:#e74c3c;border-radius:3px;"></div>
              </div>
              <div style="color:#555;font-size:10px;margin-top:2px;text-align:right;">${Math.round(occ*100)}% occupato</div>
            </div>
        `);
    }

    function hidePopup() {
        if (!popup) return;
        popup.style.opacity = '0';
        setTimeout(() => {
            if (popup) { popup.remove(); popup = null; }
        }, 80);
        popupAnchor = null;
    }

    async function triggerHover(link) {
        const info = parseSessionLink(link);
        if (!info) return;

        const timeInfo = readTimeInfo(link);
        const key = `${info.cinemaId}_${info.sessionId}`;

        popupAnchor = link;
        ensurePopup();

        // Mostra subito da cache se disponibile
        if (seatCache[key]) {
            showData(timeInfo, seatCache[key]);
        } else {
            showLoading(timeInfo);
        }
        positionPopup(link);

        if (seatCache[key]) return;  // già caricato

        try {
            const res  = await fetch(`https://www.thespacecinema.it/api/microservice/booking/Session/${info.cinemaId}/${info.sessionId}/seats`);
            const data = await res.json();

            if (!isSeatingData(data)) throw new Error('bad data');
            seatCache[key] = data;

            // Aggiorna solo se il popup è ancora agganciato a questo link
            if (popupAnchor === link) {
                showData(timeInfo, data);
                positionPopup(link);
            }
        } catch (_) {
            if (popupAnchor === link) showError(timeInfo);
        }
    }

    // Event delegation: ascolta l'intero documento.
    // Si usa relatedTarget per distinguere l'entrata/uscita vera dall'elemento
    // rispetto al semplice spostamento tra elementi figli (che causerebbe sfarfallio).
    function setupHoverListeners() {
        document.addEventListener('mouseover', e => {
            const link = e.target.closest('a.session');
            if (!link) return;
            if (link.contains(e.relatedTarget)) return;   // cursore già dentro il link
            clearTimeout(hoverTimer);
            hoverTimer = setTimeout(() => triggerHover(link), 200);
        });

        document.addEventListener('mouseout', e => {
            const link = e.target.closest('a.session');
            if (!link) return;
            if (link.contains(e.relatedTarget)) return;   // cursore si sposta su un figlio, non esce
            clearTimeout(hoverTimer);
            hidePopup();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', setupHoverListeners);
    } else {
        setupHoverListeners();
    }

    // ═══════════════════════════════════════════════════════════════
    //  FEATURE 2 — MAPPA COMPLETA NELLA PAGINA DI PRENOTAZIONE
    // ═══════════════════════════════════════════════════════════════

    let lastMapData = null;

    function renderFullMap(data) {
        lastMapData = data;
        const { seatingData, seatRows, areaCategories, sessionOccupancy } = data.result;

        const existing = document.getElementById('tsci-overlay');
        if (existing) existing.remove();

        const areaMap = {};
        areaCategories.forEach(c => { areaMap[c.areaCategoryCode] = c; });

        let totalFree = 0, totalSeats = 0;
        seatRows.forEach(row => {
            row.columns.forEach(seat => {
                if (!seat) return;
                totalSeats++;
                if (isAvailable(seat.status)) totalFree++;
            });
        });

        const overlay = document.createElement('div');
        overlay.id = 'tsci-overlay';
        overlay.style.cssText = [
            'position:fixed', 'inset:0', 'z-index:2147483647',
            'background:rgba(0,0,0,.78)', 'backdrop-filter:blur(4px)',
            'display:flex', 'align-items:center', 'justify-content:center',
            'font-family:system-ui,sans-serif',
        ].join(';');

        const modal = document.createElement('div');
        modal.style.cssText = [
            'background:#16213e', 'border-radius:14px', 'padding:22px 24px',
            'max-width:min(98vw,720px)', 'max-height:92vh', 'overflow-y:auto',
            'box-shadow:0 24px 64px rgba(0,0,0,.9)',
            'display:flex', 'flex-direction:column', 'gap:14px',
        ].join(';');

        // Header
        const header = document.createElement('div');
        header.style.cssText = 'display:flex;justify-content:space-between;align-items:flex-start;';
        header.innerHTML = `
            <div>
                <div style="color:#fff;font-size:18px;font-weight:700;">${seatingData.screenLabel}</div>
                <div style="color:#4ade80;font-size:13px;margin-top:3px;">
                    ${totalFree} posti liberi &nbsp;·&nbsp; ${totalSeats} totali &nbsp;·&nbsp; ${Math.round(sessionOccupancy * 100)}% occupato
                </div>
            </div>
            <button id="tsci-close" style="background:#dc2626;color:#fff;border:none;border-radius:6px;
                padding:6px 13px;cursor:pointer;font-size:14px;line-height:1;">✕</button>
        `;
        modal.appendChild(header);

        // Legenda
        const legend = document.createElement('div');
        legend.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;';
        areaCategories.forEach(cat => {
            const item = document.createElement('div');
            item.style.cssText = 'display:flex;align-items:center;gap:5px;color:#ccc;font-size:12px;';
            item.innerHTML = `<span style="width:12px;height:12px;background:${cat.areaColor};border-radius:2px;display:inline-block;flex-shrink:0;"></span>${cat.areaName}`;
            legend.appendChild(item);
        });
        const occItem = document.createElement('div');
        occItem.style.cssText = 'display:flex;align-items:center;gap:5px;color:#ccc;font-size:12px;';
        occItem.innerHTML = `<span style="width:12px;height:12px;background:#2a2a2a;border:1px solid #555;border-radius:2px;display:inline-block;flex-shrink:0;"></span>Occupato`;
        legend.appendChild(occItem);
        modal.appendChild(legend);

        // Schermo
        const screen = document.createElement('div');
        screen.textContent = '▬▬▬  SCHERMO  ▬▬▬';
        screen.style.cssText = 'background:#2d2d44;color:#888;text-align:center;padding:5px;border-radius:6px;font-size:11px;letter-spacing:3px;';
        modal.appendChild(screen);

        // Griglia posti
        const grid = document.createElement('div');
        grid.style.cssText = 'display:flex;flex-direction:column;gap:3px;align-items:center;';

        seatRows.forEach(row => {
            const rowDiv = document.createElement('div');
            rowDiv.style.cssText = 'display:flex;gap:2px;align-items:center;';

            const makeLabel = txt => {
                const lbl = document.createElement('span');
                lbl.textContent = txt || '';
                lbl.style.cssText = 'color:#444;font-size:10px;width:13px;font-family:monospace;text-align:center;flex-shrink:0;';
                return lbl;
            };

            rowDiv.appendChild(makeLabel(row.rowLabel));
            row.columns.forEach(seat => {
                const el = document.createElement('div');
                el.style.cssText = 'width:16px;height:16px;border-radius:3px;flex-shrink:0;';
                if (!seat) {
                    el.style.visibility = 'hidden';
                } else {
                    const cat = areaMap[seat.areaCategoryCode];
                    if (isAvailable(seat.status)) {
                        el.style.background = cat ? cat.areaColor : '#4ade80';
                    } else {
                        el.style.background = '#2a2a2a';
                        el.style.border = '1px solid #3a3a3a';
                    }
                    el.title = `${seat.name} — ${cat ? cat.areaName : ''} — ${statusLabel(seat.status)}`;
                }
                rowDiv.appendChild(el);
            });
            rowDiv.appendChild(makeLabel(row.rowLabel));
            grid.appendChild(rowDiv);
        });

        modal.appendChild(grid);

        const hint = document.createElement('p');
        hint.textContent = 'Clicca fuori o su ✕ per chiudere';
        hint.style.cssText = 'text-align:center;color:#3a3a5a;font-size:11px;margin:0;';
        modal.appendChild(hint);

        overlay.appendChild(modal);
        document.body.appendChild(overlay);

        document.getElementById('tsci-close').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

        addFAB();
    }

    function addFAB() {
        if (document.getElementById('tsci-fab')) return;
        const btn = document.createElement('button');
        btn.id = 'tsci-fab';
        btn.textContent = '🎬 Mappa Posti';
        btn.style.cssText = [
            'position:fixed', 'bottom:20px', 'right:20px', 'z-index:2147483646',
            'background:#e91e63', 'color:#fff', 'border:none', 'border-radius:24px',
            'padding:10px 18px', 'font-size:14px', 'cursor:pointer',
            'box-shadow:0 4px 14px rgba(0,0,0,.5)', 'font-family:system-ui,sans-serif',
        ].join(';');
        btn.addEventListener('click', () => { if (lastMapData) renderFullMap(lastMapData); });
        document.body.appendChild(btn);
    }

    // ═══════════════════════════════════════════════════════════════
    //  INTERCETTAZIONE NETWORK (per la pagina di prenotazione)
    // ═══════════════════════════════════════════════════════════════

    const _fetch = window.fetch;
    window.fetch = async function (...args) {
        const res = await _fetch.apply(this, args);
        try {
            res.clone().text().then(text => {
                try {
                    const data = JSON.parse(text);
                    if (isSeatingData(data)) renderFullMap(data);
                } catch (_) {}
            });
        } catch (_) {}
        return res;
    };

    const _xhrOpen = XMLHttpRequest.prototype.open;
    const _xhrSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        this._tsci_url = url;
        return _xhrOpen.apply(this, [method, url, ...rest]);
    };

    XMLHttpRequest.prototype.send = function (body) {
        this.addEventListener('readystatechange', function () {
            if (this.readyState !== 4 || this.status !== 200) return;
            try {
                const data = (typeof this.response === 'object' && this.response !== null)
                    ? this.response
                    : JSON.parse(this.responseText);
                if (isSeatingData(data)) renderFullMap(data);
            } catch (_) {}
        });
        return _xhrSend.apply(this, [body]);
    };

})();
