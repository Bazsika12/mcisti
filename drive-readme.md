# MC ISTI: RÁDIÓ & IDEGBETEG SOFŐR

Az MC ISTI ARCADE autós játéka. Háromsávos 3D menekülés a forgalomban, miközben a sofőr rádiót hallgat, és minden hibádra beszól. A játék teljesen önálló: nem használ közös mappát, közös importot vagy közös tárolót a csomag többi játékával.

## Vezérlés

| Gomb | Művelet |
|---|---|
| `←` `→` (vagy `A` `D`) | sávváltás |
| `Szóköz` | turbó (az aranyláncok töltik) |
| `Q` / `Shift` | fékezés = komoly mód (napszemüveg) |
| `H` | duda |
| `E` | rádió be/ki |
| `[` / `]` | előző / következő szám |
| `C` / `V` | kamera váltása (külső / belső) |
| `P` vagy `Esc` | szünet |
| `R` | újraindítás, **csak játék végén** |

Mobilon: koppintás a játéktér bal vagy jobb felére, ujjal húzás, illetve a képernyő alatti gombok (Fék, Turbó, Duda).

## Játékmenet

- Minden sorban van garantáltan szabad sáv, és a szabad sáv sorról sorra legfeljebb egyet lép.
- Ütközés után 1,2 másodpercig sebezhetetlen vagy. Három életed van.
- A kátyú nem visz életet, de lelassít és elvisz a turbóenergiából.
- A pálya szélének nyomása (balra az első, jobbra az utolsó sávból) korlátsúrolás.
- A játék lépésideje legfeljebb 0,05 s képkockánként.

## Rádió

Három mód (a `Mód` gombbal váltható):

- **MC ISTI MIX**: a feltöltött zenék sorban vagy keverve. Ha nincs zene, szinti loop szól.
- **LIVE RÁDIÓ**: ugyanaz, de 28–50 másodpercenként statikus zaj után bemondó (`radio_intro`) vagy ideges beszólás jön.
- **SZINTI FM**: beépített basszus loop, feltöltött zene nélkül is.

Az `FM EQ` kapcsoló rádiós hangszínt ad, a 8 sávos VU-mérő élőben követi a zenét. A rádió első kattintás vagy billentyű után szólal meg (böngészőszabály), és minden betöltésnél kikapcsolva indul.

## Rossz-vezetés figyelő és hangklipek

A játék 12 eseményre reagál (mindegyikre legalább 4 másodperc cooldownnal):
`crash_hard`, `scrape_wall`, `pothole_hit`, `swerve_panic`, `near_miss`, `crawl_slow`, `overspeed`, `horn_spam`, `serious`, `radio_intro`, `clean_streak`, `gameover`.

Minden eseményhez a következő sorrendben keres hangot: saját feltöltött klip (véletlenszerű, ismétlésmentes választással), magyar (`hu-HU`) beszédszintézis, végül beépített szinti effekt. Beszéd közben a zene hangereje 0,08 s alatt 20%-ra csökken, a klip végén visszaáll. A klipeknél kapcsolható a felirat, az auto-ducking, a „komoly” echo és a TTS.

## Médiakezelő (🎛 Média)

- **Zenék**: húzd be vagy tallózd a fájlokat (max 25 MB/db), sorrend és törlés.
- **Hangklipek**: mind a 12 kulcsnál Teszt / Hozzáad / Töröl és a négy kapcsoló (max 15 MB/klip).
- **Karakterkép**: saját PNG / JPG / WebP fotó, vagy visszaállítás a rajzolt karakterre. A fotót a játék `cover` módban vágja, és ráteszi az élő effekteket (szájmozgás, izzadás, vörös villódzás, napszemüveg).

A fájlok a böngésző saját `IndexedDB` adatbázisában (`mc_isti_drive_media_v1`) tárolódnak, tehát nem kerülnek fel a GitHub-repóba. Ha az IndexedDB tiltott, a játék memóriatárolóra vált, és a feltöltések az oldal bezárásáig élnek.

## 3D nézet

- **Külső kamera:** az autó mögül és fölül néz, a sebességgel nő a látószög, ütközéskor rázkódik. Felül középen kis visszapillantó tükör látszik.
- **Belső kamera:** a sofőr szemmagasságából, látszik a motorháztető, a forgó kormány, a műszerfali kijelző (sebesség, rádiós szám, komoly mód, idegesség) és a három tükör, köztük a valódi hátrafelé renderelt képpel.
- **Kapcsolás:** `C`, `V` vagy a fejlécben a Kamera gomb.
- **Three.js:** a 3D motor a `0.160.0` verzió, amit a `drive.html` `importmap`-je a jsDelivr CDN-ről tölt be. Internet nélkül, blokkolt CDN vagy letiltott WebGL esetén a játék magyar hibaüzenetet ad, a játék nem indul.

## Fájlok

| Fájl | Szerep |
|---|---|
| `drive.html`, `drive.css` | felület |
| `drive-main.js` | játékmenet, bemenet, a 3D jelenet bekötése |
| `drive-scene3d.js` | 3D világ, játékosautó, utastér, kamerák, tükrök |
| `drive-audio.js` | két hangbusz (zene, hang), ducking, limiter, TTS és szinti fallback |
| `drive-radio.js` | műszerfali autórádió |
| `drive-driving-monitor.js` | rossz-vezetés detektor |
| `drive-character.js` | rajzolt karakter és facecam, fotótámogatás |
| `drive-media-db.js` | IndexedDB tároló memória-fallbackkel |
| `drive-media-ui.js` | Médiakezelő modal |
| `drive-audio-manifest.js` | opcionális, helyi `drive-custom-` előtagú fájlok jegyzéke (alapból üres) |

A `drive-custom-*` nevű fájlokat a `.gitignore` kizárja a nyilvános feltöltésből.
