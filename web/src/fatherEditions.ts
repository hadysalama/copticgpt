// Alternate title forms for the same CCEL work and edition in the public bibliography.
// Match the whole title so adjacent works or other editions never supply a page.
const editions = new Map([
  [
    'Augustine of Hippo · Lectures or Tractates on the Gospel According to St. John · NPNF I.7',
    'Augustine of Hippo · Tractates on the Gospel of John · NPNF I.7',
  ],
  [
    'Augustine of Hippo · Ten Homilies on the First Epistle of John · NPNF I.7',
    'Augustine of Hippo · Ten Homilies on the First Epistle of John and Related Extracts · NPNF I.7',
  ],
  [
    'Cyril of Jerusalem · The Catechetical Lectures of S. Cyril · NPNF II.7',
    'Cyril of Jerusalem · Catecheses of Cyril of Jerusalem · NPNF II.7',
  ],
  [
    'John Cassian · The Conferences of John Cassian. Part I. Containing Conferences I-X · NPNF II.11',
    'John Cassian · Conferences I–X · NPNF II.11',
  ],
  [
    'John Cassian · The Conferences of John Cassian. Part II. Containing Conferences XI-XVII · NPNF II.11',
    'John Cassian · Conferences XI–XVII · NPNF II.11',
  ],
  [
    'John Cassian · The Conferences of John Cassian. Part III. Containing Conferences XVIII.-XXIV · NPNF II.11',
    'John Cassian · Conferences XVIII–XXIV · NPNF II.11',
  ],
  [
    "John Chrysostom · Homily on the Passage (Matt. xxvi. 19), 'Father If It Be Possible Let This Cup Pass from Me,' Etc., and Against Marcionists and Manichæans · NPNF I.9",
    'John Chrysostom · Homily on Christ’s Prayer in Gethsemane · NPNF I.9',
  ],
  [
    "John Chrysostom · Homily to Those Who Had Not Attended the Assembly: and on the Apostolic Saying, 'If Thine Enemy Hunger, Feed Him, Etc. (Rom. xii. 20), and… · NPNF I.9",
    'John Chrysostom · Homily to Those Who Had Not Attended the Assembly · NPNF I.9',
  ],
])
export function fatherEdition(title: string) {
  return editions.get(title) ?? title
}
