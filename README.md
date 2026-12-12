# COCUMA HI/RES — web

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
| `jak-pracujeme.html` | Jak pracujeme — zatím kostra |
| `kdo-jsme.html` | Kdo jsme — zatím kostra |

Obrázky jsou v `assets/`, názvy souborů jsou otisky obsahu — neměň je,
jen přidávej nové a přepiš odkaz v HTML.

## Dvě jazykové verze

Každý text je na stránce dvakrát. Česky mezi značkami, anglicky v atributu
`data-en`:

```html
<h1 data-en="People won't remember you">Lidi si nebudou pamatovat vás</h1>
```

Když měníš český text, změň i `data-en`, jinak se přepínač CS/EN rozejde.
Na titulce je to obráceně — anglicky mezi značkami, česky v `data-cs`.

## Co je ještě otevřené

- `jak-pracujeme.html` a `kdo-jsme.html` mají texty v hranatých závorkách
- kontaktní adresa je dočasně `skondr@cocuma.cz`, má se změnit na kolegu
- chybí favicon, `robots.txt` a OG náhledy pro sdílení
