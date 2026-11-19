// SKRIPTIT/cookie-consent.js
// Yhteinen evästebanneri + suostumuksenhallinta (sama tiedosto iivarikortesoja.media- ja satakuntavalokuvaus.com-sivuilla).
//
// TOIMINTA:
//  - Seurantaskriptejä (Google Analytics, Microsoft Clarity) EI ladata ennen kuin käyttäjä painaa HYVÄKSY.
//  - HYLKÄÄ tallentaa kiellon -> seurantaa ei ladata koskaan (myöskään myöhemmillä käynneillä).
//  - Jos aiemmin hyväksytty valinta muutetaan hylätyksi (footerin "Evästeasetukset"-linkki),
//    analytiikkaevästeet poistetaan ja sivu ladataan uudelleen ilman seurantaa.
//
// SIVUKOHTAISET ASETUKSET skriptitagin data-attribuuteilla, esim.:
//   <script src="SKRIPTIT/cookie-consent.js" data-ga="G-XXXX" data-clarity="abc123,def456" defer></script>
//   data-ga = GA4-mittaustunnus (tyhjä = ei Google Analyticsia)
//   data-clarity = Clarity-projektitunnus(t) pilkulla erotettuna (tyhjä = ei Claritya)

(function () {
    'use strict';

    var STORAGE_KEY = 'cookiesAccepted'; // 'true' = hyväksytty, 'false' = hylätty (sama avain kuin vanhassa versiossa)
    var SHOW_DELAY_MS = 5000;            // banneri näkyy 5 s viiveellä (sama kuin ennen)

    var thisScript = document.currentScript;
    function attr(name) {
        return thisScript && thisScript.hasAttribute(name) ? (thisScript.getAttribute(name) || '').trim() : '';
    }
    var GA_ID = attr('data-ga');
    var CLARITY_IDS = attr('data-clarity').split(',').map(function (s) { return s.trim(); }).filter(Boolean);

    // Seuranta ladataan VAIN tuotantodomaineilla (whitelist). Lokaali testaus (localhost, 127.0.0.1,
    // file://), Cloudflare-tunnelit (*.trycloudflare.com) ja github.io eivät lähetä mitään GA:han/Clarityyn.
    // Banneri näkyy silti normaalisti, jotta sen toimintaa voi testata.
    var PRODUCTION_HOSTS = [
        'iivarikortesoja.media', 'www.iivarikortesoja.media',
        'satakuntavalokuvaus.com', 'www.satakuntavalokuvaus.com'
    ];
    var IS_PRODUCTION = location.protocol === 'https:' &&
        PRODUCTION_HOSTS.indexOf((location.hostname || '').toLowerCase()) !== -1;

    var isEn = (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0;
    var TEXT = isEn ? {
        body: 'We use analytics cookies (Google Analytics, Microsoft Clarity) to improve the site only if you accept them.',
        reject: 'DECLINE', accept: 'ACCEPT', settings: 'Cookie settings', label: 'Cookie consent'
    } : {
        body: 'Käytämme analytiikkaevästeitä (Google Analytics, Microsoft Clarity) sivuston kehittämiseen vain, jos hyväksyt ne.',
        reject: 'HYLKÄÄ', accept: 'HYVÄKSY', settings: 'Evästeasetukset', label: 'Evästeasetukset'
    };

    // ---- Tallennettu valinta ----
    function getConsent() {
        try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
    }
    function setConsent(v) {
        try { localStorage.setItem(STORAGE_KEY, v); } catch (e) {}
    }

    // ---- Seurannan lataus (vain suostumuksella) ----
    var trackersLoaded = false;

    function loadGA() {
        if (!GA_ID) return;
        window['ga-disable-' + GA_ID] = false;
        window.dataLayer = window.dataLayer || [];
        window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
        window.gtag('consent', 'default', {
            analytics_storage: 'granted',
            ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'
        });
        window.gtag('js', new Date());
        window.gtag('config', GA_ID, { anonymize_ip: true });
        var s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
        document.head.appendChild(s);
    }

    function loadClarity() {
        if (!CLARITY_IDS.length) return;
        window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
        CLARITY_IDS.forEach(function (id) {
            var s = document.createElement('script');
            s.async = true;
            s.src = 'https://www.clarity.ms/tag/' + encodeURIComponent(id);
            document.head.appendChild(s);
        });
        // Clarityn suostumus-API: kerrotaan että käyttäjä on hyväksynyt evästeet
        window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
        window.clarity('consent');
    }

    function loadTrackers() {
        if (trackersLoaded) return;
        if (!IS_PRODUCTION) {
            if (window.console) console.info('[cookie-consent] Testiympäristö (' + (location.hostname || location.protocol) + '): seurantaa ei ladata.');
            return;
        }
        trackersLoaded = true;
        loadGA();
        loadClarity();
    }

    // ---- Seurannan pysäytys + evästeiden poisto ----
    var TRACKING_COOKIE = /^(_ga|_ga_.*|_gid|_gat.*|_gcl_.*|_clck|_clsk|_cltk|CLID|MUID|ANONCHK|SM|MR)$/;

    function deleteTrackingCookies() {
        var host = location.hostname;
        var parts = host.split('.');
        var domains = ['', host, '.' + host];
        for (var i = 1; i < parts.length - 1; i++) {
            var d = parts.slice(i).join('.');
            domains.push(d, '.' + d);
        }
        document.cookie.split(';').forEach(function (c) {
            var name = c.split('=')[0].trim();
            if (!name || !TRACKING_COOKIE.test(name)) return;
            domains.forEach(function (d) {
                document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + (d ? '; domain=' + d : '');
            });
        });
    }

    function stopTrackers() {
        if (GA_ID) window['ga-disable-' + GA_ID] = true;
        if (typeof window.gtag === 'function') {
            window.gtag('consent', 'update', {
                analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'
            });
        }
        if (typeof window.clarity === 'function') {
            try {
                window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
                window.clarity('consent', false);
            } catch (e) {}
        }
        deleteTrackingCookies();
    }

    // ---- Banneri ----
    var BANNER_CSS =
        '#cookie-banner{position:fixed;bottom:0;left:0;right:0;background:#1f1f1f;color:#ddd;padding:18px 20px;display:none;align-items:center;justify-content:center;gap:40px;z-index:9999;border-top:1px solid #333;box-shadow:0 -8px 25px rgba(0,0,0,0.8);font-size:0.96rem;transform:translateY(100%);transition:transform 0.65s cubic-bezier(0.34,1.56,0.64,1)}' +
        '#cookie-banner.show{transform:translateY(0)}' +
        '#cookie-banner p{margin:0;max-width:820px;line-height:1.45}' +
        '#cookie-banner .buttons{display:flex;gap:12px;flex-shrink:0}' +
        '#cookie-banner button{padding:11px 26px;border-radius:50px;font-weight:600;cursor:pointer;transition:all 0.3s ease}' +
        '#cookie-banner .btn-reject{background:transparent;color:#bbb;border:2px solid #555}' +
        '#cookie-banner .btn-reject:hover{background:#333;color:#fff}' +
        '#cookie-banner .btn-accept{background:#4ade80;color:#000;border:none}' +
        '#cookie-banner .btn-accept:hover{background:#5aff90;transform:translateY(-2px)}' +
        '@media(max-width:768px){#cookie-banner{flex-direction:column;text-align:center;gap:15px;padding:20px 15px}#cookie-banner .buttons{width:100%;justify-content:center}}' +
        '.cookie-settings-wrap{flex-basis:100%;width:100%;text-align:center;margin:0.8rem 0 0;font-size:0.8rem;opacity:0.7}' +
        '.cookie-settings-wrap a{color:inherit;text-decoration:underline;cursor:pointer}' +
        '.cookie-settings-wrap a:hover{opacity:1}';

    function ensureCss() {
        if (document.getElementById('cookie-banner-css')) {
            // Sivulla on jo bannerin CSS -> lisätään vain asetuslinkin tyyli
            if (!document.getElementById('cookie-settings-css')) {
                var s2 = document.createElement('style');
                s2.id = 'cookie-settings-css';
                s2.textContent = BANNER_CSS.slice(BANNER_CSS.indexOf('.cookie-settings-wrap'));
                document.head.appendChild(s2);
            }
            return;
        }
        var s = document.createElement('style');
        s.id = 'cookie-banner-css';
        s.textContent = BANNER_CSS;
        document.head.appendChild(s);
    }

    function getBanner() {
        var b = document.getElementById('cookie-banner');
        if (b) return b;
        b = document.createElement('div');
        b.id = 'cookie-banner';
        var p = document.createElement('p');
        p.textContent = TEXT.body;
        var btns = document.createElement('div');
        btns.className = 'buttons';
        var r = document.createElement('button');
        r.className = 'btn-reject'; r.type = 'button'; r.textContent = TEXT.reject;
        r.setAttribute('onclick', 'rejectCookies()');
        var a = document.createElement('button');
        a.className = 'btn-accept'; a.type = 'button'; a.textContent = TEXT.accept;
        a.setAttribute('onclick', 'acceptCookies()');
        btns.appendChild(r); btns.appendChild(a);
        b.appendChild(p); b.appendChild(btns);
        document.body.appendChild(b);
        return b;
    }

    function showBanner() {
        var b = getBanner();
        b.setAttribute('role', 'dialog');
        b.setAttribute('aria-label', TEXT.label);
        b.style.display = 'flex';
        setTimeout(function () { b.classList.add('show'); }, 30);
    }

    function hideBanner() {
        var b = document.getElementById('cookie-banner');
        if (!b) return;
        b.classList.remove('show');
        setTimeout(function () { b.style.display = 'none'; }, 700);
    }

    function addSettingsLink() {
        if (document.querySelector('[data-cookie-settings]')) return;
        var footers = document.getElementsByTagName('footer');
        if (!footers.length) return;
        var wrap = document.createElement('p');
        wrap.className = 'cookie-settings-wrap';
        var a = document.createElement('a');
        a.href = '#';
        a.setAttribute('data-cookie-settings', '');
        a.textContent = TEXT.settings;
        wrap.appendChild(a);
        footers[footers.length - 1].appendChild(wrap);
    }

    // ---- Napit (globaalit, koska bannerin HTML käyttää onclick="acceptCookies()") ----
    window.acceptCookies = function () {
        setConsent('true');
        loadTrackers();
        hideBanner();
    };

    window.rejectCookies = function () {
        var wasLoaded = trackersLoaded;
        setConsent('false');
        stopTrackers();
        hideBanner();
        // Jos seuranta ehti jo käynnistyä tällä sivulla, ladataan sivu uudelleen ilman seurantaa
        if (wasLoaded) setTimeout(function () { location.reload(); }, 750);
    };

    window.openCookieSettings = function () { showBanner(); };

    document.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-cookie-settings]') : null;
        if (!t) return;
        e.preventDefault();
        window.openCookieSettings();
    });

    // ---- Käynnistys ----
    function init() {
        ensureCss();
        addSettingsLink();
        var c = getConsent();
        if (c === 'true') {
            loadTrackers();
        } else if (c === 'false') {
            deleteTrackingCookies(); // varmuuden vuoksi: vanhan version jäljiltä jääneet evästeet pois
        } else {
            setTimeout(function () { if (getConsent() === null) showBanner(); }, SHOW_DELAY_MS);
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
