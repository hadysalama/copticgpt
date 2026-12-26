// A period after an ordinal belongs to the book, including “II. John”.
// Only normalize it before letters. Leave chapter.verse separators intact.
export function normalizeBookNumbers(value: string) {
  return value
    .normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(
      /(^|[^\p{L}\p{N}])(\d+(?:st|nd|rd|th)?|[iv]{1,4}|first|second|third|fourth)\.\s*(?=\p{L})/giu,
      '$1$2 ',
    )
}
