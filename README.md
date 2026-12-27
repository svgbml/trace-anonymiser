# Trace-anonimiseerder

Haalt samplenamen en andere herkenbare gegevens uit `.ab1`- en `.fsa`-bestanden. Alleen het bestand hernoemen is niet genoeg, want de [samplenaam staat ook in het bestand zelf](https://support.mrcholland.com/kb/articles/102). Dat geldt ook voor de gebruiker, de plaat, de datum en het serienummer van het apparaat.

Je bestanden blijven op je eigen computer. Zodra je een bestand opent, blokkeert de browser elke verbinding met internet, tot je op *Leegmaken* klikt.

*English: removes sample names and other identifying fields from `.ab1` and `.fsa` files. Runs offline in your browser; use the English button at the bottom left.*

<!-- screenshots:start -->
<img src="docs/screenshots/overview.png" alt="Trace-anonimiseerder met het verzonnen voorbeeld: de nieuwe bestandsnamen en de velden die worden verwijderd" width="1200">
<!-- screenshots:end -->

## Gebruiken

1. Download `Trace-Anonymiser.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser en werkt zonder internet.
3. Sleep je bestanden of een hele map in het venster.
4. Kijk de nieuwe namen en de velden na en sla de bestanden op.

Installeren is niet nodig. Op het startscherm staat een verzonnen voorbeeld.

## Wat het doet

- Een hele run tegelijk verwerken en opslaan als zip; het origineel blijft ongewijzigd
- Per bestand laten zien wat erin staat en wat het wordt
- Herhalingen van hetzelfde sample dezelfde nieuwe naam geven
- Zoeken of verwijderde tekst nog in een ander veld staat, zoals een naam in een protocol
- Losse bytes weglaten waar geen veld naar verwijst; daar kan een oude versie van een veld in staan
- Een sleutellijst opslaan met de oude en nieuwe namen

| Groep | Velden | Standaard |
| --- | --- | --- |
| Sample | `SMPL` `SpNm` `CMNT` `CTTL` `LIMS` `SPEC` `UDEF` | verwijderen |
| Personen | `User` `CTOw` `RGOw` `AUDT` | verwijderen |
| Plaat en run | `CTID` `CTNM` `RunN` `RGNm` `RGCm` `PROJ` `PRJT` | verwijderen |
| Datum en tijd | `RUND` `RUNT` `BCTS` | 1 januari 2000, 00:00:00 |
| Apparaat | `MCHN` `HCFG4` `SMLt` `SMED` | verwijderen |
| Oude analyse in GeneScan | `PEAK` `STAT` `PRMS` `SdCs` `SdIC` `LANS` | verwijderen |
| Onbekende tekstvelden | alles wat het programma niet kent | verwijderen |
| Plek op de plaat | `TUBE` `LANE` | laten staan |
| Protocollen en instellingen | onder andere `RPrN` `APrN` `APrX` `ANME` `PANL` | laten staan |

De betekenis van de velden komt uit de documentatie van [Bio::Trace::ABIF](https://metacpan.org/pod/Bio::Trace::ABIF). De metingen, basen en kwaliteitswaarden veranderen niet. De oude GeneScan-analyse gaat weg, omdat daar resten computergeheugen in kunnen staan.

## Updates

Zolang er geen bestand open is, kijkt het programma hoogstens één keer per dag bij GitHub of er een nieuwe versie is. Er gaat niets over je bestanden mee. Uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het programma zichzelf in Chrome en Edge; in andere browsers download je zo het nieuwe bestand.

Versie 1.0.0 heeft deze updater nog niet. Download de nieuwe versie dan één keer zelf.

## Waar je op moet letten

- Het DNA-profiel of de sequentie zelf blijft staan en kan nog steeds naar een persoon leiden. Overleg met je begeleider voordat je echte casusdata deelt.
- Deel de sleutellijst niet. Voor wie die lijst heeft, zijn de gegevens [gepseudonimiseerd en niet anoniem](https://gdpr-info.eu/recitals/no-26/).
- De controle zoekt naar de verwijderde tekst zelf. Een bijnaam of afkorting in een ander veld herkent hij niet.
- Technische velden zoals de kleurstoffen en de softwareversie staan niet in de lijst. Ze worden wel gecontroleerd op verwijderde tekst.
- Getest op 62 openbare `.ab1`- en `.fsa`-bestanden, van onder andere de ABI 310, 3130xl en 3730, met Biopython. Niet getest met GeneMapper of Sequencing Analysis. Probeer daar eerst één bestand.
- `.hid`-bestanden worden geweigerd, omdat daar ook een versleutelde kopie van de gegevens in zit.

## Voor ontwikkelaars

Er zijn geen dependencies. `abif.js` leest, schoont en schrijft de bestanden, `app.js` is de interface, `text.js` bevat de teksten en `example.js` het verzonnen voorbeeld. `kit.js`, `kit-text.js` en `build.js` komen uit het gedeelde startpakket [tool-starter](https://github.com/svgbml/tool-starter), met onder andere de updater. Verander die daar en kopieer ze.

```
node --test       # tests, met verzonnen bestanden
node build.js     # maakt dist/Trace-Anonymiser.html
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js` en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt.
