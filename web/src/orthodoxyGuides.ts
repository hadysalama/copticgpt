import type { Guide } from './library.ts'

// The five chapters follow the reading order in What is Coptic Orthodoxy?
// Each lesson stands on its own when shared, read aloud or opened offline.
type Lesson = {
  id: string
  topic: string
  title: string
  question: string
  terms: string
  answer: string
  passage: string
  reading: string
  practice: string
  anchor?: string
}

type Chapter = { title: string; lessons: Lesson[] }
const chapters: Chapter[] = [
  {
    title: 'Knowing God and ourselves',
    lessons: [
      {
        id: 'revelation',
        topic: 'Foundations',
        title: 'Divine revelation',
        question: 'How can we know God?',
        terms: 'revelation revealed know knowing god creation prophets apostles faith reason authority',
        answer:
          'God takes the first step. Creation bears witness to Him, the prophets spoke His word, and in Jesus Christ we meet the Son who makes the Father known. The apostles handed on what they received, and the Church keeps that witness alive in Scripture, worship and Holy Tradition.',
        passage: 'Hebrews 1:1–2',
        reading: 'Who speaks in both verses? What changes when the author turns to the Son?',
        practice:
          'Bring one question about God to a Gospel story this week. Write down what Jesus says or does that helps you see the Father.',
      },
      {
        id: 'god',
        topic: 'Foundations',
        title: 'Who God is',
        question: 'What does it mean that God is eternal?',
        terms: 'god eternal eternity uncreated attributes essence unchanging goodness love creator simple',
        answer:
          'God has no beginning and depends on nothing for His life. Everything we can see owes its existence to Him. He created freely out of love, and His goodness remains steady through the changes in our lives.',
        passage: 'Psalm 90:1–2',
        reading:
          'This is Psalm 89 in the Septuagint. Why might a prayer about God’s eternity begin with a place to live?',
        practice:
          'Think of a change you are facing. Turn it into a short prayer asking God to be your refuge today.',
      },
      {
        id: 'trinity',
        topic: 'Foundations',
        title: 'The Holy Trinity',
        question: 'What does the Holy Trinity mean for Christians?',
        terms:
          'holy trinity trinitarian one god persons essence father son spirit three proceeds begotten creed',
        answer:
          'The Father, the Son and the Holy Spirit are three distinct, inseparable Persons who share one divine essence. All three are eternal. The Father is unbegotten, the Son is eternally begotten of the Father, and the Holy Spirit proceeds eternally from the Father.',
        passage: 'Matthew 28:19',
        reading:
          'Notice that Jesus speaks of one name. Which three Persons does He name when He sends the disciples to baptize?',
        practice:
          'The next time you hear the Creed, listen for what the Church says about each Person. Take one phrase you want to understand better to a priest or teacher.',
      },
      {
        id: 'creation',
        topic: 'Foundations',
        title: 'Creation',
        question: 'Why does the goodness of creation matter for worship?',
        terms:
          'creation creator cosmos matter material good world body water bread oil wine environment worship',
        answer:
          'God delights in the world He made. Our bodies and the material things around us have a place in our response to His love. Water at baptism, oil at Chrismation, and bread and wine at the Eucharist help us see how God gives grace through His creation.',
        passage: 'Genesis 1:31',
        reading: 'How much of what He has made does God look upon? What does He see?',
        practice:
          'At your next meal, trace one food back to the earth, water and human hands that brought it to you. Give thanks and consider whom you could share it with.',
      },
      {
        id: 'human-person',
        topic: 'Foundations',
        title: 'The image and likeness of God',
        question: 'What does it mean to bear the image of God?',
        terms: 'human person image likeness god dignity freedom soul body grace holiness worth love',
        answer:
          'Every person bears God’s image and has lasting dignity. God gives us freedom and the capacity to love Him and one another. By His grace we grow in His likeness as we learn to love. That calling embraces our whole person, body and soul.',
        passage: 'Genesis 1:26–27',
        reading: 'Whose image gives human life its dignity? Who shares in that gift?',
        practice:
          'Remember someone you tend to overlook. Greet them by name or make time to hear their story. Notice what changes when you give them your full attention.',
      },
      {
        id: 'fall',
        topic: 'Foundations',
        title: 'The fall and sin',
        question: 'What do we inherit from Adam, and what is our responsibility?',
        terms:
          'fall original ancestral sin adam death corruption fallen nature responsibility guilt healing repentance',
        answer:
          'We inherit a human condition wounded by sin, corruption and death. Adam’s own act was his. We answer for our own choices when we turn away from God. Christ offers forgiveness for our sins and healing for the human life we share.',
        passage: 'Romans 5:12–17',
        reading:
          'Follow the words about death and then the words about grace. What does Paul say Christ gives in abundance?',
        practice:
          'Choose one recent action you can honestly take responsibility for. Ask Christ for help, and consider a specific way to make amends.',
      },
    ],
  },
  {
    title: 'Christ and the Holy Mysteries',
    lessons: [
      {
        id: 'incarnation',
        topic: 'Christ',
        title: 'The Incarnation',
        question: 'Why did the Son of God become human?',
        terms: 'incarnation incarnate become human god man flesh word logos christ jesus emmanuel humanity',
        answer:
          'The eternal Son of God took our full humanity from the Virgin Mary. He shared our life without sin, entered death and overcame it. In Him our wounded humanity can be healed, and by grace we can share in His life.',
        passage: 'Hebrews 2:14–17',
        reading:
          'What did Christ share with us? What fear does this passage say can hold a person in slavery?',
        practice:
          'Consider one ordinary human experience, such as weariness or grief, that Jesus knew. Bring that part of your own life to Him in prayer.',
      },
      {
        id: 'christology',
        topic: 'Christ',
        title: 'Christology',
        question: 'What do Copts mean by Miaphysite Christology?',
        terms:
          'miaphysite miaphysitism monophysite monophysitism christology nature natures unity jesus divinity humanity cyril alexandria',
        answer:
          'The Coptic Church follows St. Cyril of Alexandria in confessing the one incarnate nature of God the Word. Jesus Christ is one Person, fully divine and fully human. His divinity and humanity are united without mingling, confusion or change. His humanity remains complete.',
        passage: 'Colossians 2:9',
        reading: 'What does Paul say dwells in Christ, and how does he describe its presence in Him?',
        practice:
          'Picture Jesus growing tired beside a well and offering living water in John 4. Describe both actions in one sentence with Jesus as the subject.',
      },
      {
        id: 'cross',
        topic: 'Christ',
        title: 'The cross',
        question: 'What did Christ accomplish on the cross?',
        terms:
          'cross crucifixion crucified sacrifice atonement victory sin death forgiveness reconciliation father son love',
        answer:
          'Christ freely gave His life for us. His sacrifice brings forgiveness and reconciliation with God. By entering death He broke its power over us. The Father, Son and Holy Spirit act together with one divine will for our salvation.',
        passage: 'John 10:17–18',
        reading:
          'Which words describe Jesus’ freedom in laying down His life? How does He speak of His Father?',
        practice:
          'Read the passage once more as a prayer of thanksgiving. Think of a way to give your time freely to someone this week.',
      },
      {
        id: 'resurrection',
        topic: 'Christ',
        title: 'The resurrection of Christ',
        question: 'Why does the bodily resurrection of Jesus matter?',
        terms: 'resurrection bodily body jesus christ risen rose easter pascha dead tomb disciples hope',
        answer:
          'The crucified Jesus rose bodily. When His frightened disciples saw Him, He invited them to look at His hands and feet. The Church’s hope for our own resurrection rests on what happened to Him. Even our bodies belong in the life God promises.',
        passage: 'Luke 24:36–43',
        reading:
          'What does Jesus do to reassure His friends? Notice the ordinary thing He asks for while they are still amazed.',
        practice:
          'Retell the scene from the viewpoint of a disciple in the room. What detail would you most want to tell a friend?',
      },
      {
        id: 'sacramental-life',
        topic: 'Sacraments',
        title: 'The seven Holy Mysteries',
        question: 'What are the seven sacraments of the Coptic Church?',
        terms: 'seven sacraments sacrament sacramental life holy mysteries signs grace church list',
        answer:
          'The seven Holy Mysteries are Baptism, Chrismation, the Eucharist, Repentance and Confession, Priesthood, Holy Matrimony and Unction of the Sick. Through these visible acts the Holy Spirit truly gives grace. They bring the life of Christ into our beginnings, our relationships, our service and our need for healing.',
        passage: 'Romans 6:3–4',
        reading:
          'Take baptism as one example. What reality does Paul connect with going into the water and rising from it?',
        practice:
          'Choose one Mystery you have witnessed. Describe what you could see, then write a question about the grace the Church asks God to give.',
      },
      {
        id: 'baptism',
        topic: 'Sacraments',
        title: 'Baptism',
        question: 'What happens in Coptic Orthodox baptism?',
        terms:
          'baptism baptize baptized water font immersions immersion born again new birth forgiveness infant infants',
        anchor: 'sacraments',
        answer:
          'In three immersions in the name of the Father, Son and Holy Spirit, the person being baptized is united to Christ’s death and resurrection, receives forgiveness and enters the Church. The Church also baptizes infants, whose parents and sponsors undertake to nurture them in the faith.',
        passage: 'John 3:3–6',
        reading:
          'What kind of birth is Nicodemus thinking about? How does Jesus draw his attention to water and the Spirit?',
        practice:
          'Ask a parent, sponsor or priest how they help someone grow after baptism. Choose one of their examples to remember.',
      },
    ],
  },
  {
    title: 'Entering the life of the Church',
    lessons: [
      {
        id: 'chrismation',
        topic: 'Sacraments',
        title: 'Chrismation',
        question: 'What is Chrismation, and why use Myron after baptism?',
        terms:
          'chrismation confirmation anoint anointed myron miron mayron chrism oil seal after baptism gift holy spirit',
        anchor: 'sacraments',
        answer:
          'In Chrismation, also called Confirmation, a priest anoints the newly baptized person with holy Myron oil. The Church celebrates this Mystery immediately after baptism. The anointing gives the gift and seal of the Holy Spirit for the Christian life ahead.',
        passage: '2 Corinthians 1:21–22',
        reading:
          'Find the images of anointing and sealing in Paul’s words. Who acts, and where is the Spirit given?',
        practice:
          'Think about how you use your hands and your voice. Ask the Holy Spirit to guide one task or conversation today.',
      },
      {
        id: 'eucharist',
        topic: 'Sacraments',
        title: 'The Eucharist',
        question: 'What do we receive in the Eucharist?',
        terms: 'eucharist holy communion receive body blood real presence christ bread wine cup sacrament',
        anchor: 'sacraments',
        answer:
          'In Holy Communion we truly receive the Body and Blood of Jesus Christ. This Mystery is at the heart of the Divine Liturgy. Christ unites us to Himself and gathers many people into one Body. A priest can help you understand how to prepare for Communion.',
        passage: '1 Corinthians 10:16–17',
        reading:
          'Paul moves from the cup and the bread to the people gathered together. What connects these two parts of his teaching?',
        practice:
          'At the next Liturgy, listen for a prayer offered on behalf of others. Carry one of those people or needs into your prayers at home.',
      },
      {
        id: 'confession',
        topic: 'Sacraments',
        title: 'Repentance and Confession',
        question: 'Why do Coptic Christians confess to a priest?',
        terms:
          'repentance confession confess sins priest absolution forgiveness guidance father confessor confessing',
        anchor: 'sacraments',
        answer:
          'In this Mystery we confess our sins to God in the presence of a priest. Christ grants forgiveness. The priest prays the absolution and offers guidance for a changed life. Repentance continues as we turn back to God in the choices we make afterward.',
        passage: 'John 20:21–23',
        reading: 'What gift and responsibility does the risen Christ entrust to His disciples?',
        practice:
          'Before confession, make a little quiet time to consider one pattern you want Christ to heal. If you are new to confession, ask a priest to explain the service privately.',
      },
      {
        id: 'baptism-discernment',
        topic: 'Newcomers',
        title: 'Preparing for baptism',
        question: 'How do I discern whether to become Coptic Orthodox?',
        terms:
          'discernment catechism catechumen convert conversion join adult baptism baptized before prepare become pressure marriage relationship',
        answer:
          'An adult exploring the Church can meet a priest and begin catechesis, a time of learning, prayer and discernment. Someone preparing for reception is called a catechumen. Take time to make a free decision rooted in Christ. Share any previous baptismal history with the priest so he can guide you.',
        passage: 'Luke 9:23',
        reading:
          'What does Jesus ask of a person who wants to follow Him? How often does He say that choice is lived out?',
        practice:
          'Privately list what draws you to Christ, what still puzzles you and any pressure you feel from others. Bring a question of your own to the next conversation.',
      },
      {
        id: 'church',
        topic: 'Church',
        title: 'The Body of Christ',
        question: 'Why does Christian faith need a church community?',
        terms:
          'church community parish people gathering body christ head members belong apostolic fellowship gifts',
        answer:
          'Christ is the Head of the Church. In the Holy Spirit we are joined to Him and to each other as members of His Body. We learn this belonging in shared prayer, teaching, the Eucharist and service. Even the member whose work goes unseen matters to the whole Church.',
        passage: '1 Corinthians 12:21–27',
        reading: 'What happens to the other members when one suffers? What happens when one is honored?',
        practice:
          'Think of someone who quietly makes your parish welcoming. Thank them or ask if you can help with one small task.',
      },
      {
        id: 'tradition',
        topic: 'Church',
        title: 'Holy Tradition',
        question: 'What is Holy Tradition, and how does it relate to Scripture?',
        terms:
          'holy tradition scripture bible custom customs apostolic apostles oral teaching handed down authority culture',
        answer:
          'Holy Tradition is the way the Church hands on the faith received from Christ and His apostles in the Holy Spirit. Scripture is central to that life. The Creed, worship, councils and witness of the saints help us understand it. A local custom, such as the language used in a parish, can vary while the faith remains the same.',
        passage: '2 Thessalonians 2:15',
        reading: 'What two ways of receiving apostolic teaching does Paul name?',
        practice:
          'Choose a phrase in the Creed. Ask a teacher where it appears in Scripture and listen for the same teaching in a prayer of the Liturgy.',
      },
    ],
  },
  {
    title: 'Scripture, saints, and worship',
    lessons: [
      {
        id: 'scripture',
        topic: 'Scripture',
        title: 'The canon of Scripture',
        question: 'Why does the Coptic canon of Scripture include Wisdom and Sirach?',
        terms:
          'scripture bible canon books old testament septuagint greek deuterocanonical deuterocanon apocrypha wisdom sirach',
        answer:
          'The canon is the collection of books the Church receives as inspired Scripture. The Coptic Church draws on the ancient Greek Old Testament tradition known as the Septuagint. Its Scriptures include Wisdom and Sirach among the books often called deuterocanonical. This is one reason the contents pages of Bibles can differ.',
        passage: '2 Timothy 3:14–17',
        reading: 'What has Timothy learned from the sacred writings? What do they equip him to do?',
        practice:
          'Look for Wisdom and Sirach in an Orthodox Bible. Ask a teacher to suggest a passage from one of them to read together.',
      },
      {
        id: 'councils',
        topic: 'History',
        title: 'The three Ecumenical Councils',
        question: 'Which Ecumenical Councils does the Coptic Church receive?',
        terms:
          'ecumenical councils three how many nicaea nicea constantinople ephesus creed trinity athanasius cyril 325 381 431',
        answer:
          'The Coptic Orthodox Church receives three Ecumenical Councils. Nicaea in 325 defended the divinity of the Son. Constantinople in 381 affirmed the divinity of the Holy Spirit. Ephesus in 431 defended the unity of Christ and the title Theotokos for St. Mary.',
        passage: 'Acts 15:22–28',
        reading:
          'Long before these councils, the apostles and elders gathered in Jerusalem. How did they describe their decision to the churches?',
        practice:
          'Make three cards with the cities on one side and the dates and decisions on the other. Which teaching do you recognize when you hear the Creed?',
      },
      {
        id: 'mary',
        topic: 'Saints',
        title: 'St. Mary, the Theotokos',
        question: 'Why do Copts call St. Mary the Mother of God?',
        terms:
          'mary virgin saint theotokos god bearer mother god christ jesus honor veneration prayers ever virgin',
        answer:
          'The title Theotokos means God-bearer, or Mother of God. It tells us who her Son is. The eternal Word took real humanity from St. Mary, and the child she bore is God incarnate. His divinity is eternal. We honor her faithful response to God and ask for her prayers. Worship belongs to God alone.',
        passage: 'Luke 1:38–45',
        reading:
          'Listen to Mary’s answer and then to Elizabeth’s greeting. How does Elizabeth describe the child Mary carries?',
        practice:
          'Recall a moment when trusting God was difficult. What can you learn from the way St. Mary answered Him?',
      },
      {
        id: 'saints',
        topic: 'Saints',
        title: 'The communion of saints',
        question: 'Why do we ask the saints to pray for us?',
        terms:
          'saints intercede intercession prayers pray living communion witnesses heaven departed ask friends',
        answer:
          'Christ is the source of our salvation. The saints are alive in Him and belong to His Body with us. We ask for their prayers out of the same love that leads us to ask a friend at church to pray for us. Their lives also show us ways to follow Christ.',
        passage: 'Hebrews 12:1–2',
        reading: 'Who surrounds the runners in this image? On whom are they asked to fix their eyes?',
        practice:
          'Read about one saint in the Synaxarium. Name a virtue you see in that life and choose a small way to practice it today.',
      },
      {
        id: 'icons',
        topic: 'Church',
        title: 'Icons and the Incarnation',
        question: 'Why do Orthodox Christians honor icons?',
        terms: 'icons icon images pictures veneration honor worship idolatry bow kiss incarnation saints',
        answer:
          'An icon is a sacred image. The Son of God truly became visible in our humanity, so the Church can portray Christ. An icon of a saint helps us remember a life shaped by Him. The honor given to the image is directed to the person it depicts. We worship God alone.',
        passage: 'John 1:14',
        reading: 'What does John say happened to the Word? What did the witnesses see?',
        practice:
          'Take a quiet look at an icon of Christ. Which detail draws your attention? Turn that observation into a prayer addressed to Him.',
      },
      {
        id: 'prayer',
        topic: 'Prayer',
        title: 'Learning to pray',
        question: 'Can written prayers help me pray?',
        terms:
          'prayer written prayers words psalms lord father heart jesus pray distracted repetition difficult',
        answer:
          'Yes. Jesus gave His disciples words to pray together. The Psalms and the prayers of the Agpeya can give us language for gratitude, sorrow and repentance. Give one line your attention. When your mind wanders, gently return to Christ.',
        passage: 'Matthew 6:9–13',
        reading:
          'Which requests in the Lord’s Prayer concern God’s name and kingdom? Which express everyday needs?',
        practice:
          'Pray one request slowly. Include someone who shares that need each time you say the word “our”.',
      },
    ],
  },
  {
    title: 'Walking with Christ through life',
    lessons: [
      {
        id: 'fasting',
        topic: 'Daily life',
        title: 'Fasting and mercy',
        question: 'Why do Coptic Orthodox Christians fast?',
        terms: 'fast fasting food meals lent abstinence coptic christians church mercy giving prayer',
        answer:
          'Fasting helps us learn to depend on God and make room for prayer, mercy and generosity. The Church’s fasts can change what we eat and when we eat. Ask a priest about a practice suited to your age, health and circumstances.',
        passage: 'Isaiah 58:6–7',
        reading: 'Whose hunger and whose need for shelter does the prophet ask us to notice?',
        practice:
          'Choose a way to share food with someone this week. Set aside a few minutes to pray for the person who will receive it.',
      },
      {
        id: 'spiritual-warfare',
        topic: 'Daily life',
        title: 'Spiritual warfare',
        question: 'How can I face a recurring temptation?',
        terms:
          'spiritual warfare temptation temptations passions habits evil struggle watchfulness sin discernment',
        answer:
          'A habit can feel strongest just before we act on it. Christian watchfulness means learning to recognize that moment and turning to Christ for help. Prayer, Scripture, repentance and the sacraments sustain us in the struggle. A father of confession can help us see patterns and begin again.',
        passage: 'Ephesians 6:10–18',
        reading:
          'Which parts of the armor does Paul connect with truth, faith and peace? What does he ask us to do for others?',
        practice:
          'Think of a situation where you often lose patience. Plan a brief pause and a prayer for help before your next reply.',
      },
      {
        id: 'salvation',
        topic: 'Christ',
        title: 'Grace and salvation',
        question: 'How do grace, faith and good works fit together in salvation?',
        terms:
          'salvation saved grace faith good works synergy theosis cooperation healing forgiveness union god',
        answer:
          'Salvation is God’s gift in Christ. He forgives, heals and frees us from death. We respond freely to His grace through faith, repentance and love. The Church calls this cooperation synergy. Sharing in God’s life by grace is called theosis. We remain human as He makes us holy.',
        passage: 'Ephesians 2:8–10',
        reading: 'What comes as a gift? Where do good works enter the passage?',
        practice:
          'Think of one kindness you received freely. Ask God to help you offer a kindness to someone who cannot repay you.',
      },
      {
        id: 'last-things',
        topic: 'Christ',
        title: 'The age to come',
        question: 'What do Coptic Christians believe about death and judgment?',
        terms:
          'death judgment judgement last things eternal life afterlife resurrection second coming hope heaven age world',
        answer:
          'At death body and soul are separated, and the person remains known to God. Christ will come again, raise the dead bodily and judge the world in truth. The Church takes our freedom to reject His love seriously. Our hope of eternal life rests in the risen Lord.',
        passage: 'Matthew 25:34–40',
        reading:
          'Which ordinary acts of mercy surprise the people in this scene? Where does Christ say they met Him?',
        practice:
          'Choose one person who may be hungry, lonely or far from home. Make a small plan to care for them this week.',
      },
      {
        id: 'daily-life',
        topic: 'Daily life',
        title: 'Life after baptism',
        question: 'How can I live my faith after baptism?',
        terms:
          'life after baptism baptized daily christian faith grow growth fruit spirit faithful practice parish work school',
        answer:
          'Baptism begins a life of growing in Christ. Confession, Holy Communion, prayer and learning nourish it. At work or at home that same life takes shape in honest speech, patience and hospitality. When you fall, return to Christ and ask for help.',
        passage: 'Galatians 5:22–23',
        reading:
          'Read the fruits of the Spirit slowly. Which one do you most need in a relationship right now?',
        practice:
          'Choose a way to practice that virtue in your next conversation. At the end of the day, give thanks for any small beginning.',
      },
      {
        id: 'history',
        topic: 'History',
        title: 'Church history',
        question: 'How did the Coptic Church begin and grow?',
        terms:
          'history coptic church begin origin alexandria egypt apostles mark pentecost growth spread diaspora migration',
        anchor: 'history',
        answer:
          'The Coptic Church traces its apostolic beginnings in Alexandria to St. Mark. Generations of Egyptian Christians passed on the faith through worship, teaching, martyrdom and monastic life. In more recent times migration has brought Coptic parishes to many countries.',
        passage: 'Acts 2:5–11',
        reading:
          'Find Egypt among the places named at Pentecost. What do the people from so many regions hear?',
        practice:
          'Ask someone in a parish how that community began. Add one local date or story to what you have learned about the Church in Egypt.',
      },
    ],
  },
  {
    title: 'Sacraments and spiritual care',
    lessons: [
      {
        id: 'priesthood',
        topic: 'Sacraments',
        title: 'Priesthood',
        question: 'What does ordination mean in the Coptic Church?',
        terms:
          'priesthood ordination ordained bishop bishops priest priests deacon deacons succession ministry hands apostolic service',
        anchor: 'sacraments',
        answer:
          'In ordination the Church prays and lays hands on those set apart for ministry. Bishops, priests and deacons each have a calling to serve. Through apostolic succession the Church continues the ministry entrusted by Christ to His apostles.',
        passage: '2 Timothy 1:6–7',
        reading:
          'What does Paul remind Timothy to do with the gift he received through the laying on of hands?',
        practice:
          'Watch how a priest and a deacon serve the congregation at the Liturgy. Pray for them by name and ask about one part of their service.',
      },
      {
        id: 'matrimony',
        topic: 'Sacraments',
        title: 'Holy Matrimony',
        question: 'Why is marriage a sacrament?',
        terms: 'marriage holy matrimony wedding crowning husband wife spouses love fidelity sacrament care',
        anchor: 'sacraments',
        answer:
          'In Holy Matrimony a man and a woman are united in Christ. They receive grace for a shared life of fidelity, tenderness and mutual care. The love of Christ for His Church gives married life its pattern and calls both spouses toward holiness.',
        passage: 'Ephesians 5:25–29',
        reading:
          'What actions does Paul use to describe the love of Christ? What would that kind of care look like in a household?',
        practice:
          'Think of an ordinary task that often goes unseen in a home. Find a way to share the work or thank the person who does it.',
      },
      {
        id: 'unction',
        topic: 'Sacraments',
        title: 'Unction of the Sick',
        question: 'What is the anointing of the sick?',
        terms:
          'unction anointing sick illness healing oil kandil kandeel prayers priest forgiveness strength',
        anchor: 'sacraments',
        answer:
          'In Unction of the Sick, a priest prays over the person who is ill and anoints them with oil. The Church asks Christ for healing of body and soul, forgiveness and strength. A family or parish member can contact the priest to request a visit.',
        passage: 'James 5:14–15',
        reading: 'Whom does James call to gather around the sick person? What do they do together?',
        practice:
          'Ask someone who is ill what support they would welcome. A meal, a quiet visit or help with an errand may be a fitting way to accompany your prayers.',
      },
      {
        id: 'visitors-communion',
        topic: 'Newcomers',
        title: 'Visitors and Holy Communion',
        question: 'Can a visitor receive Holy Communion?',
        terms:
          'visitor visitors communion eucharist receive take allowed participate non orthodox prepared members first time visiting eligibility',
        anchor: 'questions',
        answer:
          'Everyone is welcome to worship. Holy Communion expresses a shared sacramental faith and is received by prepared members of the Oriental Orthodox churches in communion with the Coptic Church. If you are unsure about your situation, speak with the priest before approaching. You can stay in your place and pray during Communion.',
        passage: '1 Corinthians 11:26–29',
        reading:
          'What does Paul ask a person to consider before receiving? What does he say the community proclaims together?',
        practice:
          'Ask the priest privately to explain how your church background affects participation and what preparation involves.',
      },
      {
        id: 'father-of-confession',
        topic: 'Church',
        title: 'A father of confession',
        question: 'What is the role of a father of confession?',
        terms:
          'father confession confessor spiritual father guidance priest role trust regular support abouna',
        anchor: 'topic-daily-life',
        answer:
          'A father of confession is a priest who hears your confession, prays the absolution and offers continuing spiritual guidance. Regular conversations can help him understand your circumstances and help you notice where you are growing or struggling. Trust and honest communication matter.',
        passage: 'James 5:16',
        reading:
          'What does James place alongside confession? How might praying for another person shape the way we listen to them?',
        practice:
          'If you are looking for guidance, ask a priest how to arrange a private conversation. You can begin by asking what to expect and how the two of you would stay in touch.',
      },
      {
        id: 'theosis',
        topic: 'Christ',
        title: 'Theosis',
        question: 'What does theosis mean?',
        terms:
          'theosis deification divinization divine life nature grace union participation holiness image likeness',
        anchor: 'topic-incarnation',
        answer:
          'Theosis means sharing in God’s life by grace. The eternal Son took our humanity and united it to Himself. We remain human and grow in holiness through communion with Christ. The difference can be seen in ordinary choices, such as learning patience with a difficult person.',
        passage: '2 Peter 1:3–8',
        reading: 'What has God given us? Which qualities does Peter ask us to cultivate in response?',
        practice:
          'Choose one quality from the passage. Ask God for it in prayer, then look for a specific occasion to practice it before the day ends.',
      },
    ],
  },
  {
    title: 'Your first visit',
    lessons: [
      {
        id: 'introduction',
        topic: 'Newcomers',
        title: 'The Coptic Orthodox Church',
        question: 'What is Coptic Orthodoxy?',
        terms:
          'coptic orthodoxy orthodox church christianity introduction faith basics beliefs egyptian christians believe',
        anchor: 'start',
        answer:
          'Coptic Orthodoxy is the Christian faith lived in the Coptic Orthodox Church, an Oriental Orthodox church with roots in Egypt. The Church traces its beginnings in Alexandria to St. Mark. At its heart is Jesus Christ, the incarnate Son of God, crucified and risen. Copts gather for Scripture, prayer and the Eucharist and seek to serve their neighbors.',
        passage: 'Acts 2:42',
        reading:
          'What practices gave the first Christians a life together? Which one would you like to understand first?',
        practice:
          'Choose one question about what Copts believe or how they worship. Bring it to a parish visit or follow it into the next study guide.',
      },
      {
        id: 'welcome',
        topic: 'Newcomers',
        title: 'Egyptian roots and a welcome for everyone',
        question: 'Do I need to be Egyptian to become Coptic Orthodox?',
        terms:
          'egyptian nationality ethnic ethnicity welcome belonging background coptic meaning roots egypt everyone newcomer',
        anchor: 'questions',
        answer:
          'No. The word Coptic reflects the Church’s Egyptian roots. People of every nationality are welcome to visit, learn and seek a life in Christ. You can bring your own language, background and honest questions.',
        passage: 'Ephesians 2:17–22',
        reading:
          'What words does Paul use for the people who were once strangers? What picture of belonging stays with you?',
        practice:
          'If you are visiting, tell someone it is your first time. If this is already your parish, offer a newcomer a seat beside you and introduce yourself.',
      },
      {
        id: 'visit',
        topic: 'Newcomers',
        title: 'Visiting the Divine Liturgy',
        question: 'Can I visit a Coptic service if I am just curious?',
        terms:
          'visit visiting visitor curious first time attend sunday service liturgy stand sit church parish what expect',
        anchor: 'visit',
        answer:
          'Yes. You are welcome to attend the Divine Liturgy while you are still exploring. Check the parish’s service time and allow time for Scripture, prayer and the Eucharist. Stand or sit as you are able. You can listen and observe, including during Communion, and ask questions afterward.',
        passage: 'John 1:35–39',
        reading: 'What question does Jesus ask the two disciples? How do they begin spending time with Him?',
        practice:
          'Before going, ask the parish where to meet someone who can help you follow the service. Afterward, share one thing that caught your attention.',
      },
      {
        id: 'languages',
        topic: 'Newcomers',
        title: 'Languages in the Liturgy',
        question: 'Will I understand the service if I only speak English?',
        terms:
          'language languages understand service english coptic arabic translation service book follow liturgy responses',
        anchor: 'questions',
        answer:
          'The language varies by parish and sometimes by service. Many parishes use English alongside Coptic, Arabic or another local language. A service book with parallel texts can help. Repeated responses give you a place to join in as the prayers become familiar.',
        passage: '1 Corinthians 14:15–16',
        reading:
          'How does Paul connect understanding with praying and singing? What helps another person join in?',
        practice:
          'Ask which service has the most English. Learn one repeated response and listen for the prayer that comes just before it.',
      },
      {
        id: 'senses',
        topic: 'Newcomers',
        title: 'Prayer with the senses',
        question: 'Why are there incense, icons and chanting in church?',
        terms: 'incense censer smell chant chanting hymns icons senses worship liturgy singing reverence',
        anchor: 'questions',
        answer:
          'Coptic worship involves our whole person. Incense accompanies prayer, icons recall Christ and His saints, and chanting gives the congregation a way to pray with one voice. Our eyes, ears and voices can all help us turn toward God.',
        passage: 'Revelation 5:8–9',
        reading: 'What do the bowls of incense represent in this vision? What sound follows?',
        practice:
          'At your next visit, follow just one sung response. Ask what the words mean and notice the moment in the service when everyone sings it.',
      },
      {
        id: 'explore',
        topic: 'Newcomers',
        title: 'Beginning to explore',
        question: 'Where do I start exploring Coptic Orthodoxy?',
        terms:
          'newcomer start explore exploring first steps basics introduction coptic orthodoxy catechesis catechism learn questions',
        anchor: 'start',
        answer:
          'Begin with Jesus Christ. Read a short passage from a Gospel, visit a parish and take your questions to a priest. You can ask about catechism, a time to learn the faith and pray as you discern your next step. You have time to listen and learn.',
        passage: 'Acts 8:30–35',
        reading:
          'What does the traveler ask Philip? Where does Philip begin when he speaks to him about Jesus?',
        practice:
          'Choose a Gospel story and write down one question in your own words. Bring that question to a priest, a study group or a trusted teacher.',
      },
    ],
  },
  {
    title: 'Egypt and the Church through time',
    lessons: [
      {
        id: 'martyrs',
        topic: 'History',
        title: 'The Era of the Martyrs',
        question: 'Why does the Coptic calendar count from AD 284?',
        terms: 'calendar dates martyr martyrs era am year 284 diocletian persecution witness nayrouz nayruz',
        anchor: 'history',
        answer:
          'The Coptic calendar counts its years from AD 284, when the Roman emperor Diocletian began his reign. The Church calls this the Era of the Martyrs. Remembering the Christians who bore witness to Christ through persecution has become part of how Copts tell time.',
        passage: 'Hebrews 12:1–3',
        reading:
          'How does the memory of witnesses help the reader persevere? Where does the passage direct our attention when we grow weary?',
        practice:
          'Find today’s Coptic date and open its commemoration in the Synaxarium. Look for a detail that shows how someone remained close to Christ.',
      },
      {
        id: 'desert',
        topic: 'History',
        title: 'Egyptian monasticism',
        question: 'What drew the Desert Fathers to the Egyptian wilderness?',
        terms:
          'desert fathers mothers monasticism monks monasteries egypt anthony pachomius scetis shiheet wadi natrun bishoy solitude',
        anchor: 'history',
        answer:
          'Christians sought a life centered on prayer, repentance and devotion to Christ. Egyptian monasticism took shape in the third and fourth centuries. St. Anthony is remembered for his life of solitude, and St. Pachomius for organizing communities where monks shared prayer and work.',
        passage: 'Mark 1:35–39',
        reading: 'Where does Jesus go before daybreak? What does He do when the disciples find Him?',
        practice:
          'Find a quiet place for a few minutes of prayer. As you return to the people around you, notice one opportunity to serve.',
      },
      {
        id: 'chalcedon',
        topic: 'History',
        title: 'The Council of Chalcedon',
        question: 'Why did Chalcedon become a dividing point in 451?',
        terms:
          'chalcedon chalcedonian nonchalcedonian 451 division schism cyril alexandria miaphysite christology nature natures councils',
        anchor: 'history',
        answer:
          'A disagreement over how to confess the union of Christ’s divinity and humanity at the Council of Chalcedon in 451 developed into a lasting division. The Coptic Church receives the first three Ecumenical Councils and follows St. Cyril of Alexandria in confessing one incarnate Word, fully divine and fully human.',
        passage: 'John 1:14',
        reading: 'Who becomes flesh? What does John say the witnesses saw in Him?',
        practice:
          'Put Ephesus in 431 and Chalcedon in 451 on a timeline. Ask a teacher how each council approached the question of who Jesus is.',
      },
      {
        id: 'oriental-orthodoxy',
        topic: 'Newcomers',
        title: 'Oriental and Eastern Orthodoxy',
        question: 'Is Coptic Orthodoxy the same as Eastern Orthodoxy?',
        terms:
          'oriental eastern orthodox orthodoxy difference same greek russian armenian syriac ethiopian eritrean malankara family',
        anchor: 'questions',
        answer:
          'They are distinct families of churches with much of their early Christian inheritance in common. The Coptic Church belongs to the Oriental Orthodox family alongside the Armenian, Syriac, Ethiopian, Eritrean and Malankara Orthodox churches. Historical divisions remain, and theological dialogue continues.',
        passage: 'John 17:20–23',
        reading:
          'Whom does Jesus include in His prayer beyond the disciples present with Him? What does He ask for them?',
        practice:
          'Look at the name and church affiliation on a local parish website. Ask a priest which resources best explain the Coptic tradition.',
      },
      {
        id: 'places',
        topic: 'History',
        title: 'Churches and monasteries in Egypt',
        question: 'Which places in Egypt can help me explore Coptic heritage?',
        terms:
          'places sites landmarks egypt cairo hanging church st mary simon tanner cave mokattam bishoy scetis shiheet monastery anthony',
        anchor: 'places',
        answer:
          'Start with St. Mary’s Hanging Church in Old Cairo and the Cave Church of St. Simon the Tanner in Mokattam. For a glimpse of monastic life, look at St. Bishoy’s Monastery in the Wilderness of Shiheet, also called Wadi El Natrun, and the Monastery of St. Anthony in the Eastern Desert.',
        passage: 'Acts 2:42–47',
        reading:
          'Which activities hold this early Christian community together? Which of them might you recognize in a parish today?',
        practice:
          'Find one of these sites on a map. Imagine the daily needs of the people who gather there. Offer a prayer for that community.',
      },
      {
        id: 'diaspora',
        topic: 'History',
        title: 'The Church across generations',
        question: 'How did Coptic communities carry the faith beyond Egypt?',
        terms:
          'diaspora migration history egypt parishes global church world language culture generations continuity',
        anchor: 'history',
        answer:
          'Through centuries of changing conditions in Egypt, including periods of persecution and relative stability, families, parishes and monasteries sustained the Church’s worship and teaching. Spiritual renewal and migration in the twentieth century helped Coptic communities take root around the world.',
        passage: '2 Timothy 1:3–5',
        reading:
          'Which two people does Paul remember when he speaks of Timothy’s faith? Why might their example matter to Timothy?',
        practice:
          'Ask two generations in a parish which prayers they learned first. Notice where the words or language differ and what they share.',
      },
    ],
  },
]

const source = 'https://whatiscopticorthodoxy.vercel.app/'
const guideId = (lesson: Lesson) => 'wico-' + lesson.id
const lessons = chapters.flatMap(({ lessons }) => lessons)

export const orthodoxyChapters = chapters.map(({ title, lessons }) => ({
  title,
  ids: lessons.map(guideId),
}))

export const orthodoxyReadings = new Map(lessons.map((lesson) => [guideId(lesson), lesson.passage]))

export const orthodoxyGuides: Guide[] = lessons.map((lesson) => ({
  id: guideId(lesson),
  topic: lesson.topic,
  question: lesson.question,
  terms: lesson.terms,
  answer: [lesson.answer, 'Read ' + lesson.passage + '. ' + lesson.reading, lesson.practice].join('\n\n'),
  source: 'What is Coptic Orthodoxy? · ' + lesson.title,
  href: source + '#' + (lesson.anchor ?? 'topic-' + lesson.id),
}))
