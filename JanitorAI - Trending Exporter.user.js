
 // ==UserScript==
 // @name         JanitorAI - Trending Exporter
 // @namespace    Kuczyba.JanitorAI
 // @version      1.0.0
 // @description  Export visible character cards to JSON
 // @match        https://janitorai.com/*
 // @match        https://*.janitorai.com/*
 // @grant        GM_getValue
 // @grant        GM_setValue
 // @run-at       document-idle
 // ==/UserScript==

(function () {
    'use strict';

    const KEY = 'kuczyba_jai_trending_export_v1';
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

    function load() {
        const data = GM_getValue(KEY, []);
        return Array.isArray(data) ? data : [];
    }

    function save(data) {
        GM_setValue(KEY, data);
    }

    function clean(text) {
        return String(text || '')
            .replace(/\u00a0/g, ' ')
            .replace(/[ \t]+/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    function visible(el) {
        return el.getClientRects().length > 0 &&
            getComputedStyle(el).visibility !== 'hidden';
    }

    function characterLink(anchor) {
        try {
            const url = new URL(anchor.href, location.href);
            if (url.origin !== location.origin) return null;

            const match = url.pathname.match(
                /^\/characters?\/([^/]+)\/?$/i
            );

            if (!match) return null;

            const id = match[1].match(UUID);
            if (!id) return null;

            return {
                id: id[0].toLowerCase(),
                url: url.origin + url.pathname
            };
        } catch {
            return null;
        }
    }

    function characterIds(element) {
        return new Set(
            [...element.querySelectorAll('a[href]')]
                .map(characterLink)
                .filter(Boolean)
                .map(link => link.id)
        );
    }

    function findCard(anchor, id) {
        let best = anchor;
        let current = anchor.parentElement;

        for (let depth = 0; current && depth < 9; depth++) {
            if (current.matches(
                'body, html, main, nav, header, footer'
            )) break;

            const ids = characterIds(current);
            const text = clean(current.innerText);

            if (ids.size !== 1 || !ids.has(id)) break;
            if (text.length > 5000) break;

            best = current;
            current = current.parentElement;
        }

        return best;
    }

    function safeImageURL(img) {
        try {
            const url = new URL(
                img.currentSrc || img.src,
                location.href
            );

            if (!['http:', 'https:'].includes(url.protocol)) {
                return null;
            }

            return url.origin + url.pathname;
        } catch {
            return null;
        }
    }

    function readPage() {
        const results = new Map();

        const anchors = [...document.querySelectorAll('a[href]')]
            .filter(visible)
            .map(anchor => ({
                anchor,
                link: characterLink(anchor)
            }))
            .filter(item => item.link);

        for (const { anchor, link } of anchors) {
            const card = findCard(anchor, link.id);

            const heading = [...card.querySelectorAll(
                'h1, h2, h3, h4, [role="heading"]'
            )].find(visible);

            const title = clean(
                heading?.innerText ||
                anchor.innerText ||
                anchor.getAttribute('aria-label') ||
                anchor.getAttribute('title')
            ).split('\n')[0] || null;

            const tags = [...new Set(
                [...card.querySelectorAll(
                    'a[href*="tag"], ' +
                    '[class*="tag" i], ' +
                    '[class*="badge" i]'
                )]
                .filter(visible)
                .map(el => clean(el.innerText))
                .filter(text =>
                    text &&
                    text.length <= 60 &&
                    !text.includes('\n')
                )
            )];

            const labels = [...new Set(
                [...card.querySelectorAll('[title], [aria-label]')]
                    .filter(visible)
                    .flatMap(el => [
                        el.getAttribute('title'),
                        el.getAttribute('aria-label')
                    ])
                    .map(clean)
                    .filter(Boolean)
            )];

            const images = [...new Map(
                [...card.querySelectorAll('img')]
                    .filter(visible)
                    .map(img => ({
                        url: safeImageURL(img),
                        alt: img.alt || ''
                    }))
                    .filter(img => img.url)
                    .map(img => [img.url, img])
            ).values()];

            const record = {
                id: link.id,
                title,
                url: link.url,
                rawText: clean(card.innerText),
                tagCandidates: tags,
                visibleLabels: labels,
                images
            };

            const previous = results.get(link.id);

            if (
                !previous ||
                record.rawText.length > previous.rawText.length
            ) {
                results.set(link.id, record);
            }
        }

        return [...results.values()].map((record, index) => ({
            positionOnPage: index + 1,
            ...record
        }));
    }

    function collect() {
        const characters = readPage();

        if (!characters.length) {
            setStatus(
                'No character cards detected.',
                '#ff7878'
            );
            return false;
        }

        const pages = load();

        const fingerprint = characters
            .map(char => char.id)
            .join('|');

        const snapshot = {
            capturedAt: new Date().toISOString(),
            pageTitle: document.title,
            pagePath: location.pathname,
            characterCount: characters.length,
            fingerprint,
            characters
        };

        const existing = pages.findIndex(
            page => page.fingerprint === fingerprint
        );

        if (existing >= 0) {
            pages[existing] = snapshot;
        } else {
            pages.push(snapshot);
        }

        save(pages);
        updateCounters();

        setStatus(
            `Collected ${characters.length} characters.`,
            '#88e0aa'
        );

        return true;
    }

    function uniqueCount(pages) {
        return new Set(
            pages.flatMap(page =>
                page.characters.map(char => char.id)
            )
        ).size;
    }

    function exportJSON() {
        // Also collect the current page before exporting.
        collect();

        const pages = load();

        if (!pages.length) {
            setStatus('Nothing to export.', '#ff7878');
            return;
        }

        const output = {
            exporter: 'Kuczyba JanitorAI Trending Exporter',
            version: '1.0.0',
            exportedAt: new Date().toISOString(),
            totalPages: pages.length,
            totalUniqueCharacters: uniqueCount(pages),
            pages: pages.map(({ fingerprint, ...page }) => page)
        };

        const blob = new Blob(
            [JSON.stringify(output, null, 2)],
            { type: 'application/json;charset=utf-8' }
        );

        const url = URL.createObjectURL(blob);
        const date = new Date();
        const timestamp =
            date.getFullYear() + '-' +
            String(date.getMonth() + 1).padStart(2, '0') + '-' +
            String(date.getDate()).padStart(2, '0') + '_' +
            String(date.getHours()).padStart(2, '0') + '-' +
            String(date.getMinutes()).padStart(2, '0') + '-' +
            String(date.getSeconds()).padStart(2, '0');

        const link = document.createElement('a');
        link.href = url;
        link.download = `JanitorAI_Trending_${timestamp}.json`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(url), 5000);

        setStatus(
            `Export requested: ${output.totalUniqueCharacters} characters.`,
            '#88e0aa'
        );
    }

    // ──────────────────────────────
    // Floating user interface
    // ──────────────────────────────

    if (document.getElementById('kuczyba-jai-exporter')) return;

    const host = document.createElement('div');
    host.id = 'kuczyba-jai-exporter';

    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
        <style>
            :host {
                position: fixed;
                bottom: 24px;
                right: 24px;
                z-index: 2147483647;
                font-family: Arial, sans-serif;
                font-size: 13px;
            }

            * {
                box-sizing: border-box;
            }

            .panel {
                width: 265px;
                max-width: calc(100vw - 48px);
                background: #141216;
                color: #eee;
                border: 1px solid #733343;
                border-radius: 12px;
                box-shadow: 0 8px 30px #0009;
                overflow: hidden;
            }

            .header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 14px;
                background: #28151d;
                font-weight: bold;
                color: #ff8296;
            }

            .body {
                padding: 12px;
            }

            .stats {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 8px;
                margin-bottom: 12px;
            }

            .stat {
                padding: 10px 6px;
                background: #211d25;
                border-radius: 6px;
                text-align: center;
                color: #bbb;
                font-size: 11px;
            }

            .stat strong {
                display: block;
                margin-top: 5px;
                color: #fff;
                font-size: 23px;
            }

            button {
                cursor: pointer;
                font-family: inherit;
                font-size: 12px;
                font-weight: bold;
                transition: filter .15s;
            }

            button:hover {
                filter: brightness(1.25);
            }

            .action {
                display: block;
                width: 100%;
                padding: 11px;
                margin-bottom: 8px;
                border: 0;
                border-radius: 6px;
                color: white;
                background: #603044;
            }

            #export {
                background: #266047;
            }

            #clear {
                background: transparent;
                border: 1px solid #48404b;
                color: #aaa;
            }

            #toggle {
                color: #fff;
                background: transparent;
                border: 0;
                font-size: 18px;
            }

            #status {
                margin-top: 10px;
                min-height: 18px;
                font-size: 11px;
                color: #aaa;
                overflow-wrap: anywhere;
            }

            .version {
                margin-top: 8px;
                text-align: right;
                font-size: 10px;
                color: #776d7b;
            }

            [hidden] {
                display: none !important;
            }
        </style>

        <div class="panel">
            <div class="header">
                JAI Trending Exporter
                <button id="toggle" type="button">−</button>
            </div>

            <div class="body" id="body">
                <div class="stats">
                    <div class="stat">
                        Characters
                        <strong id="characters">0</strong>
                    </div>
                    <div class="stat">
                        Pages
                        <strong id="pages">0</strong>
                    </div>
                </div>

                <button class="action" id="collect">
                    + Collect Current Page
                </button>

                <button class="action" id="export">
                    ↓ Export JSON
                </button>

                <button class="action" id="clear">
                    Clear Data
                </button>

                <div id="status">Ready to collect.</div>
                <div class="version">Kuczyba · v1.0.0</div>
            </div>
        </div>
    `;

    document.body.appendChild(host);

    const $ = id => shadow.getElementById(id);

    function setStatus(message, color = '#aaa') {
        $('status').textContent = message;
        $('status').style.color = color;
    }

    function updateCounters() {
        const pages = load();

        $('pages').textContent = pages.length;
        $('characters').textContent = uniqueCount(pages);
    }

    $('collect').addEventListener('click', collect);
    $('export').addEventListener('click', exportJSON);

    $('clear').addEventListener('click', () => {
        if (!confirm('Clear all collected character data?')) {
            return;
        }

        save([]);
        updateCounters();
        setStatus('All collected data cleared.');
    });

    $('toggle').addEventListener('click', () => {
        $('body').hidden = !$('body').hidden;

        $('toggle').textContent =
            $('body').hidden ? '+' : '−';
    });

    updateCounters();
})();
