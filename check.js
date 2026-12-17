#!/usr/bin/env node
/*
 * Kontrola webu COCUMA HI/RES před nasazením.
 *
 * Pustí se:   node check.js
 * Vrátí 0 když je vše v pořádku, 1 když něco neprošlo.
 *
 * Hlídá věci, které už jednou byly rozbité. Každá položka tu je proto,
 * že se reálně stala. ne proto, že by se teoreticky stát mohla.
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PAGES = [
  'index', 'zazitek', 'proc-hires', 'value-based-recruitment',
  'jak-pracujeme', 'kdo-jsme', 'kontakt', 'dekujeme',
];
const url = (p) => 'file://' + path.join(ROOT, p + '.html');

const results = [];
const ok   = (name, detail) => results.push({ stav: 'ok',   name, detail });
const fail = (name, detail) => results.push({ stav: 'CHYBA', name, detail });
const warn = (name, detail) => results.push({ stav: 'pozor', name, detail });

// ---------------------------------------------------------------- bez prohlížeče

function kontrolaSouboru() {
  const html = {};
  for (const p of PAGES) {
    const f = path.join(ROOT, p + '.html');
    if (!fs.existsSync(f)) { fail('soubory', p + '.html chybí'); return html; }
    html[p] = fs.readFileSync(f, 'utf8');
  }

  // odkazy na stránky a obrázky musí existovat
  let rozbite = [];
  for (const [p, s] of Object.entries(html)) {
    for (const m of s.matchAll(/(?:href|src)="((?!https?:|mailto:|tel:|data:|#)[^"]+)"/g)) {
      const cil = m[1].split('?')[0].split('#')[0];
      if (!cil) continue;
      if (!fs.existsSync(path.join(ROOT, cil))) rozbite.push(`${p}: ${cil}`);
    }
  }
  rozbite.length ? fail('odkazy a soubory', rozbite.slice(0, 8).join(', '))
                 : ok('odkazy a soubory', 'všechny cíle existují');

  // písmo hostujeme sami. žádné volání na Google
  const google = Object.entries(html).filter(([, s]) => s.includes('fonts.googleapis'));
  google.length ? fail('písmo', 'volá Google Fonts: ' + google.map(([p]) => p).join(', '))
                : ok('písmo', 'Montserrat se tahá z našich assetů');

  // rozpracované placeholdery nesmí jít na web
  const zavorky = Object.entries(html).filter(([, s]) =>
    /<(?:h[1-6]|p|li)[^>]*>\s*\[/.test(s));
  zavorky.length ? fail('placeholdery', 'hranaté závorky v textu: ' + zavorky.map(([p]) => p).join(', '))
                 : ok('placeholdery', 'žádné rozpracované texty');

  // dlouhé pomlčky na web nepatří, čeština je nepoužívá
  const EM = String.fromCharCode(0x2014);
  const pomlcky = [];
  for (const [p, s] of Object.entries(html)) {
    const n = s.split(EM).length - 1;
    if (n) pomlcky.push(`${p}: ${n}×`);
  }
  pomlcky.length ? fail('dlouhé pomlčky', pomlcky.join(', '))
                 : ok('dlouhé pomlčky', 'žádná na webu není');

  // meta tagy pro sdílení
  const bezMeta = Object.entries(html).filter(([, s]) =>
    !s.includes('og:image') || !s.includes('rel="canonical"') || !s.includes('name="description"'));
  bezMeta.length ? fail('meta tagy', 'chybí og/canonical/description: ' + bezMeta.map(([p]) => p).join(', '))
                 : ok('meta tagy', 'všech 8 stránek má title, popis, canonical i náhled');

  // --- viditelnost pro AI a vyhledávače ---

  // robots.txt nesmí nikoho z nich blokovat a musí ukazovat na sitemapu
  const ROBOTI = ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User',
                  'PerplexityBot', 'GPTBot', 'ClaudeBot', 'Google-Extended'];
  const rPath = path.join(ROOT, 'robots.txt');
  if (!fs.existsSync(rPath)) {
    fail('robots.txt', 'soubor chybí');
  } else {
    const r = fs.readFileSync(rPath, 'utf8');
    // rozpad na skupiny: User-agent řádky a pravidla pod nimi
    const skupiny = [];
    let akt = null;
    for (const radek of r.split('\n').map((x) => x.replace(/#.*/, '').trim()).filter(Boolean)) {
      const ua = radek.match(/^User-agent:\s*(.+)$/i);
      if (ua) {
        if (!akt || akt.pravidla.length) { akt = { agenti: [], pravidla: [] }; skupiny.push(akt); }
        akt.agenti.push(ua[1].trim());
      } else if (akt) {
        akt.pravidla.push(radek);
      }
    }
    const zablokovani = ROBOTI.filter((bot) => {
      const g = skupiny.find((x) => x.agenti.some((a) => a.toLowerCase() === bot.toLowerCase()))
             || skupiny.find((x) => x.agenti.includes('*'));
      return g && g.pravidla.some((p) => /^Disallow:\s*\/\s*$/i.test(p));
    });
    const dveHvezdicky = skupiny.filter((g) => g.agenti.includes('*')).length > 1;
    if (zablokovani.length) fail('robots.txt', 'blokuje: ' + zablokovani.join(', '));
    else if (dveHvezdicky) fail('robots.txt', 'dvě skupiny User-agent: *, roboti použijí jen jednu');
    else if (!/^Sitemap:\s*https?:\/\//im.test(r)) fail('robots.txt', 'chybí odkaz na sitemapu');
    else ok('robots.txt', `${skupiny.length} skupin, žádný AI robot zablokovaný`);
  }

  // sitemapa musí být platné XML a každá adresa musí existovat na disku
  const sPath = path.join(ROOT, 'sitemap.xml');
  if (!fs.existsSync(sPath)) {
    fail('sitemap.xml', 'soubor chybí');
  } else {
    const sm = fs.readFileSync(sPath, 'utf8');
    const adresy = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const chybne = adresy.filter((u) => {
      const cesta = u.replace(/^https?:\/\/[^/]+\//, '') || 'index.html';
      return !fs.existsSync(path.join(ROOT, cesta));
    });
    const neni = PAGES.filter((p) => p !== 'dekujeme' &&
      !adresy.some((u) => u.endsWith('/' + p + '.html') || (p === 'index' && /\/$/.test(u))));
    if (!adresy.length) fail('sitemap.xml', 'neobsahuje žádnou adresu');
    else if (chybne.length) fail('sitemap.xml', 'adresa bez souboru: ' + chybne.join(', '));
    else if (neni.length) fail('sitemap.xml', 'chybí stránky: ' + neni.join(', '));
    else ok('sitemap.xml', `${adresy.length} adres, všechny existují`);
  }

  // strukturovaná data: platný JSON a povinné uzly
  const ldChyby = [];
  for (const [p, s] of Object.entries(html)) {
    if (p === 'dekujeme') continue;
    const m = s.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (!m) { ldChyby.push(`${p}: chybí`); continue; }
    let data;
    try { data = JSON.parse(m[1]); } catch (e) { ldChyby.push(`${p}: neplatný JSON`); continue; }
    const graf = data['@graph'] || [data];
    const typy = graf.flatMap((n) => [].concat(n['@type'] || []));
    if (!typy.includes('Organization')) ldChyby.push(`${p}: chybí Organization`);
    if (!typy.some((t) => /Page$/.test(t))) ldChyby.push(`${p}: chybí uzel stránky`);
    // odkazy @id musí někam ukazovat v rámci téhož grafu
    const idcka = new Set(graf.map((n) => n['@id']).filter(Boolean));
    const visi = JSON.stringify(graf).match(/"@id":"([^"]+)"/g) || [];
    for (const v of new Set(visi.map((x) => x.slice(7, -1)))) {
      if (!idcka.has(v)) ldChyby.push(`${p}: odkaz na neexistující ${v}`);
    }
  }
  ldChyby.length ? fail('strukturovaná data', ldChyby.slice(0, 4).join(' | '))
                 : ok('strukturovaná data', 'platný JSON-LD na všech veřejných stránkách');

  // titulka musí mít český text přímo v HTML, ne až po spuštění JS
  const idx = html['index'] || '';
  if (idx.includes('data-cs=')) {
    fail('jazyk titulky', 'v HTML je angličtina, čeština až v data-cs');
  } else {
    const telo = idx.slice(idx.indexOf('<body')).replace(/<(script|style)[\s\S]*?<\/\1>/g, '')
                    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    /[ěščřžýáíéůúňť]/i.test(telo)
      ? ok('jazyk titulky', `v HTML je čeština (${telo.length} znaků textu)`)
      : fail('jazyk titulky', 'v HTML není český text');
  }

  // formulář na kontaktu
  const k = html['kontakt'] || '';
  (k.includes('data-netlify="true"') && k.includes('name="form-name"') && k.includes('netlify-honeypot'))
    ? ok('kontaktní formulář', 'Netlify atributy i past na roboty jsou na místě')
    : fail('kontaktní formulář', 'chybí data-netlify, form-name nebo honeypot');

  // závěrečný text na titulce: bílý a bez stínu (prosinec 2026)
  const i = html['index'] || '';
  const finale = (i.match(/\.finale\{[^}]*\}/) || [''])[0];
  if (!finale) fail('text na titulce', 'pravidlo .finale nenalezeno');
  else if (!finale.includes('#fff')) fail('text na titulce', '.finale není bílý');
  else if (i.includes('text-shadow')) fail('text na titulce', 'na titulce se vrátil stín');
  else ok('text na titulce', 'bílý, bez stínu');

  return html;
}

// ---------------------------------------------------------------- v prohlížeči

async function kontrolaDesktop(browser) {
  // hlavička musí být na všech stránkách stejná
  const vysky = {};
  for (const p of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    await page.goto(url(p)); await page.waitForTimeout(900);
    vysky[p] = await page.evaluate(() => {
      const n = document.querySelector('.nav');
      return {
        h: Math.round(n.getBoundingClientRect().height),
        polozek: n.querySelectorAll('ul a').length,
        burgerSkryty: getComputedStyle(document.querySelector('#burger')).display === 'none',
      };
    });
    await page.close();
  }
  const h = [...new Set(Object.values(vysky).map((v) => v.h))];
  h.length === 1 ? ok('hlavička', `všude ${h[0]} px`)
                 : fail('hlavička', 'různé výšky: ' + JSON.stringify(vysky));

  const spatnePolozky = Object.entries(vysky).filter(([, v]) => v.polozek !== 5);
  spatnePolozky.length ? fail('menu', 'nemá 5 položek: ' + spatnePolozky.map(([p]) => p).join(', '))
                       : ok('menu', '5 položek na každé stránce');

  const burgerVidet = Object.entries(vysky).filter(([, v]) => !v.burgerSkryty);
  burgerVidet.length ? fail('hamburger', 'na desktopu vidět: ' + burgerVidet.map(([p]) => p).join(', '))
                     : ok('hamburger', 'na desktopu schovaný');

  // lišta musí cestovat se stránkou a zůstat nad obsahem
  const neletí = [];
  for (const p of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    await page.goto(url(p)); await page.waitForTimeout(1000);
    await page.evaluate(() => window.scrollTo(0, 1400)); await page.waitForTimeout(600);
    const r = await page.evaluate(() => {
      const n = document.querySelector('.nav');
      const bb = n.getBoundingClientRect();
      const a = n.querySelector('ul a').getBoundingClientRect();
      const nahore = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2);
      return {
        top: Math.round(bb.top),
        klikatelny: !!(nahore && nahore.closest('.nav')),
        stin: getComputedStyle(n).boxShadow !== 'none',
        kratka: document.documentElement.scrollHeight <= innerHeight + 10,
      };
    });
    if (r.top !== 0 || !r.klikatelny) neletí.push(`${p}: ${JSON.stringify(r)}`);
    // na dlouhé stránce musí být po odscrollování vidět stín (titulka ho nemá záměrně)
    if (!r.kratka && p !== 'index' && !r.stin) neletí.push(`${p}: chybí stín po scrollu`);
    await page.close();
  }
  neletí.length ? fail('plovoucí lišta', neletí.join(' | '))
                : ok('plovoucí lišta', 'drží nahoře, odkazy klikatelné, stín po scrollu');

  // Proč HI/RES: tlačítka musí ležet ve vodě, hladina je v 61,3 % výšky obrazu
  for (const w of [1280, 1600]) {
    const page = await browser.newPage({ viewport: { width: w, height: 1000 } });
    await page.goto(url('proc-hires')); await page.waitForTimeout(1000);
    const r = await page.evaluate(() => {
      const img = document.querySelector('.stage img').getBoundingClientRect();
      const cta = document.querySelector('.cta').getBoundingClientRect();
      const txt = [...document.querySelectorAll('.hero p')].pop().getBoundingClientRect();
      return { hladina: img.top + img.height * 0.613, ctaTop: cta.top, textBottom: txt.bottom };
    });
    r.ctaTop > r.hladina
      ? ok(`tlačítka ve vodě (${w} px)`, `o ${Math.round(r.ctaTop - r.hladina)} px pod hladinou`)
      : fail(`tlačítka ve vodě (${w} px)`, `trčí ${Math.round(r.hladina - r.ctaTop)} px nad hladinu`);
    r.textBottom < r.ctaTop
      ? ok(`text nad tlačítky (${w} px)`, 'nepřekrývá se')
      : fail(`text nad tlačítky (${w} px)`, 'text zasahuje do tlačítek');
    await page.close();
  }

  // reference: 4 karty, šipka na konci se vypne
  for (const p of ['zazitek', 'proc-hires', 'value-based-recruitment']) {
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    await page.goto(url(p)); await page.waitForTimeout(1000);
    const pocet = await page.evaluate(() => document.querySelectorAll('.reftrack .ref').length);
    if (pocet !== 4) { fail(`reference (${p})`, `${pocet} karet místo 4`); await page.close(); continue; }
    await page.click('.arw[data-dir="1"]'); await page.waitForTimeout(800);
    const konec = await page.evaluate(() =>
      document.querySelector('.arw[data-dir="1"]').disabled);
    konec ? ok(`reference (${p})`, 'posouvání i vypnutí šipky na konci funguje')
          : warn(`reference (${p})`, 'šipka se na konci nevypnula');
    await page.close();
  }
}

async function kontrolaMobil(browser) {
  for (const sirka of [360, 402, 430]) {
    const pretekaji = [];
    for (const p of PAGES) {
      const page = await browser.newPage({
        viewport: { width: sirka, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      });
      await page.goto(url(p)); await page.waitForTimeout(900);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) {
        pretekaji.push(p);
      }
      await page.close();
    }
    pretekaji.length ? fail(`mobil ${sirka} px`, 'vodorovné přetečení: ' + pretekaji.join(', '))
                     : ok(`mobil ${sirka} px`, 'nic nepřetéká');
  }

  // hamburger: musí jít otevřít a odkazy musí být VIDĚT a klikatelné
  const rozbite = [];
  for (const p of PAGES) {
    const page = await browser.newPage({
      viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    });
    await page.goto(url(p)); await page.waitForTimeout(1000);
    try {
      await page.click('#burger'); await page.waitForTimeout(500);
      const r = await page.evaluate(() => {
        const ul = document.querySelector('.nav > nav ul');
        const cs = getComputedStyle(ul);
        const a = ul.querySelector('a');
        const b = a.getBoundingClientRect();
        const nahore = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return {
          vidimo: cs.opacity !== '0' && cs.visibility !== 'hidden',
          klikatelny: !!(nahore && nahore.closest('a') === a),
          vOkne: b.top >= 0 && b.bottom <= innerHeight,
        };
      });
      if (!r.vidimo || !r.klikatelny || !r.vOkne) rozbite.push(`${p} (${JSON.stringify(r)})`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(350);
      if (await page.evaluate(() => document.body.classList.contains('menu-open'))) {
        rozbite.push(`${p}: nezavřelo se Escapem`);
      }
    } catch (e) {
      rozbite.push(`${p}: ${e.message.split('\n')[0]}`);
    }
    await page.close();
  }
  rozbite.length ? fail('menu na mobilu', rozbite.slice(0, 4).join(' | '))
                 : ok('menu na mobilu', 'otevře se, odkazy jsou vidět i klikatelné, Escape zavírá');

  // Proč HI/RES na mobilu: obrázek s popisky místo seznamu
  const page = await browser.newPage({
    viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  await page.goto(url('proc-hires')); await page.waitForTimeout(1000);
  const r = await page.evaluate(() => ({
    baked: getComputedStyle(document.querySelector('.baked')).display,
    legend: getComputedStyle(document.querySelector('.legend')).display,
  }));
  (r.baked !== 'none' && r.legend === 'none')
    ? ok('ledovec na mobilu', 'zapečený obrázek místo tyrkysového seznamu')
    : fail('ledovec na mobilu', JSON.stringify(r));
  await page.close();

  // titulka na mobilu: nadpis nesmí lézt pod logo a obrysové tlačítko musí být vidět
  const t = await browser.newPage({
    viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  await t.goto(url('index')); await t.waitForTimeout(1800);
  await t.evaluate(() => window.scrollTo(0, 1100)); await t.waitForTimeout(1500);
  const h = await t.evaluate(() => {
    const logo = document.querySelector('.logo img').getBoundingClientRect();
    const h1 = document.querySelector('.copy h1').getBoundingClientRect();
    const btn = document.querySelector('.btn.outline');
    const cs = getComputedStyle(btn);
    return { mezera: Math.round(h1.top - logo.bottom), barva: cs.color, ramecek: cs.borderTopColor };
  });
  h.mezera > 20 ? ok('titulka na mobilu', `nadpis ${h.mezera} px pod logem`)
                : fail('titulka na mobilu', `nadpis lepí na logo (${h.mezera} px)`);
  /rgb\(255,\s*255,\s*255\)/.test(h.barva)
    ? fail('obrysové tlačítko na mobilu', 'bílé na bílé, nebude vidět')
    : ok('obrysové tlačítko na mobilu', 'tmavé, čitelné');
  await t.close();
}

async function kontrolaJazyka(browser) {
  const rozbite = [];
  for (const p of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(url(p)); await page.waitForTimeout(900);
    const cs1 = await page.evaluate(() => document.body.innerText);
    await page.click('[data-lang="en"]'); await page.waitForTimeout(400);
    const en = await page.evaluate(() => document.body.innerText);
    await page.click('[data-lang="cs"]'); await page.waitForTimeout(400);
    const cs2 = await page.evaluate(() => document.body.innerText);
    if (cs1 !== cs2) rozbite.push(`${p}: návrat do češtiny nesedí`);
    if (en === cs1) rozbite.push(`${p}: angličtina se nepřepnula`);
    await page.close();
  }
  rozbite.length ? fail('přepínání jazyka', rozbite.join(' | '))
                 : ok('přepínání jazyka', 'CS → EN → CS sedí na všech stránkách');

  // šipka u tlačítek: právě jedna, i po přepnutí jazyka tam a zpět
  const sipky = [];
  for (const p of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(url(p)); await page.waitForTimeout(900);
    // šipka je na titulce holý <span>, na podstránkách <span class="ar">. počítáme znak
    const spocti = () => page.evaluate(() =>
      [...document.querySelectorAll('.btn')].map(
        (e) => (e.textContent.match(/→/g) || []).length));
    const a = await spocti();
    await page.click('[data-lang="en"]'); await page.waitForTimeout(400);
    const b = await spocti();
    await page.click('[data-lang="cs"]'); await page.waitForTimeout(400);
    const c = await spocti();
    if (![a, b, c].every((x) => x.every((n) => n === 1))) {
      sipky.push(`${p}: ${JSON.stringify({ cs: a, en: b, zpet: c })}`);
    }
    await page.close();
  }
  sipky.length ? fail('šipka u tlačítek', sipky.join(' | '))
               : ok('šipka u tlačítek', 'právě jedna, i po přepnutí tam a zpět');

  // volba jazyka musí přežít přechod na jinou stránku
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url('index')); await page.waitForTimeout(1200);
  await page.click('[data-lang="en"]'); await page.waitForTimeout(400);
  await page.goto(url('kdo-jsme')); await page.waitForTimeout(900);
  const drzi = await page.evaluate(() => document.documentElement.lang);
  drzi === 'en' ? ok('jazyk mezi stránkami', 'volba se drží')
                : fail('jazyk mezi stránkami', `po přechodu je ${drzi}, čekal jsem en`);
  await ctx.close();
}

// ----------------------------------------------------------------------- běh

(async () => {
  const zacatek = Date.now();
  kontrolaSouboru();
  const browser = await chromium.launch();
  try {
    await kontrolaDesktop(browser);
    await kontrolaMobil(browser);
    await kontrolaJazyka(browser);
  } finally {
    await browser.close();
  }

  const sirka = Math.max(...results.map((r) => r.name.length));
  console.log('');
  for (const r of results) {
    const znak = r.stav === 'ok' ? '  ok   ' : r.stav === 'pozor' ? ' pozor ' : ' CHYBA ';
    console.log(`${znak} ${r.name.padEnd(sirka)}  ${r.detail}`);
  }
  const chyby = results.filter((r) => r.stav === 'CHYBA');
  const pozor = results.filter((r) => r.stav === 'pozor');
  console.log('');
  console.log(`${results.length} kontrol za ${((Date.now() - zacatek) / 1000).toFixed(1)} s` +
    `. ${chyby.length} chyb, ${pozor.length} upozornění`);
  process.exit(chyby.length ? 1 : 0);
})();
