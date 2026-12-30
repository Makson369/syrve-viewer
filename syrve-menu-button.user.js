// ==UserScript==
// @name         Choice Admin → Syrve Menu
// @namespace    http://tampermonkey.net/
// @version      1.1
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

    const ICON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M10 5H6C4.9 5 4 5.9 4 7V18C4 19.1 4.9 20 6 20H17C18.1 20 19 19.1 19 18V14M14 4H20V10M20 4L11 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>';

    // Копія рідної кнопки адмінки («Menu», «Areas»…): ті самі класи, тож вигляд і наведення 1:1
    function nativeButton(block) {
        const sample = block.querySelector('[class*="ButtonsRow-"] button[class*="Button_module_button"]');
        const b = sample?.cloneNode(true);
        const label = b?.querySelector('[class*="Button_module_label"]');
        if (!label) return null;
        label.textContent = 'Syrve Menu';
        const icon = b.querySelector('svg');
        if (icon) icon.outerHTML = ICON;
        b.disabled = false;
        b.removeAttribute('id');
        return b;
    }

    // Запасний вигляд, якщо розмітка кнопок в адмінці зміниться
    function plainButton() {
        const b = document.createElement('button');
        b.textContent = 'Syrve Menu ↗';
        b.style.cssText = 'padding:14px 18px;border:2px solid #e5e6e8;border-radius:10px;background:#fff;color:#222;font:600 16px/1.4 Inter,sans-serif;cursor:pointer;white-space:nowrap;';
        return b;
    }

    function makeButton(block, row) {
        const wrap = document.createElement('div');
        wrap.className = row.querySelector('[class*="Col6-"]')?.className || ''; // відступи колонки, як у сусідніх полів
        wrap.setAttribute('data-syrve-menu', '1');
        wrap.style.cssText = 'display:flex;align-items:flex-end;';
        const b = nativeButton(block) || plainButton();
        b.type = 'button';
        b.title = 'Відкрити Syrve Menu з ключем цього закладу';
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
            const row = findRow(block.el, input);
            if (row) row.appendChild(makeButton(block.el, row));
        });
    }

    scan();
    setInterval(scan, 1000); // адмінка — SPA: блок з'являється і перемальовується без перезавантаження
})();
