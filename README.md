# COCUMA HI/RES, web

Statický web, běží na Netlify: https://cocuma-hires.cz

## Jak upravit text

Otevři stránku níž, klikni na tužtičku, přepiš text **mezi** značkami
(`<h1>…</h1>`, `<p>…</p>`) a dole dej Commit. Netlify to vystaví do minuty.

| Soubor | Stránka |
|---|---|
| `index.html` | titulka |
| `zazitek.html` | Zážitek |
| `proc-hires.html` | Proč HI/RES |
| `value-based-recruitment.html` | Value-based recruitment |
| `jak-pracujeme.html` | Jak pracujeme |
| `kdo-jsme.html` | Kdo jsme |
| `kontakt.html` | Kontakt (formulář jde přes Netlify Forms) |
| `dekujeme.html` | poděkování po odeslání formuláře |

Obrázky jsou v `assets/`, názvy souborů jsou otisky obsahu, neměň je,
jen přidávej nové a přepiš odkaz v HTML.

## Dvě jazykové verze

Každý text je na stránce dvakrát. Česky mezi značkami, anglicky v atributu
`data-en`:

```html
<h1 data-en="People won't remember you">Lidi si nebudou pamatovat vás</h1>
```

Když měníš český text, změň i `data-en`, jinak se přepínač CS/EN rozejde.
Na titulce je to obráceně: anglicky mezi značkami, česky v `data-cs`.

## Kontrola před nasazením

```
node check.js
```

Projede všech osm stránek v headless prohlížeči (desktop i mobil), asi minutu
a půl. Skončí s kódem 0 když je vše v pořádku, 1 když něco neprošlo, dá se
tedy pověsit i do CI.

Nehlídá, jestli je web hezký. Hlídá věci, které už jednou byly rozbité a nikdo
si toho nevšiml: tlačítka na Proč HI/RES musí ležet ve vodě, menu na mobilu se
musí nejen otevřít, ale odkazy v něm musí být doopravdy vidět a klikatelné,
přepnutí CS → EN → CS musí vrátit přesně původní text, u tlačítek musí zůstat
právě jedna šipka, nikde nesmí být dlouhá pomlčka, nic nesmí přetékat do stran
a písmo se nesmí tahat z Googlu.

Když se přidá nová stránka, patří do pole `PAGES` na začátku skriptu.

Playwright je nainstalovaný globálně. Pokud `node check.js` spadne na
`Cannot find module 'playwright'`, pusť to jako:

```
NODE_PATH=/opt/npm-tools/node_modules node check.js
```

## Co je ještě otevřené

- Jakub Štika má na „Kdo jsme" nedokončenou větu v medailonku
- Microsoft: v příběhu 12 let, u Martina 9 let (LinkedIn říká 9)
- role Martina se liší mezi Kontaktem a stránkou Kdo jsme
- „Jak pracujeme" není v horním menu
- repozitář je veřejný, dá se přepnout na Private

## Viditelnost pro vyhledávače a AI

- `robots.txt` výslovně pouští vyhledávací i trénovací roboty. Nic neblokuje.
- `sitemap.xml` obsahuje 7 veřejných stránek, `dekujeme.html` v ní záměrně není
  a má místo toho `noindex`.
- Každá veřejná stránka nese JSON-LD graf: Organization, WebSite a uzel stránky.
  `jak-pracujeme.html` navíc Service, `kdo-jsme.html` tři Person.
- Titulka má český text přímo v HTML, angličtina je v `data-en` jako jinde.
  Nikdy to neotáčej zpátky, roboti atributy nečtou.

`check.js` hlídá všechno z tohohle seznamu.

## Psaní textů

Žádné dlouhé pomlčky (—). Čeština je nepoužívá, místo nich patří tečka
nebo čárka. `check.js` to hlídá.
