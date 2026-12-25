import { commentaryReferences } from './commentaryEditions.ts'

const malaty = 'Fr. Tadros Y. Malaty'
const authors = malaty + ' and Deacon Bishoy Boshra Fayez'

// One-based PDF page numbers for the verified openings in these specific
// editions. Each chapter is indexed by its position, starting with chapter 1.
const books = {
  Tobit: {
    title: authors + ' · Tobit (Arabic, 2017 preliminary edition)',
    url: 'https://www.difa3iat.com/69009.html/' + encodeURIComponent('تفسير-سفر-طوبيت-pdf-القمص-تادرس-يعقوب'),
    introduction: 10,
    openings: [28, 37, 57, 73, 88, 99, 119, 127, 138, 143, 148, 155, 175, 183],
  },
  Sirach: {
    title: authors + ' · Sirach (Arabic, expanded 2017 edition)',
    url: 'https://library.awtar-alsama.com/70-139/',
    introduction: 8,
    openings: [
      52, 84, 112, 133, 157, 171, 194, 217, 234, 248, 273, 293, 306, 320, 339, 356, 373,
      391, 417, 433, 452, 468, 484, 501, 519, 534, 545, 561, 577, 588, 599, 615, 628, 640,
      652, 663, 675, 687, 702, 716, 729, 740, 749, 766, 775, 783, 791, 802, 815, 822, 832,
    ],
  },
  '3 Maccabees': {
    title: malaty + ' · Third Maccabees (Arabic, 2009) · Introduction and Scripture',
    url: 'https://library.awtar-alsama.com/70-156/',
    introduction: 3,
    // Pages 14 onward are Scripture. Only Malaty's introduction is commentary.
  },
}

const reflection = {
  title: malaty + ' · May I Know You, Love You, and Acquire You! · Reflection on Sirach 24 (English)',
  url: 'https://ml.coptic-treasures.com/book/may-i-know-you-love-you-and-acquire-you-fr-tadros-malaty/',
}

export const editionTitles: string[] = [...Object.values(books), reflection].map((book) => book.title)

type Opening = { source: string; edition: 'chapter' | 'introduction' | 'reflection'; url?: string }

export function chapterPages(question: string): Opening[] {
  const matched = commentaryReferences(question)
  if (!matched) return []
  const pages = new Map<string, Opening>()
  function add(book: { title: string; url: string }, page: number, edition: Opening['edition']) {
    const source = book.title + ' · p. ' + page
    pages.set(source, { source, edition, url: book.url })
  }

  let includeReflection = false
  for (const { book, chapter } of matched.references) {
    const volume = books[book.en]
    if (!chapter || !('openings' in volume)) {
      add(volume, volume.introduction, 'introduction')
    } else {
      const opening = volume.openings[chapter - 1]
      if (opening) add(volume, opening, 'chapter')
      if (volume === books.Sirach && chapter === 24) includeReflection = true
    }
    if (pages.size === 20) break
  }
  // A devotional reflection should never displace a requested chapter.
  if (includeReflection && pages.size < 20) add(reflection, 1, 'reflection')
  return [...pages.values()]
}
