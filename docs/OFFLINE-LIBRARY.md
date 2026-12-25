# Search books on this device

The study guides, Bible, calendar and Fathers index come with the [web app](https://copticgpt-test.vercel.app). To read your own copies of the books offline, add a private library file.

## Set up

1. On iPhone, add CopticGPT to the Home Screen and open it there before importing. Use the same app or browser and the same site when you return. Each preview keeps separate storage.
2. Open the menu, choose **Offline tools** and expand **My offline books**.
3. Tap **Import library from Files**. Use your own copy of `library.e5pack` for the full search options or `library.jsonl.gz` for text search. Neither the spreadsheet catalog nor a model file contains the library.
4. Keep the app open while it checks and indexes the file. Wait for the title count to appear.
5. With an E5 pack, you can also choose **Download search model**. This adds about 158 MB and lets the app look for similar meanings across languages. You can turn it off for a single search with **Include matches by meaning**.
6. Switch to airplane mode with Wi-Fi off, reopen the app and try a search. A separate [chat model](OFFLINE-MODELS.md) is optional.

## Try it

| What you want | What to do |
| --- | --- |
| See the pages cited by the Fathers | Enter **1 John 5:16** or **١ يوحنا ٥:١٦** in My offline books. Expand a source to read the page. |
| Start from a normal answer | Ask **Can you pull all commentary on 1 John 5:16?** and choose **Search my books for 1 John 5:16**. |
| Focus on one commentary | Enter **Fr. Tadros on 1 John 5:16** or **تفسير تادرس على رسالة يوحنا الأولى ٥:١٦** in My offline books. |
| Find passages | In chat enter **Search my books for mercy** or **ابحث في مكتبتي عن الصلاة**. |
| Explain a passage | With a chat model ready, try **Ask my books about mercy**. The model gets a short extract of the first match. Check the original passage before quoting it. |
| Read the results later | Open a passage in offline chat. Save the answer if you want a bookmark. The original edition and page appear with each result. |

A direct Scripture lookup checks the local reference index before running a broad search. It can return up to 25 referenced pages. Some references come from footnotes or editorial notes. They do not all express a writer’s interpretation. Other searches return up to eight excerpts from different titles where possible. Keyword search ignores capitalization, diacritics and Arabic numeral forms. The optional multilingual model adds related matches. It does not translate the source text.

For 1 John 5:16, **all commentary** includes 16 patristic references and three modern pages in the December 25 library. The modern readings are from the [St. Mina collections](https://www.stminahamilton.ca/groups/servants/bible-commentary-books/). Check PDF page 54 in both the English volume of Fr. Tadros and the Arabic volume of Fr. Antonios Fekry, and PDF page 30 in the Fr. Dawood Lamei collection. Page 30 is printed as 232. Other verses have different coverage. If you imported the library before this update, import the same file again to add these page shortcuts.

## Space and privacy

The December 25 snapshot contains 950 titles and 266,004 passages grouped into 53,583 records. The compressed text file takes about 93 MB in Files. The portable E5 file takes about 113 MB and already contains that text. Choose one.

The browser holds about 191 MB of indexed data for text search or 211 MB with vectors. The optional search model brings this to about 369 MB. Allow extra room for the app, browser overhead, the original file, and any voice or chat models. During replacement the original installation remains until the new one passes verification.

Your import and searches run on this device. The app uses the same downloaded Scripture and reference lists for every question. A search model download contacts the model hosts. Following a source link opens an external site. Sharing an answer may disclose the accompanying excerpts. Use only a trusted pack and protect your original file. The library is readable by anyone who has a copy.

**Remove library** deletes the imported text and index. **Remove search model** clears the optional model separately. Remove saved chats, bookmarks and copies in Files separately if needed. The browser can clear its own storage. Keep a backup somewhere private.

## Verify a build

Prepare a verified export using the [private Chroma guide](OFFLINE-CHROMA.md). The browser uses a compact local index over the same verified rows. The desktop tool runs Chroma in Python and uses a local persistent collection.

```sh
npm test
npm run build
node tests/private-editions.ts "$STORE/library.sqlite"
node tests/private-books.cjs
node tests/private-books.cjs --webkit
```

Use the [Playwright setup](ANDROID.md) for the browser checks. The default tests use synthetic records and exercise failed replacements, cancellation, search, reload, saving to chat and removal. Set `BOOK_PACK` to the original private 950-title snapshot for the full checks. Set `SEMANTIC_FILES` to a local directory with the [pinned assets](../web/src/semanticCore.ts) in their original subdirectories to test the multilingual download and a disconnected search with the E5 file.

The separate edition audit reads only titles and locations. On this snapshot it joined all 82,974 indexed patristic citations, including 16 for 1 John 5:16, and the three reviewed modern pages. This verifies the page mapping. It does not establish the completeness of the patristic corpus or the accuracy of an interpretation.

For the optional private four-edition supplement, point `BOOK_PACK` at the expanded archive and
add `--expanded` to each browser command. These checks expect 954 titles and 268,020 passages.
They also check that a chapter opening, an introduction and a short reflection appear under their
own labels. The original 950-title library remains supported. Importing an expanded archive replaces
the previous local library only after the new one passes validation.
