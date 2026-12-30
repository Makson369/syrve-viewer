// ==UserScript==
// @name         Choice Admin → Syrve Menu
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  Кнопка в налаштуваннях POS (provider Syrve): відкриває Syrve Menu з уже вписаним ключем закладу.
// @author       Dolonin
// @match        *://*/admin*
// @match        https://syrve-viewer-production.up.railway.app/*
// @updateURL    https://raw.githubusercontent.com/Makson369/syrve-viewer/main/syrve-menu-button.user.js
// @downloadURL  https://raw.githubusercontent.com/Makson369/syrve-viewer/main/syrve-menu-button.user.js
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_openInTab
// @run-at       document-end
// ==/UserScript==

/*
 * Ключ не потрапляє в URL: скрипт кладе його у сховище Tampermonkey під випадковим кодом,
 * вкладка сайту забирає його за цим кодом і одразу видаляє. Невикористаний ключ діє до 1 хвилини.
 */
(function () {
    'use strict';

    const VIEWER = 'https://syrve-viewer-production.up.railway.app';
    const ADMIN_PATH = '/admin/features/pos';
    const STORE = 'syrveHandoff';
    const TTL = 60 * 1000;

    // ---------- сторона сайту: вписати ключ і отримати організації ----------
    if (location.origin === VIEWER) {
        const code = (location.hash.match(/^#handoff=([\w-]+)$/) || [])[1];
        if (!code) return;
        history.replaceState(null, '', location.pathname);
        const data = GM_getValue(STORE, null);
        GM_deleteValue(STORE);
        if (!data || data.code !== code || Date.now() - data.ts > TTL) return;
        // Auth code з адмінки — це apiLogin, тобто вхід V1 (навіть якщо минулого разу на сайті був обраний V2)
        document.querySelector('#authSeg button[data-mode="v1"]')?.click();
        document.getElementById('apiLogin').value = data.key;
        document.getElementById('loginForm').requestSubmit();
        return;
    }

    // ---------- сторона адмінки: кнопка ----------
    // Блок інтеграції: найближчий предок поля authCode, у якому є й вибір провайдера
    function findBlock(input) {
        for (let el = input.parentElement; el && el !== document.body; el = el.parentElement) {
            const provider = el.querySelector('[class*="Select_module_valueText"]');
            if (provider) return { el, provider: provider.textContent.trim().toLowerCase() };
        }
        return null;
    }

    // Рядок «Use plugin»: перший рядок із перемикачем після поля authCode (не залежить від мови адмінки)
    function findRow(block, input) {
        const toggle = [...block.querySelectorAll('[class*="ToggleControl_module_root"]')]
            .find((t) => input.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING);
        return (toggle || input).closest('[class*="Row-"]');
    }

    function openViewer(block) {
        // Ключ читаємо в момент кліку: поле могли змінити після появи кнопки
        const key = (block.querySelector('input[name="authCode"]')?.value || '').trim();
        if (!key) return alert('Поле «Auth code» порожнє: немає ключа, з яким відкрити Syrve Menu.');
        const code = crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint32Array(4))].map((n) => n.toString(16)).join('-');
        GM_setValue(STORE, { key, code, ts: Date.now() });
        setTimeout(() => { const d = GM_getValue(STORE, null); if (d && d.code === code) GM_deleteValue(STORE); }, TTL);
        GM_openInTab(`${VIEWER}/#handoff=${code}`, { active: true, setParent: true });
    }

    function makeButton(block) {
        const wrap = document.createElement('div');
        wrap.setAttribute('data-syrve-menu', '1');
        wrap.style.cssText = 'display:flex;align-items:center;';
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = 'Syrve Menu ↗';
        b.title = 'Відкрити Syrve Menu з ключем цього закладу';
        b.style.cssText = 'padding:9px 18px;border:0;border-radius:999px;background:#FF5A2B;color:#fff;font:600 14px/1.4 sans-serif;cursor:pointer;white-space:nowrap;';
        b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openViewer(block); });
        wrap.appendChild(b);
        return wrap;
    }

    function scan() {
        if (!location.pathname.startsWith(ADMIN_PATH)) return;
        document.querySelectorAll('input[name="authCode"]').forEach((input) => {
            const block = findBlock(input);
            if (!block) return;
            const existing = block.el.querySelector('[data-syrve-menu]');
            if (block.provider !== 'syrve') { existing?.remove(); return; } // обрали іншу POS-систему
            if (existing) return;
            findRow(block.el, input)?.appendChild(makeButton(block.el));
        });
    }

    scan();
    setInterval(scan, 1000); // адмінка — SPA: блок з'являється і перемальовується без перезавантаження
})();
