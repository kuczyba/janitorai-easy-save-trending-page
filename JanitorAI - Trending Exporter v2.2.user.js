
  // ==UserScript==
 // @name         JanitorAI - Trending Characters Exporter by @Kuczyba
 // @namespace    Kuczyba - JanitorAI
 // @version      2.2.0
 // @description  Export visible character cards to Excel, CSV and JSON
 // @match        https://janitorai.com/*
 // @require      https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js
 // @grant        GM_getValue
 // @grant        GM_setValue
 // @grant        window.onurlchange
 // @run-at       document-idle
 // ==/UserScript==

(function () {
    'use strict';

    const VERSION = '2.2.0';
    const KEY = 'kuczyba_jai_trending_export_v1';
    const FORMATS_KEY = KEY + '_formats';
    const COLLAPSED_KEY = KEY + '_collapsed';
    const PAGE_COUNT_KEY = KEY + '_page_count';
    const FORMATS = ['xlsx', 'csv', 'json'];
    const PAGE_PRESETS = ['1', '3', '5', '10'];
    let activeRun;
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    // https://help.janitorai.com/en/article/faq-tags-1bo153l/
    const BUILT_IN_TAGS = new Set([
        'alien', 'angst', 'anime', 'anypov', 'assistant', 'books', 'comedy',
        'dead dove', 'demi-human', 'detective', 'dominant', 'elf', 'enemies to lovers',
        'female', 'femalepov', 'fictional', 'fluff', 'furry', 'game', 'giant', 'hero',
        'historical', 'horror', 'limited', 'limitless', 'magical', 'male', 'malepov',
        'mlm', 'monster', 'monster girl', 'multiple', 'non-binary', 'non-english',
        'non-human', 'oc', 'openai', 'philosophical', 'pokemon', 'political', 'religion',
        'robot', 'royalty', 'rpg', 'scenario', 'sci-fi', 'smut', 'submissive', 'switch',
        'trans', 'vampire', 'villain', 'wlw'
    ]);
    const KNOWN_FILTER_IDS = { 1: 'Male', 2: 'Female', 5: 'OC' };
    // The toolbar uses some different names and still shows these additional labels.
    const FILTER_LABELS = new Set([
        ...BUILT_IN_TAGS, 'fempov', 'philosophy', 'politics', 'music mania', 'the beginning'
    ]);
    // Hashtags identified as event tags.
    const EVENT_TAGS = new Set([
        '#2025', '#christmas', '#christmas2024', '#halloween2024', '#holidays2025',
        '#kinktober', '#musicmania2', '#passporttopages',
        '#spooktober', '#springfever', '#thevalentine', '#xmas'
    ]);

    function isAllowedPage() {
        // A single tag can use /search/<tag>, while combined filters use query parameters.
        if (location.origin !== 'https://janitorai.com') return false;
        if (location.pathname === '/') return true;

        return /^\/search(?:\/[a-z0-9]+(?:[-_][a-z0-9]+)*)?\/?$/i.test(location.pathname) &&
            !new URLSearchParams(location.search).getAll('type').includes('creators');
    }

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

    function cleanTags(candidates) {
        const tags = new Map();
        for (const candidate of candidates) {
            const label = clean(candidate);
            if (!label || label.length > 60 || label.includes('\n')) continue;
            const custom = /^#[\p{L}\p{N}\p{M}_-]+$/u.test(label);
            // Card decorations and formatted descriptions can share badge classes.
            const key = (custom ? label : label.replace(/^[^\p{L}\p{N}]+/u, ''))
                .toLowerCase();
            if ((custom || FILTER_LABELS.has(key)) && !tags.has(key)) tags.set(key, label);
        }
        return [...tags.values()];
    }

    function visible(el) {
        if (el.checkVisibility) {
            // Off-screen cards may skip layout under content-visibility: auto.
            return el.checkVisibility({
                contentVisibilityAuto: false,
                visibilityProperty: true
            });
        }
        const style = getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden';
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

    function searchViewTabs() {
        const controls = [...document.querySelectorAll('a, button, [role="tab"], [role="button"]')];
        const characters = controls.find(control => clean(control.textContent) === 'Characters');
        const creators = controls.find(control => clean(control.textContent) === 'Creators');
        return characters && creators ? [characters, creators] : [];
    }

    function homePromoCards() {
        if (location.pathname !== '/') return [];

        const promos = [];
        for (const control of document.querySelectorAll('a, button, [role="button"]')) {
            if (!/^get janitor\+\s*(?:→|➜|›)?$/i.test(clean(control.textContent))) continue;
            let container = control.parentElement;
            for (let depth = 0; container && depth < 8; depth++, container = container.parentElement) {
                if (container.matches('body, main, section')) break;
                if (/@janitor\+(?![\w+])/i.test(container.textContent)) {
                    promos.push(container);
                    break;
                }
            }
        }
        return promos;
    }

    function collectionRoot() {
        return location.pathname === '/'
            ? document.querySelector('main .characters-list-container-flex .pp-cc-list-container')
            : document;
    }

    function findCard(anchor, id, viewTabs, promos, root) {
        let best = anchor;
        let current = anchor.parentElement;

        for (let depth = 0; current && current !== root && depth < 9; depth++) {
            if (current.matches(
                'body, html, main, nav, header, footer'
            )) break;

            const ids = characterIds(current);
            const text = clean(current.innerText || current.textContent);

            if (ids.size !== 1 || !ids.has(id)) break;
            // A single result can share an ancestor with the entire search toolbar.
            if (viewTabs.some(tab => current.contains(tab)) ||
                promos.some(promo => current.contains(promo)) ||
                /^Characters\s+Creators$/im.test(text)) break;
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
        if (!isAllowedPage()) return [];
        const root = collectionRoot();
        if (!root) return [];

        const results = new Map();
        const viewTabs = searchViewTabs();
        const promos = homePromoCards();

        const anchors = [...root.querySelectorAll('a[href]')]
            .filter(visible)
            .filter(anchor => !promos.some(promo => promo.contains(anchor)))
            .map(anchor => ({
                anchor,
                link: characterLink(anchor)
            }))
            .filter(item => item.link);

        for (const { anchor, link } of anchors) {
            const card = findCard(anchor, link.id, viewTabs, promos, root);

            const heading = [...card.querySelectorAll(
                'h1, h2, h3, h4, [role="heading"]'
            )].find(visible);

            const title = clean(
                heading?.innerText || heading?.textContent ||
                anchor.innerText || anchor.textContent ||
                anchor.getAttribute('aria-label') ||
                anchor.getAttribute('title')
            ).split('\n')[0] || null;

            const tags = cleanTags(
                [...card.querySelectorAll(
                    'a[href*="tag"], ' +
                    '[class*="tag" i], ' +
                    '[class*="badge" i]'
                )]
                .filter(visible)
                .map(el => el.innerText || el.textContent)
            );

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
                rawText: clean(card.innerText || card.textContent),
                tagCandidates: tags,
                visibleLabels: labels,
                images
            };

            const previous = results.get(link.id);

            if (
                !previous ||
                record.tagCandidates.length > previous.tagCandidates.length ||
                (record.tagCandidates.length === previous.tagCandidates.length &&
                    record.rawText.length > previous.rawText.length)
            ) {
                results.set(link.id, record);
            }
        }

        return [...results.values()].map((record, index) => ({
            positionOnPage: index + 1,
            ...record
        }));
    }

    function filterValues(params, name) {
        return params.getAll(name).flatMap(value => value.split(','))
            .map(value => value.trim()).filter(Boolean);
    }

    function searchTagSlug(url) {
        return url.pathname.match(/^\/search\/([a-z0-9_-]+)\/?$/i)?.[1] ?? null;
    }

    function filterLabelKey(label) {
        return label.replace(/^[^\p{L}\p{N}]+/u, '').toLowerCase();
    }

    function activeSearchFilters(url) {
        const ids = [...new Set(filterValues(url.searchParams, 'tag_id'))];
        const custom = filterValues(url.searchParams, 'custom_tags').map(tag => '#' + tag.replace(/^#/, ''));
        const slug = searchTagSlug(url);
        const known = ids.map(id => KNOWN_FILTER_IDS[id]).filter(Boolean);
        if (slug) {
            const label = slug.replace(/[-_]/g, ' ');
            known.push(label.replace(/\b[a-z]/g, char => char.toUpperCase()));
        }
        const selected = new Map(known.map(label => [filterLabelKey(label), label]));
        if (ids.length || slug) {
            const controls = document.querySelectorAll(
                'a[href], button[aria-pressed="true"], [aria-selected="true"], ' +
                '[data-selected="true"], [data-state="checked"], [data-state="on"]'
            );
            for (const control of controls) {
                if (!visible(control)) continue;
                const label = clean(control.innerText || control.textContent);
                const key = filterLabelKey(label);
                if (!FILTER_LABELS.has(key)) continue;
                const marked = control.matches('[aria-pressed="true"], [aria-selected="true"], ' +
                    '[data-selected="true"], [data-state="checked"], [data-state="on"]');
                let removesTag = false;
                if (control.href && URL.canParse(control.href, url)) {
                    const target = new URL(control.href, url);
                    if (target.origin === url.origin && /^\/search(?:\/|$)/.test(target.pathname) &&
                        searchTagSlug(target) === slug) {
                        const remaining = filterValues(target.searchParams, 'tag_id');
                        removesTag = ids.filter(id => !remaining.includes(id)).length === 1 &&
                            remaining.every(id => ids.includes(id)) &&
                            filterValues(target.searchParams, 'custom_tags').join(',') ===
                                filterValues(url.searchParams, 'custom_tags').join(',');
                    }
                }
                if (marked || removesTag) selected.set(key, label);
            }
        }
        return [...new Set([...selected.values(), ...custom])];
    }

    function collect(characters = readPage(), sourcePage = currentPageNumber() || 1) {
        if (!isAllowedPage()) return false;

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

        const url = new URL(location.href);
        const search = {
            page: sourcePage,
            sort: currentSort(url),
            audience: currentAudience(),
            tagPath: searchTagSlug(url),
            tagIds: url.searchParams.get('tag_id'),
            customTags: url.searchParams.get('custom_tags'),
            activeFilters: activeSearchFilters(url)
        };
        const snapshot = {
            capturedAt: new Date().toISOString(),
            pageTitle: document.title,
            pagePath: location.pathname,
            search,
            characterCount: characters.length,
            fingerprint,
            characters
        };

        const existing = pages.findIndex(
            page => page.fingerprint === fingerprint &&
                (!page.search || (
                    page.pagePath === snapshot.pagePath &&
                    page.search.page === search.page &&
                    (page.search.sort === search.sort || !page.search.sort) &&
                    (page.search.audience ?? null) === search.audience &&
                    page.search.tagPath === search.tagPath &&
                    page.search.tagIds === search.tagIds &&
                    page.search.customTags === search.customTags
                ))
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

    function isClassification(tag) {
        return /^(limited|limitless)$/i.test(tag.trim());
    }

    function classification(tags) {
        if (tags.some(tag => /^limitless$/i.test(tag.trim()))) return 'Limitless';
        // A card with no captured tags may have been collected before its tags loaded.
        return tags.length ? 'Limited' : 'Unknown';
    }

    function parseCardCount(label) {
        const match = label?.match(/^(\d+(?:[.,]\d+)?)([kmb])?$/i);
        if (!match) return null;
        const scale = { k: 1000, m: 1000000, b: 1000000000 };
        const value = Number(match[1].replace(',', '.')) * (scale[match[2]?.toLowerCase()] ?? 1);
        return Number.isSafeInteger(Math.round(value)) ? Math.round(value) : null;
    }

    function cardMetrics(card) {
        const lines = String(card.rawText ?? '').split('\n').map(line => line.trim()).filter(Boolean);
        const titleIndex = card.title ? lines.indexOf(card.title.trim()) : -1;
        const earlyHeader = lines.slice(0, 12);
        const earlyAuthor = earlyHeader.findIndex(line => /^@\S/.test(line));
        let headerTitleIndex = earlyAuthor - 1;
        if (/^Remaining:/i.test(earlyHeader[headerTitleIndex] || '')) headerTitleIndex--;
        while (headerTitleIndex >= 0 &&
            earlyHeader[headerTitleIndex].split(/\s+/).every(label => parseCardCount(label) !== null)) {
            headerTitleIndex--;
        }
        // A description heading can precede the real title in the DOM's heading query.
        const foundTitle = headerTitleIndex >= 0 &&
            earlyHeader.slice(headerTitleIndex + 1, earlyAuthor)
                .filter(line => !/^Remaining:/i.test(line)).flatMap(line => line.split(/\s+/)).length > 0;
        const headerStart = foundTitle ? headerTitleIndex : titleIndex;
        const header = headerStart < 0 ? [] : lines.slice(headerStart + 1, headerStart + 7);
        const authorIndex = header.findIndex(line => /^@\S/.test(line));
        const counters = authorIndex < 0 ? [] : header.slice(0, authorIndex)
            .filter(line => !/^Remaining:/i.test(line))
            .flatMap(line => line.split(/\s+/));
        const [messageLabel, chatLabel] = counters.length <= 2 &&
            counters.every(label => parseCardCount(label) !== null) ? counters : [];
        const tokenLabel = lines.join('\n').match(
            /(?:^|\n)(\d+(?:[.,]\d+)?[kmb]?) tokens?(?:\n(?:\d+|[^\p{L}\p{N}\n]+))*$/iu
        )?.[1];
        return {
            title: foundTitle && messageLabel ? lines[headerTitleIndex] : card.title,
            author: authorIndex < 0 ? null : header[authorIndex],
            messages: parseCardCount(messageLabel),
            messagesDisplayed: messageLabel ?? null,
            tokens: parseCardCount(tokenLabel),
            tokensDisplayed: tokenLabel ?? null,
            publicChats: parseCardCount(chatLabel),
            publicChatsDisplayed: chatLabel ?? null
        };
    }

    function characterRows(pages) {
        let rank = 0;
        return [
            ['Rank', 'Page', 'Character', 'Classification', 'Tags',
                'Character URL', 'Character ID', 'Captured At',
                'Page Path', 'Raw Text', 'Source Page', 'Sort', 'Tag Path', 'Tag IDs', 'Custom Tags',
                'Active Filters', 'Author', 'Messages', 'Messages Displayed', 'Tokens',
                'Tokens Displayed', 'Public Chats', 'Public Chats Displayed', 'Audience'],
            ...pages.flatMap((page, index) => page.characters.map(card => [
                ++rank, index + 1, card.title,
                classification(card.tagCandidates),
                card.tagCandidates.filter(tag => !isClassification(tag)).join(' | '), card.url,
                card.id, page.capturedAt, page.pagePath, card.rawText,
                page.search?.page, page.search?.sort, page.search?.tagPath,
                page.search?.tagIds, page.search?.customTags, page.search?.activeFilters?.join(' | '),
                card.author, card.messages, card.messagesDisplayed, card.tokens,
                card.tokensDisplayed, card.publicChats, card.publicChatsDisplayed, page.search?.audience
            ]))
        ];
    }

    const CHARACTER_COLUMNS = [
        ['Page', 9], ['Rank', 9], ['Character', 50], ['Classification', 15],
        ['Tags', 25.125], ['Source Page', 14.125, 'Search Page'], ['Sort', 20, 'Sorting By'],
        ['Active Filters', 24, 'Search Filters'], ['Author', 20], ['Messages', 12],
        ['Tokens Displayed', 10, 'Tokens'], ['Public Chats', 14],
        ['Character URL', 20], ['Character ID', 20]
    ];

    function displayCharacterRows(rows, excel = false) {
        const columns = CHARACTER_COLUMNS.map(([source]) => rows[0].indexOf(source));
        const audienceColumn = rows[0].indexOf('Audience');
        return [
            CHARACTER_COLUMNS.map(([source, , label = source]) => label),
            ...rows.slice(1).map(row => columns.map((column, index) => {
                const audience = row[audienceColumn];
                return CHARACTER_COLUMNS[index][0] === 'Sort' && (excel || audience)
                    ? exportSortLabel(row[column], audience)
                    : row[column];
            }))
        ];
    }

    function makeCSV(rows) {
        const quoteCell = value => {
            let text = String(value ?? '');
            // Keep card text from being interpreted as an Excel formula.
            if (typeof value === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)) {
                text = "'" + text;
            }
            return /[;"\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
        };
        const [headers, ...characters] = displayCharacterRows(rows);
        const rawTextColumn = rows[0].indexOf('Raw Text');
        const csvRows = [
            [...headers, 'Raw Text'],
            ...characters.map((row, index) => {
                const rawText = rows[index + 1][rawTextColumn];
                return [...row, rawText?.replace(/\s*[\r\n]+\s*/g, ' ')];
            })
        ];
        return '\uFEFF' + csvRows.map(row => row.map(quoteCell).join(';')).join('\r\n') + '\r\n';
    }

    function homeTabLabel() {
        if (location.pathname !== '/') return '';
        return clean(document.querySelector('.jn-filter-bar [role="tab"][aria-selected="true"]')?.textContent)
            .toLowerCase();
    }

    function currentAudience() {
        const checked = document.querySelector('input[name="following-favorites-filter"]:checked');
        const label = location.pathname === '/' ? homeTabLabel() :
            clean(checked?.closest('label')?.textContent).toLowerCase();
        if (label === 'following') return 'following';
        if (label === 'favorites' || label === 'favourites') return 'favorites';
        return null;
    }

    function currentSort(url) {
        const explicitSort = url.searchParams.get('sort');
        if (explicitSort) return explicitSort;

        const labels = {
            popular: 'popular',
            latest: 'latest',
            trending: 'trending',
            'trending 24h': 'trending24',
            relevance: 'relevance',
            'hidden gems': 'Hidden Gems'
        };
        const homeLabel = homeTabLabel();
        if (Object.hasOwn(labels, homeLabel)) return labels[homeLabel];
        const values = [...document.querySelectorAll('.react-select__single-value')]
            .filter(visible)
            .map(control => clean(control.textContent).toLowerCase())
            .filter(label => Object.hasOwn(labels, label))
            .map(label => labels[label]);
        const distinct = new Set(values);
        return distinct.size === 1 ? values[0] : null;
    }

    function exportSortLabel(sort, audience) {
        const key = sort?.trim().toLowerCase().replace(/[\s_-]+/g, '');
        const labels = {
            popular: 'All time', latest: 'Newest', trending: 'Weekly',
            trending24: 'Trending24H', trending24h: 'Trending24H', relevance: 'Relevance'
        };
        const sortLabel = Object.hasOwn(labels, key) ? labels[key] : sort;
        const prefix = audience === 'following' ? 'Following' : audience === 'favorites' ? 'Favourite' : '';
        return prefix && sortLabel ? `${prefix}/${sortLabel}` : prefix || sortLabel;
    }

    function addDuplicatesSheet(book, rows) {
        const [headers, ...characters] = rows;
        const column = name => headers.indexOf(name);
        const fields = ['Rank', 'Character', 'Active Filters', 'Sort', 'Page', 'Character ID'];
        const fieldColumns = fields.map(column);
        const idColumn = column('Character ID');
        const audienceColumn = column('Audience');
        const occurrences = new Map();
        characters.forEach((row, index) => {
            const id = row[idColumn];
            if (!id) return;
            if (!occurrences.has(id)) occurrences.set(id, []);
            occurrences.get(id).push({
                values: fieldColumns.map((column, field) =>
                    fields[field] === 'Sort' ? exportSortLabel(row[column], row[audienceColumn]) : row[column]
                ),
                sourceRow: index + 2
            });
        });

        const duplicates = [...occurrences.values()].filter(group => group.length > 1).flat();
        if (!duplicates.length) return;

        const sheet = XLSX.utils.aoa_to_sheet([
            ['Rank (Characters)', 'Character Name', 'Active Filters', 'Sorting by', 'Collected Page', 'Character ID'],
            ...duplicates.map(entry => entry.values)
        ]);
        sheet['!autofilter'] = { ref: sheet['!ref'] };
        sheet['!cols'] = [20, 36.125, 15.875, 19.5, 17.5, 36.125].map(width => ({ width }));
        sheet['!rows'] = Array.from({ length: duplicates.length + 1 }, () => ({ hpt: 15.75 }));
        duplicates.forEach((entry, index) => {
            sheet[`A${index + 2}`].l = { Target: `#Characters!B${entry.sourceRow}` };
        });
        XLSX.utils.book_append_sheet(book, sheet, 'Duplicates');
    }

    function excelTagColumns(tags) {
        const builtIn = [], custom = [], event = [];
        for (const tag of tags ? tags.split(' | ') : []) {
            if (EVENT_TAGS.has(tag.toLowerCase()) ||
                (!tag.startsWith('#') && filterLabelKey(tag) === 'music mania')) event.push(tag);
            else if (tag.startsWith('#')) custom.push(tag);
            else builtIn.push(tag);
        }
        return [builtIn, custom, event].map(group => group.join(' | '));
    }

    function excelCharacters(rows) {
        const data = displayCharacterRows(rows, true);
        const tagColumn = data[0].indexOf('Tags');
        data[0].splice(tagColumn, 1, 'Build In Tags', 'Custom Tags', 'Event Tags');
        for (const row of data.slice(1)) row.splice(tagColumn, 1, ...excelTagColumns(row[tagColumn]));
        const characters = XLSX.utils.aoa_to_sheet(data);
        characters['!autofilter'] = { ref: characters['!ref'] };
        const widths = CHARACTER_COLUMNS.map(([, width]) => width);
        widths.splice(tagColumn, 1, 50, 50, 25);
        characters['!cols'] = widths.map(width => ({ width }));
        characters['!rows'] = data.map(() => ({ hpt: 15.75 }));
        const urlColumn = data[0].indexOf('Character URL');
        const messagesColumn = data[0].indexOf('Messages');
        data.slice(1).forEach((row, index) => {
            const messages = characters[XLSX.utils.encode_cell({ r: index + 1, c: messagesColumn })];
            if (messages?.t === 'n') messages.z = '#,##0';
            const target = row[urlColumn];
            if (/^https?:\/\//i.test(target ?? '')) {
                const address = XLSX.utils.encode_cell({ r: index + 1, c: urlColumn });
                characters[address].l = { Target: target };
            }
        });
        return characters;
    }

    function excelLocalDate(isoDate) {
        const date = new Date(isoDate);
        const pad = number => String(number).padStart(2, '0');
        return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} | ` +
            `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    }

    function styleExcel(book) {
        // SheetJS CE writes number formats. Add header and alignment styles to the generated XML.
        const { CFB } = XLSX;
        const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
        const archive = CFB.read(new Uint8Array(bytes), { type: 'array' });
        const decoder = new TextDecoder();
        const encoder = new TextEncoder();
        const read = path => decoder.decode(CFB.find(archive, path).content);
        const write = (path, xml) => CFB.utils.cfb_add(archive, path, encoder.encode(xml));
        const stylePath = '/xl/styles.xml';
        let styles = read(stylePath);
        let boldFont;
        styles = styles.replace(/<fonts count="(\d+)">([\s\S]*?)<\/fonts>/, (_, count, content) => {
            boldFont = Number(count);
            const bodyFont = content.replace(/(<font>[\s\S]*?<sz val=")\d+(?:\.\d+)?"/,
                (_, prefix) => `${prefix}12"`);
            return `<fonts count="${boldFont + 3}">${bodyFont}` +
                '<font><b/><sz val="11"/><name val="Calibri"/></font>' +
                '<font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font>' +
                '<font><b/><sz val="12"/><name val="Calibri"/></font></fonts>';
        });
        const formats = styles.match(/<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/);
        if (boldFont === undefined || !formats) throw new Error('Unexpected Excel stylesheet');
        const baseStyles = formats[2].match(/<xf\b[^>]*(?:\/>|>[\s\S]*?<\/xf>)/g);
        const added = new Map();
        const layouts = {
            Characters: { headers: [1], centered: ['A', 'B', 'D', 'G', 'H', 'I', 'J', 'L', 'M', 'N'] },
            Duplicates: { headers: [1], centered: ['A', 'D', 'E'] },
            'Tag Statistics': { headers: [1], centered: ['B', 'C'] },
            Summary: { headers: [1, 2, 8], centered: ['A', 'B'] },
            'Raw Text (you can ignore this)': { headers: [1], centered: ['A'] }
        };
        for (const [index, name] of book.SheetNames.entries()) {
            if (!Object.hasOwn(layouts, name)) continue;
            const { headers, centered } = layouts[name];
            const path = `/xl/worksheets/sheet${index + 1}.xml`;
            const xml = read(path).replace(/<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)>/g,
                (cell, attrs, col, row) => {
                    const header = headers.includes(Number(row));
                    const link = name === 'Duplicates' && col === 'A' && Number(row) > 1;
                    if (!header && !link && !centered.includes(col)) return cell;
                    const styleIndex = Number(attrs.match(/\bs="(\d+)"/)?.[1] ?? 0);
                    const numFmt = baseStyles?.[styleIndex]?.match(/\bnumFmtId="(\d+)"/)?.[1] ?? '0';
                    const fontId = link ? boldFont + 1 : header ? boldFont + (name === 'Duplicates' ? 2 : 0) : 0;
                    const key = `${fontId}:${numFmt}`;
                    if (!added.has(key)) {
                        const xf = `<xf numFmtId="${numFmt}" fontId="${fontId}" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>`;
                        added.set(key, { index: Number(formats[1]) + added.size, xf });
                    }
                    return `<c${attrs.replace(/\s+s="\d+"/, '')} s="${added.get(key).index}">`;
                });
            write(path, xml);
        }
        styles = styles.replace(formats[0], `<cellXfs count="${Number(formats[1]) + added.size}">` +
            formats[2] + [...added.values()].map(style => style.xf).join('') + '</cellXfs>');
        write(stylePath, styles);
        return new Uint8Array(CFB.write(archive, { fileType: 'zip', type: 'buffer', compression: true }));
    }

    function makeExcel(rows, output) {
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, excelCharacters(rows), 'Characters');
        addDuplicatesSheet(book, rows);

        const tags = new Map();
        for (const page of output.pages) {
            for (const card of page.characters) {
                for (const tag of card.tagCandidates) {
                    if (isClassification(tag)) continue;
                    const key = tag.trim().toLowerCase();
                    if (!key) continue;
                    if (!tags.has(key)) tags.set(key, { name: tag, ids: new Set() });
                    tags.get(key).ids.add(card.id);
                }
            }
        }
        const tagRows = [...tags.values()].sort((a, b) =>
            Number(a.name.startsWith('#')) - Number(b.name.startsWith('#')) ||
            b.ids.size - a.ids.size || a.name.localeCompare(b.name)
        ).map(tag => [tag.name, tag.ids.size, tag.ids.size / output.totalUniqueCharacters]);
        const sheets = {
            'Tag Statistics': [['Tag', 'Characters', 'Percent of total saved'], ...tagRows],
            Summary: [['JanitorAI - Trending Characters Exporter by @Kuczyba'],
                ['Field', 'Value'], ['Script Version', output.version],
                ['Exported At', excelLocalDate(output.exportedAt)], [], [], [],
                ['Metric', 'Value'], ['Saved Pages', output.totalPages],
                ['All Characters', rows.length - 1], ['Unique characters', output.totalUniqueCharacters],
                ['Duplicates', rows.length - 1 - output.totalUniqueCharacters]],
            'Raw Text (you can ignore this)': [['Rank', 'Character', 'Raw Text'], ...rows.slice(1).map(row =>
                ['Rank', 'Character', 'Raw Text'].map(name => row[rows[0].indexOf(name)])
            )]
        };
        for (const [name, data] of Object.entries(sheets)) {
            const sheet = XLSX.utils.aoa_to_sheet(data);
            const widths = {
                'Tag Statistics': [21.5, 12.5, 21.5],
                Summary: [24.875, 26],
                'Raw Text (you can ignore this)': [9.125, 42.25, 100]
            };
            sheet['!cols'] = widths[name].map(width => ({ width }));
            sheet['!rows'] = data.map(row => row.length ? { hpt: 15.75 } : undefined);
            if (name === 'Summary') {
                sheet['!merges'] = [XLSX.utils.decode_range('A1:B1')];
            }
            if (name === 'Tag Statistics') {
                sheet['!autofilter'] = { ref: sheet['!ref'] };
                tagRows.forEach((_, index) => {
                    sheet[XLSX.utils.encode_cell({ r: index + 1, c: 2 })].z = '0.00%';
                });
            }
            XLSX.utils.book_append_sheet(book, sheet, name);
        }
        return styleExcel(book);
    }

    function download(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    function exportFiles(formats, note = '') {
        if (!isAllowedPage()) return;

        const pages = load();

        if (!pages.length) {
            setStatus('Nothing to export.', '#ff7878');
            return;
        }

        const output = {
            exporter: 'Kuczyba JanitorAI Trending Exporter',
            version: VERSION,
            exportedAt: new Date().toISOString(),
            totalPages: pages.length,
            totalUniqueCharacters: uniqueCount(pages),
            pages: pages.map(({ fingerprint, ...page }) => ({
                ...page,
                characters: page.characters.map(card => ({
                    ...card,
                    ...cardMetrics(card),
                    tagCandidates: cleanTags(card.tagCandidates)
                }))
            }))
        };

        const date = new Date();
        const timestamp =
            date.getFullYear() + '-' +
            String(date.getMonth() + 1).padStart(2, '0') + '-' +
            String(date.getDate()).padStart(2, '0') + '_' +
            String(date.getHours()).padStart(2, '0') + '-' +
            String(date.getMinutes()).padStart(2, '0') + '-' +
            String(date.getSeconds()).padStart(2, '0');

        const rows = formats.some(format => format !== 'json') ? characterRows(output.pages) : [];
        const exporters = {
            xlsx: () => new Blob([makeExcel(rows, output)], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            }),
            csv: () => new Blob([makeCSV(rows)], { type: 'text/csv;charset=utf-8' }),
            json: () => new Blob([JSON.stringify(output, null, 2)], {
                type: 'application/json;charset=utf-8'
            })
        };
        const requested = [];
        const failed = [];
        for (const format of formats) {
            try {
                download(exporters[format](), `JanitorAI_Trending_${VERSION}_${timestamp}.${format}`);
                requested.push(format.toUpperCase());
            } catch (error) {
                failed.push(format.toUpperCase());
                console.error('JanitorAI export failed:', format, error);
            }
        }

        setStatus(
            [
                note,
                requested.length ? `Export requested: ${requested.join(', ')}.` : '',
                failed.length ? `Export failed: ${failed.join(', ')}.` : ''
            ].filter(Boolean).join(' '),
            failed.length ? '#ff7878' : '#88e0aa'
        );
    }

    function currentPageNumber() {
        const current = document.querySelector('[aria-current="page"]');
        const label = current?.getAttribute('aria-label') || current?.textContent || '';
        const markedPage = label.match(/\b\d+\b/);
        const urlPage = new URL(location.href).searchParams.get('page');
        return Number(markedPage?.[0] || urlPage) || null;
    }

    function paginationControl(pageNumber, targetPage) {
        const controls = [...document.querySelectorAll('a[href], button, [role="button"]')];
        const available = control => visible(control) && (!control.target || control.target === '_self') &&
            !control.closest('[disabled], [aria-disabled="true"], [inert]');
        const first = targetPage === 1;
        const labelPattern = first ? /^(first page|go to first page)$/i : /^(next page|go to next page)$/i;
        const named = controls.find(control => available(control) && (
            control.relList?.contains(first ? 'first' : 'next') ||
            labelPattern.test(clean(control.getAttribute('aria-label') || control.title))
        ));
        if (named) return named;

        const currentLabel = String(pageNumber);
        const targetLabel = String(targetPage);
        return controls.find(control => {
            if (!available(control) || clean(control.textContent) !== targetLabel) return false;
            const group = control.parentElement?.parentElement;
            return group && [...group.querySelectorAll('a, button, [aria-current], [role="button"], span')]
                .some(peer => clean(peer.textContent) === currentLabel);
        });
    }

    function searchContext() {
        const url = new URL(location.href);
        url.searchParams.delete('page');
        url.searchParams.sort();
        return JSON.stringify([url.pathname.replace(/\/$/, ''), url.search, currentAudience(), homeTabLabel()]);
    }

    function visibleCardSignature() {
        const root = collectionRoot();
        if (!root) return '';
        const promos = homePromoCards();
        return [...new Set([...root.querySelectorAll('a[href]')]
            .filter(visible)
            .filter(anchor => !promos.some(promo => promo.contains(anchor)))
            .map(characterLink)
            .filter(Boolean)
            .map(link => link.id))].sort().join('|');
    }

    async function waitForPage(previous, run, expectedPage) {
        let candidate = '';
        let stableSince = 0;
        const deadline = Date.now() + 12000;
        while (!run.stopped && isAllowedPage() && searchContext() === run.context && Date.now() < deadline) {
            const signature = visibleCardSignature();
            if (signature !== candidate) {
                candidate = signature;
                stableSince = Date.now();
            }
            const page = expectedPage ? currentPageNumber() : null;
            if ((!page || page === expectedPage) && candidate && candidate !== previous && Date.now() - stableSince >= 500) {
                const characters = readPage();
                if (characters.map(card => card.id).sort().join('|') === candidate) return characters;
            }
            await new Promise(resolve => setTimeout(resolve, 200));
        }
        return [];
    }

    function setRunControls(running) {
        for (const id of ['auto-collect', 'export', 'collect', 'clear', 'page-count', 'custom-count', 'start-first', ...FORMATS]) {
            $(id).disabled = running;
        }
        $('stop').hidden = !running;
    }

    function exportSavedData() {
        if (activeRun || !isAllowedPage()) return;

        const formats = selectedFormats();
        if (!formats.length) {
            setStatus('Choose at least one export format.', '#ff7878');
            return;
        }
        exportFiles(formats);
    }

    async function collectAndExport() {
        if (activeRun || !isAllowedPage()) return;

        const formats = selectedFormats();
        const option = $('page-count').value;
        const count = Number(option === 'custom' ? $('custom-count').value : option);
        if (!Number.isSafeInteger(count) || count < 1) {
            setStatus('Enter a whole number of pages greater than zero.', '#ff7878');
            return;
        }
        if (!formats.length) {
            setStatus('Choose at least one export format.', '#ff7878');
            return;
        }

        const savedPages = load();
        if (savedPages.length && !confirm(
            `Already saved: ${uniqueCount(savedPages)} unique characters across ${savedPages.length} pages.\n\n` +
            'Collect more pages and export them together with the saved data?'
        )) return;

        const run = { stopped: false, context: searchContext() };
        activeRun = run;
        setRunControls(true);
        const progress = $('progress');
        progress.hidden = false;
        progress.max = count;
        progress.value = 0;
        const seen = new Set();
        let pageNumber = currentPageNumber() || 1;
        let note = '';

        try {
            let characters;
            if ($('start-first').checked && pageNumber !== 1) {
                const first = paginationControl(pageNumber, 1);
                if (!first) {
                    setStatus('Could not find page 1. No pages were collected.', '#ff7878');
                    return;
                }
                const previous = visibleCardSignature();
                setStatus('Waiting for page 1…');
                first.click();
                characters = await waitForPage(previous, run, 1);
                if (!characters.length) {
                    setStatus(run.stopped ? 'Stopped before collecting any pages.' :
                        'Page 1 did not load. No pages were collected.', '#ff7878');
                    return;
                }
                pageNumber = 1;
            } else {
                characters = readPage();
            }
            while (characters.length && !run.stopped && isAllowedPage()) {
                const signature = characters.map(card => card.id).sort().join('|');
                if (seen.has(signature)) {
                    note = 'Stopped at repeated results.';
                    break;
                }
                seen.add(signature);
                collect(characters, currentPageNumber() || pageNumber);
                progress.value = seen.size;
                if (seen.size >= count) break;

                const next = paginationControl(pageNumber, pageNumber + 1);
                if (!next) {
                    note = 'No next page found.';
                    break;
                }
                pageNumber++;
                setStatus(`Collected ${seen.size}/${count} pages. Waiting for the next page…`);
                next.click();
                characters = await waitForPage(signature, run);
                if (!characters.length) note = 'No new results loaded.';
            }
            if (!isAllowedPage() || searchContext() !== run.context) {
                setStatus('Search changed. Collected pages were kept.');
                return;
            }
            if (run.stopped) note = 'Stopped by user.';
            if (!seen.size && !note) note = 'No character cards detected.';
            exportFiles(formats, note);
        } catch (error) {
            console.error('JanitorAI collection failed:', error);
            setStatus('Collection interrupted. Saved pages are available to export.', '#ff7878');
        } finally {
            activeRun = undefined;
            setRunControls(false);
        }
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
                display: flex;
                flex-direction: column;
                width: 265px;
                max-width: calc(100vw - 48px);
                max-height: calc(100dvh - 48px);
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
                overflow-y: auto;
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

            #export, #auto-collect {
                background: #266047;
            }

            .formats {
                border: 1px solid #48404b;
                border-radius: 6px;
                margin: 0 0 8px;
                padding: 6px 8px 8px;
            }

            .formats label {
                display: inline-flex;
                align-items: center;
                margin-right: 5px;
            }

            .page-options {
                display: flex;
                align-items: center;
                flex-wrap: wrap;
                gap: 6px;
                margin-bottom: 8px;
            }

            .page-options select, .page-options input {
                color: inherit;
                background: #211d25;
                border: 1px solid #48404b;
                border-radius: 4px;
                padding: 4px;
            }

            #custom-count { width: 68px; }
            .start-option { display: block; margin-bottom: 8px; }
            #progress { width: 100%; margin-bottom: 8px; accent-color: #88e0aa; }
            button:disabled { opacity: .55; cursor: default; }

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
                <button id="toggle" type="button" aria-controls="body" aria-expanded="true" aria-label="Collapse exporter">−</button>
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

                <div class="page-options">
                    <label for="page-count">Pages to collect</label>
                    <select id="page-count">
                        ${PAGE_PRESETS.map(value => `<option value="${value}">${value}</option>`).join('')}
                        <option value="custom">Custom</option>
                    </select>
                    <input id="custom-count" type="number" min="1" step="1" value="5" aria-label="Custom page count" hidden>
                </div>

                <label class="start-option"><input id="start-first" type="checkbox"> Start from page 1</label>

                <fieldset class="formats">
                    <legend>Export formats</legend>
                    <label><input id="xlsx" type="checkbox" checked> Excel</label>
                    <label><input id="csv" type="checkbox"> CSV</label>
                    <label><input id="json" type="checkbox"> JSON</label>
                </fieldset>

                <button class="action" id="auto-collect">
                    ↓ Auto Collect &amp; Export
                </button>
                <progress id="progress" value="0" aria-label="Pages collected" hidden></progress>
                <button class="action" id="stop" type="button" hidden>Stop &amp; Export</button>

                <button class="action" id="collect">
                    + Collect Current Page
                </button>

                <button class="action" id="export">
                    ↓ Export Saved Data
                </button>

                <button class="action" id="clear">
                    Clear Data
                </button>

                <div id="status" role="status">Ready to collect.</div>
                <div class="version">Kuczyba · v${VERSION}</div>
            </div>
        </div>
    `;

    const $ = id => shadow.getElementById(id);

    function selectedFormats() {
        return FORMATS.filter(format => $(format).checked);
    }

    function setCollapsed(collapsed) {
        $('body').hidden = collapsed;
        const toggle = $('toggle');
        toggle.textContent = collapsed ? '+' : '−';
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Expand exporter' : 'Collapse exporter');
    }

    function setStatus(message, color = '#aaa') {
        $('status').textContent = message;
        $('status').style.color = color;
    }

    function updateCounters() {
        const pages = load();

        $('pages').textContent = pages.length;
        $('characters').textContent = uniqueCount(pages);
    }

    $('collect').addEventListener('click', () => collect());
    $('export').addEventListener('click', exportSavedData);
    $('auto-collect').addEventListener('click', collectAndExport);
    $('stop').addEventListener('click', () => {
        if (activeRun) activeRun.stopped = true;
    });

    function savePageOptions() {
        $('custom-count').hidden = $('page-count').value !== 'custom';
        GM_setValue(PAGE_COUNT_KEY, {
            option: $('page-count').value,
            custom: $('custom-count').value,
            startFirst: $('start-first').checked
        });
    }

    $('page-count').addEventListener('change', savePageOptions);
    $('custom-count').addEventListener('input', savePageOptions);
    $('start-first').addEventListener('change', savePageOptions);

    $('clear').addEventListener('click', () => {
        if (!isAllowedPage() || !confirm('Clear all collected character data?')) {
            return;
        }

        save([]);
        updateCounters();
        setStatus('All collected data cleared.');
    });

    $('toggle').addEventListener('click', () => {
        const collapsed = !$('body').hidden;
        setCollapsed(collapsed);
        GM_setValue(COLLAPSED_KEY, collapsed);
    });

    for (const format of FORMATS) {
        $(format).addEventListener('change', () => GM_setValue(FORMATS_KEY, selectedFormats()));
    }

    function syncPanel() {
        if (!isAllowedPage()) {
            host.remove();
            return;
        }

        if (!host.isConnected && document.body) {
            const savedFormats = GM_getValue(FORMATS_KEY, ['xlsx']);
            for (const format of FORMATS) {
                $(format).checked = Array.isArray(savedFormats)
                    ? savedFormats.includes(format)
                    : format === 'xlsx';
            }
            setCollapsed(GM_getValue(COLLAPSED_KEY, false) === true);
            const pageOptions = GM_getValue(PAGE_COUNT_KEY, {});
            const option = pageOptions?.option;
            $('page-count').value = [...PAGE_PRESETS, 'custom'].includes(option) ? option : '5';
            $('custom-count').value = pageOptions?.custom ?? '5';
            $('custom-count').hidden = $('page-count').value !== 'custom';
            $('start-first').checked = pageOptions?.startFirst === true;
            document.body.appendChild(host);
            updateCounters();
        }
    }

    // Stay active on this origin to handle navigation from blocked pages.
    if (window.onurlchange === null) {
        window.addEventListener('urlchange', syncPanel);
    } else {
        window.setInterval(syncPanel, 250);
    }

    window.addEventListener('pageshow', syncPanel);
    syncPanel();
})();
