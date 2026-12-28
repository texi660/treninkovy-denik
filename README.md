# Tréninkový deník

Webová aplikace pro zápis silového tréninku na iPhonu. Učím se na ní, na co se při tvorbě aplikací myslí a jak se pracuje s GitHubem.

**Aplikace:** https://texi660.github.io/treninkovy-denik/

## Jak si ji přidat na iPhone

1. Otevři adresu aplikace v Safari.
2. Klepni na Sdílet a vyber **Přidat na plochu**.
3. Spouštěj ji ikonou z plochy.

## Soukromí

Kód je veřejný, tréninky ne. Aplikace je ukládá jen v telefonu a nikam je neodesílá. Zálohu do souboru si ukládáš sám.

## Co je v repozitáři

| Soubor | K čemu je |
| --- | --- |
| `index.html` | kostra stránky |
| `styles.css` | vzhled |
| `js/data.js` | tvar dat, čtení a ukládání |
| `js/app.js` | obrazovky a reakce na klepnutí |
| `js/stats.js` | výpočty: týdny, rekordy, odhad maxima |
| `js/splits.js` | hotové splity a jejich cviky |
| `js/charts.js` | grafy |
| `js/timer.js` | odpočet pauzy |
| `js/backup.js` | záloha, obnova a export do Excelu |
| `sw.js` | provoz bez signálu |
| `tests/` | automatické testy, na GitHubu se spouští samy |
| `manifest.webmanifest` | název a ikona pro plochu telefonu |
| `icons/` | ikony |

## Když měníš aplikaci

Při každé změně zvyš číslo verze v souboru `sw.js` (`v1` na `v2` a tak dál). Telefon podle něj pozná, že si má stáhnout nové soubory. Nová verze se ukáže při dalším otevření aplikace.

Když se mění tvar uložených dat, zvyš i `version` v `js/data.js` a doplň převod do funkce `upgrade`. Jinak by aplikace přestala číst starší tréninky.

Testy spustíš příkazem `node --test`.
