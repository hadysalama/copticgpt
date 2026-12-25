# Learn Orthodoxy and Epignosis

Public product review · 24 December 2026

**The most useful design decision is to let readers check the answer.** A question about a verse should lead back to the exact commentary and page. A question about a feast should lead to a dated calendar entry.

## How Learn Orthodoxy describes its service

| Stage | What readers can do | Public evidence |
| --- | --- | --- |
| Start | Ask in English or Arabic, browse catechism topics, look up a saint, or choose a Bible passage. Teaching prompts include lessons and quizzes. | [Home and examples](https://learnorthodoxy.net/) |
| Consult the library | The team credits Fr. Tadros Yacoub Malaty and his disciples. Its sources include seven catechism books, a four-volume English saints encyclopedia, Arabic reference works, commentaries on all 27 New Testament books and texts on worship. | [Sources and credits](https://learnorthodoxy.net/credits) |
| Check the answer | The site says its AI draws on a fixed collection, identifies gaps and gives numbered references to books, volumes and pages. It directs personal spiritual questions to clergy. | [How it works](https://learnorthodoxy.net/) |
| Look up a day | The calendar shows fasts, feasts and commemorations. The team checks its calculations against the Southern US Metropolis calendar and credits Katameros for commemorations. Its displayed day changes at 6 p.m. | [Calendar and sources](https://learnorthodoxy.net/calendar) |

These pages describe the intended experience. They leave the model, hosting, database, retrieval method and chat storage unspecified. They also cannot establish how reliably answers match the cited pages.

## How CopticGPT implements a similar flow

This diagram maps the code in this repository. Each online path depends on the services configured for Epignosis.

```mermaid
flowchart TD
    A["Web, iOS or Android"] -->|Study guides| B["On-device answer and reference"]
    A -->|With consent| C["Epignosis"]
    C -->|Search or AI| D["One Pinecone index or a local SQLite snapshot"]
    D --> E["Rank passages and recover page labels"]
    E -->|Book search| L["Answer with references or verification notice"]
    E -->|Ask AI or deep reasoning| F["Select up to five passages and relevant guides"]
    G["Named books"] --> H["Extract text and retain page labels"]
    H --> D
    F -->|Sources available| J["Free OpenRouter text model"]
    J --> K["Check citation numbers against supplied sources"]
    K --> L["Answer with references or verification notice"]
    F -->|No sources| L
```

For hosted retrieval, one Pinecone request combines full-text and multilingual semantic rankings. The [importer](../scripts/documents.ts) labels each passage by title and PDF page or section. The [server](../epignosis/api.ts) can use [Pinecone](../epignosis/pinecone.ts) or [SQLite](../epignosis/local.ts) for retrieval. The [answer handler](../epignosis/answers.ts) checks citation numbers and rejects unknown references. A valid number alone cannot prove that a passage supports a claim.

## Gaps worth closing first

| Area | Current prototype | Recommended next step |
| --- | --- | --- |
| Source verification | Readers see a title and a location. A PDF page can differ from the printed page. | Record edition, volume and both page numbers where available. Link to the authorized source and test each claim against that page. |
| Bilingual study | AI instructions support Arabic. The [on-device guides](../web/src/library.ts) use English keywords. | Add Arabic guides and a right-to-left interface. Have bilingual reviewers check paired questions against their respective editions. |
| Structured lookup | General search can confuse adjacent verses or similarly named saints. | Index Scripture by book, chapter and verse range. Give each saint an identifier and English and Arabic name variants. |
| Calendar | The [app](../web/src/client.ts) converts the local civil date to a Coptic date. | Use a reviewed calendar for commemorations and fasting guidance. Label the day boundary and test feast transitions before and after it. |
