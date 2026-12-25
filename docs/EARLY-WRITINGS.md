# Early Church writings

Open **Study library → Early Church writings** in the web app or either mobile app. **Offline only** starts on. Search instantly by title, author or edition. Enter a few English words and select **Search text** to search inside the downloaded writings. The search runs on the device. It shows up to 40 passages, with exact phrases first. Choose any match to read the full section and turn pages. **Open in chat** keeps the section, edition and link together so you can listen or share. A link to an external edition needs a connection.

In CopticGPT Offline you can also type “Search the Fathers for baptism”. This gives up to five short excerpts. “Fathers on 1 John 5:16” uses the separate [Scripture reference index](OFFLINE-BIBLE.md). Neither requires a chat model or an imported book archive.

## Scope and editions

Of the 456 catalog entries, 143 are readable in the app across 6,676 sections. The other 313 link to the [Christian Classics Ethereal Library](https://www.ccel.org/fathers.html) when **Offline only** is off. These entries provide links to individual editions under [CCEL’s reproduction guidance](https://www.ccel.org/about/copyright.html). An entry may be a volume, a speech, a selection or a group of fragments. This selection is incomplete. A later editor's note or an individual speaker's words do not establish a council's decision.

The included English texts come from pages with a public-domain notice on [Tertullian.org](https://www.tertullian.org/fathers/) and independently checked transcriptions of historical editions. Examples include the [first letter to Nestorius in the introduction to Pusey’s edition](https://www.tertullian.org/fathers/cyril_against_nestorius_00_intro.htm), [the New York 1900 council volume](https://commons.wikimedia.org/wiki/File:A_Select_library_of_Nicene_and_post-Nicene_fathers_of_the_Christian_church._Second_series_(IA_cu31924090834221).pdf), the [1887 Ante-Nicene Fathers volume](https://commons.ptsem.edu/id/antenicenefathers01robe) and the [1899 Sarapion prayer book](https://commons.ptsem.edu/id/bishopsarapionsp00sera_0). Printed page numbers can differ from the scan viewer. For example, Cyril’s Letter 39 opens on printed page 251, leaf 295. The link follows the displayed section. For unpaginated texts the reader indicates when it uses reading numbers.

[Morris’s 1847 translation of Ephrem](https://commons.wikimedia.org/wiki/File:Select_works_of_S._Ephrem_the_Syrian_-_translated_out_of_the_original_Syriac,_with_notes_and_indices_(IA_SelectWorksOfSEphremTheSyrian).pdf) is divided by hymn. The 80 hymns on faith include two that share page 344. [Mason’s 1921 translation of the Fifty Spiritual Homilies](https://archive.org/details/FiftySpiritualHomiliesOfStMacarius) is divided by print page and names the homily on each page. The catalog uses Pseudo-Macarius because the attribution to Macarius of Egypt is uncertain. This later collection preserves early material. Historical spelling and occasional transcription errors remain possible.

## Rebuilding and checking

The reader works from committed public files. No private inputs are needed to build the app. To regenerate the data, use the reviewed source catalog, the matching original HTML pages and the checked edition package with text and section evidence. The generator checks source and unit hashes and accepts only approved print fingerprints or original pages carrying a release notice. Review each added notice, attribution and edition before release.

```sh
python3 -B scripts/prepare-early-writings.py --originals "$ORIGINAL_PAGES" --reviewed "$REVIEWED_EDITIONS"
node --test tests/early-writings.test.ts
npm run build
node tests/early-writings.cjs
node tests/offline-tools.cjs --webkit
```

Browser tests use Playwright on loopback. The PWA caches eight compressed volumes. Each mobile build expands the same files to JSON before packaging. The search worker loads a single volume at a time and is discarded after each request. Historical locators are applied to exact matching titles in both Epignosis and the on-device book search. Original record IDs and stored locations remain unchanged.
