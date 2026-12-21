# MC ISTI ARCADE

Három önálló, paródia böngészős minijáték egy közös főoldalról indítva. Nulla build, nincs keretrendszer: HTML5, CSS3, ES Modules, Canvas 2D, inline SVG és Web Audio API (opcionálisan Web Speech API a magyar felkiáltásokhoz). Egyetlen külső függőség van: az MC ISTI: RÁDIÓ & IDEGBETEG SOFŐR a 3D nézethez a Three.js `0.160.0` verzióját tölti a jsDelivr CDN-ről; ha ez nem érhető el, a játék magyar hibaüzenetet ad. A Klikker és a Lövölde teljesen függőségmentes. Minden felirat magyar, minden oldal reszponzív (asztali gép és mobil).

> Fikció és paródia. Bármilyen hasonlóság a valósággal a véletlen műve.

## Mi van benne?

| Játék | Fájlok | Rövid leírás |
|---|---|---|
| **Isti Klikker** | `clicker.html` | Kattints a rapperre, gyűjts rajongókat, vegyél épületeket és fejlesztéseket, vadássz az arany lemezre. Mentés a böngészőben, offline haladással. |
| **MC ISTI: RÁDIÓ & IDEGBETEG SOFŐR** | `drive.html` | 3D háromsávos autós menekülés (külső és belső kamera, tükrök), kátyúkkal és dudával, műszerfali autórádióval, a rossz vezetésre beszóló sofőrrel, saját zenével, hangklipekkel és karakterképpel. |
| **Isti Lövölde** | `shooter.html` | Mikrofonágyúval lövöldözöl a hamis hangok hullámai ellen. Power-upok, kombó, főellenség minden ötödik hullámban. |

## Fájlstruktúra

A repó teljesen lapos: nincs benne egyetlen mappa sem, minden fájl a gyökérben van, a játékok fájljai pedig a játék nevével kezdődnek. Így a GitHub webes felületén egyetlen húzással feltölthető.

```text
index.html                    Játékválasztó főoldal (statikus)
style.css                     a főoldal stílusa
README.md
.gitignore
.nojekyll
clicker.html
clicker.css
clicker-main.js
clicker-audio.js
clicker-audio-manifest.js
drive.html
drive.css
drive-main.js
drive-audio.js
drive-radio.js
drive-driving-monitor.js
drive-character.js
drive-media-db.js
drive-media-ui.js
drive-audio-manifest.js
drive-scene3d.js
drive-readme.md
shooter.html
shooter.css
shooter-main.js
shooter-audio.js
shooter-audio-manifest.js
```

## Teljes függetlenség

A három játék semmilyen módon nem kapcsolódik össze:

- nincs közös modul és nincs közös `import`: minden játék csak a saját, előtaggal ellátott fájljait tölti be;
- minden játék saját `localStorage` kulcsokat használ (`mcisti-clicker-…`, `mcisti-drive-…`, `mcisti-shooter-…`), nincs közös pénztárca vagy átvihető bónusz;
- `IndexedDB`-t kizárólag a drive (`drive.html`) használ (saját adatbázis: `mc_isti_drive_media_v1`) a feltöltött zenék, hangklipek és a karakterfotó tárolására; a clicker és a shooter nem használ `IndexedDB`-t, és semmit nem olvas a drive adataiból;
- a hangmotor (`clicker-audio.js`, `drive-audio.js`, `shooter-audio.js`) szándékosan minden játékban külön másolat;
- nincs `iframe`: a főoldal kártyái sima relatív linkek (`./clicker.html`, `./drive.html`, `./shooter.html`), a játékokból pedig a `← Játékválasztó` gomb (`./index.html`) vezet vissza.

Ha bármelyik két játék fájljait (`<játék>.html`, `<játék>.css`, `<játék>-*.js`) törlöd, a megmaradó játék és a főoldal tovább működik (a törölt játék kártyája ilyenkor természetesen 404-re mutat, ezt a főoldalról érdemes kivenni).

## Telepítés GitHub Pagesre

1. Hozz létre egy új GitHub repót (például `mc-isti-arcade`), és töltsd fel a csomag **összes fájlját** a repó gyökerébe (a csomagban nincs mappa).
2. Nyisd meg a repó **Settings → Pages** oldalát.
3. A **Build and deployment** résznél válaszd a **Deploy from a branch** opciót, az ág legyen `main`, a mappa `/ (root)`, majd **Save**.
4. Pár perc múlva elérhető az oldal: `https://felhasznalo.github.io/repo-nev/`

Minden útvonal relatív, ezért a projekt-alútvonalon (`/repo-nev/`) is hibátlanul működik. A `.nojekyll` fájl kikapcsolja a Jekyll feldolgozást.

## Helyi futtatás

Az ES modulok miatt a játékok `file://` címről megnyitva nem indulnak el, ezért indíts egy statikus szervert a gyökérmappában:

```bash
python3 -m http.server 8000
```

Majd nyisd meg: `http://localhost:8000/`

## Vezérlés

**Isti Klikker:** kattintás vagy koppintás a rapperre; billentyűzettel Szóköz vagy Enter. A boltban a tételekre kattintva vásárolsz. Az arany lemezre kattintva bónuszt kapsz.

**MC ISTI: RÁDIÓ & IDEGBETEG SOFŐR:** `←` `→` (vagy `A` `D`) sávváltás, `Szóköz` turbó, `Q` / `Shift` fék (komoly mód), `H` duda, `E` rádió be/ki, `[` `]` előző/következő szám, `P` vagy `Esc` szünet, `R` újraindítás (csak játék végén). Mobilon: koppintás a képernyő bal vagy jobb oldalára, ujjal húzás, vagy a képernyő alatti gombok. `C` vagy `V` kamera váltása (külső / belső nézet). Részletek: `drive-readme.md`.

**Isti Lövölde:** egér mozgatása, ujjal húzás vagy `←` `→` (`A` `D`). A mikrofonágyú magától lő. `P` vagy `Esc` szünet.

## Saját média

### Isti Klikker és Isti Lövölde (opcionális helyi klipek)

Ebben a két játékban van egy audio-manifest modul (`clicker-audio-manifest.js`, `shooter-audio-manifest.js`), amelyben két tömb található: `music` és `sfx`. Alapból mindkettő üres, ezért a játék nem végez hálózati kérést, és nincs 404 hiba.

1. Másold a saját fájljaidat a gyökérbe, a játék előtagjával: `clicker-custom-` vagy `shooter-custom-` (például `clicker-custom-hatterzene.mp3`).
2. Add meg a fájlnevet az előtag nélkül a tömbben:

   ```js
   export const CLIPS = {
     music: ["hatterzene.mp3"],
     sfx: ["kialtas.wav"]
   };
   ```

A `.gitignore` kizárja a `clicker-custom-*`, a `shooter-custom-*` és a `drive-custom-*` nevű fájlokat, így a privát klipjeid nem kerülnek fel véletlenül nyilvánosan. Ha mégis publikálni szeretnél egy klipet, töröld ki a megfelelő sort a `.gitignore` fájlból, és csak olyat tölts fel, amihez jogod van.

### MC ISTI: RÁDIÓ & IDEGBETEG SOFŐR (böngészőben tárolt média)

A drive játékban a saját zenéket, a 12 eseményhez tartozó hangklipeket és a karakterfotót a játékon belüli **🎛 Média** ablakban töltöd fel. Ezek a böngésző saját `IndexedDB` adatbázisába (`mc_isti_drive_media_v1`) kerülnek, nem a repóba, ezért nem is publikálódnak. Az adatok böngészőnként és címenként (domain) külön tárolódnak; ha az `IndexedDB` tiltott, a játék memóriatárolóra vált, és a feltöltések az oldal bezárásáig élnek.

A `drive-audio-manifest.js` csak egy opcionális, helyi, alapból üres jegyzék a böngészőn kívüli fájlokhoz: ezeket `drive-custom-` előtaggal kell a gyökérbe másolni, és a `.gitignore` kizárja őket (`drive-custom-*`).

## Hang és beszéd

- A hangeffektek a Web Audio API-val szintetizálódnak, külső hangfájl nem kell hozzájuk.
- A böngészők csak felhasználói interakció után engedik a hangot, ezért az első kattintás vagy koppintás után szólal meg minden.
- Minden játék fejlécében van `Hang` kapcsoló; az állapotot a böngésző játékonként külön jegyzi meg.
- A magyar felkiáltások a böngésző beszédszintézisével (Web Speech API) szólnak, ha elérhető magyar hang. Ha nincs, a játék csendben kihagyja őket.

## Hibaelhárítás

- **Üres oldal vagy hiba helyi megnyitáskor:** használj helyi szervert (lásd fent), ne `file://` címet.
- **A drive játék nem indul, magyar hibaüzenet jelenik meg:** a 3D motor (Three.js) a jsDelivr CDN-ről töltődik, ehhez internet kell; ellenőrizd, hogy a `cdn.jsdelivr.net` nincs letiltva, és hogy a böngésződben be van kapcsolva a WebGL.
- **Nem szól a hang:** ellenőrizd a `Hang` kapcsolót, a böngésző fülének némítását, és kattints egyet a játéktéren.
- **Elveszett a Klikker mentése:** a mentés a böngésző `localStorage`-ában van, privát ablakban vagy az adatok törlésekor elvész. A böngésző és a cím (domain) szerint külön tárolódik.
- **Eltűntek a feltöltött zenék, klipek vagy a karakterkép:** ezek a böngésző `IndexedDB`-jében vannak, privát ablakban vagy a webhelyadatok törlésekor elvesznek, és másik böngészőbe vagy gépre nem költöznek át.
- **Mobilon nem fér ki a játéktér:** a játékterek a képernyő magasságához igazodnak; forgasd el a telefont, vagy zárd be a böngésző eszköztárát.
