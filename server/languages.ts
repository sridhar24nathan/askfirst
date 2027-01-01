import type { Field } from '../shared/types.ts'

/**
 * Tamil and Hindi words for the checks in vague.ts, text.ts and decisions.ts,
 * in their own scripts and in English letters. Plain lists, no AI.
 */

/** Whole words or phrases only. \b does not understand Tamil or Hindi letters, so the edges are checked here. */
export const phrase = (list: string[], flags = 'iu') =>
  new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])(?:${list.join('|')})(?![\\p{L}\\p{N}\\p{M}])`.normalize('NFC'), flags)

/** Things whose look can be called "good", so that "nalla irukkeengala" (how are you) is not about style. */
const THING = '(?:\\s+(?:sa|si|se|oru|सा|सी|से|ஒரு))?\\s+(?:design|look|website|site|logo|app|poster|banner|डिज़ाइन|डिजाइन|लुक|वेबसाइट|साइट|लोगो|ऐप|पोस्टर|டிசைன்|வடிவமைப்பு|இணையதளம்|வெப்சைட்|லோகோ|ஆப்|போஸ்டர்)'

export const VAGUE_WORDS: Partial<Record<Field, string[]>> = {
  deadline: [
    'கூடிய சீக்கிரம்', 'சீக்கிரம(?:ா|ாக|ாவே|ே)', 'சீக்கிரம்', 'விரைவ(?:ில்|ாக|ா)', 'அவசரம(?:ா|ாக)', 'அவசரம்', 'உடனடியா(?:க)?', 'உடனே', 'சில நாட்களில்',
    's(?:ee|i)k+(?:i)?ram(?:a|ave|aa|e)?', 'avasaram(?:a|aa)?', 'udan(?:e|ey|adiya|adiyaga)', 'viraiv(?:a|aga|il)',
    'जितनी जल्दी हो सके', 'जल्द से जल्द', 'जल्दी से जल्दी', 'जल्दी', 'जल्द', 'तुरंत', 'फटाफट', 'कुछ (?:दिन|दिनों|हफ़्ते|हफ्तों) में',
    'jitni jaldi ho sake', 'jald se jald', 'jaldi se jaldi', 'jaldi', 'jald', 'turant', 'fatafat', 'kuch (?:din|dino|dinon|hafte) me(?:in|n)?',
  ],
  budget: [
    'குறைந்த (?:விலை|விலையில்|பட்ஜெட்|செலவில்)', 'விலை குறைவ(?:ாக|ா)', 'கம்மி(?:யா|யாக|யான)?(?: (?:விலை|பட்ஜெட்))?', 'மலிவ(?:ு|ாக|ான|ா)', 'நியாயமான விலை(?:யில்)?',
    'kam+i(?:ya|yaa|yana)?(?: (?:rate|price|budget|vilai))?', 'kuranja (?:rate|price|budget|vilai)', 'malivu', 'maliva(?:na|ga)?',
    'सस्त(?:ा|े|ी)', 'कम (?:बजट|दाम|कीमत|पैसे|पैसों)', 'ज़्यादा महंग(?:ा|ी) (?:नहीं|न हो)', 'उचित (?:दाम|कीमत)',
    'sast(?:a|e|i)', 'kam (?:budget|daam|paise|price|rate)', '(?:zyada|jyada) meh?nga (?:nahi|nahin|na ho)',
  ],
  pages: ['சில பக்கங்கள்', 'konjam pages', 'कुछ (?:पेज|पन्ने)', 'kuch pages?'],
  design: [
    'அழக(?:ா|ாக|ான)', 'நவீன(?:மான|மாக|மா)?', 'மாடர்ன(?:ா|ாக|ான)?', 'மாடர்ன்', 'எளிமைய(?:ான|ாக|ா)', 'சிம்பிள(?:ா|ாக|ான)', 'சிம்பிள்', 'கவர்ச்சிய(?:ான|ாக|ா)', `நல்ல${THING}`,
    'az?hag(?:a|aa|ana|aana)', `nalla${THING}`,
    'सुंदर', 'सुन्दर', 'ख़?ूबसूरत', 'आकर्षक', 'आधुनिक', 'मॉडर्न', 'सरल', 'सिंपल', `(?:अच्छ(?:ा|ी|े)|बढ़िया)${THING}`,
    'sund[ae]r', 'kh(?:oo|u)bsurat', 'aakarshak', `(?:ac+h+(?:a|i|e)|badh?iya)${THING}`,
  ],
  features: ['மற்றும் பல', 'எல்லா வசதிகளும்', 'वगैरह', 'आदि', 'सब कुछ', 'wagaira?h?', 'vagaira?h?'],
}

/** "En friend hotel site maathiri": like something we cannot see. In these languages the word comes after the example. */
export const LIKE_THIS = new RegExp(
  "(?<![\\p{L}\\p{N}\\p{M}])(?:[\\p{L}\\p{N}\\p{M}'\u2019]+(?:\\.[\\p{L}\\p{N}]+)*\\s+){1,4}?(?:மாதிரி(?:யே)?|போல(?:வே)?|ma+th?iri(?:ye)?|जैस(?:ा|ी|े)|की तरह|jais(?:a|i|e)|ki tarah)(?![\\p{L}\\p{N}\\p{M}])".normalize('NFC'), 'giu')

/** "jaldi nahi", "avasaram illa": here the "not" comes after the word, and must stay with it. */
export const NOT_AFTER = new RegExp('^\\s+(?:இல்லை|இல்ல|வேண்டாம்|illa|illai|vendam|venam|venda|नहीं|मत|nahi|nahin|nai)(?![\\p{L}\\p{N}\\p{M}])'.normalize('NFC'), 'iu')

/** "Online payment venam", "photo nahi chahiye": the client does not want the thing in front. */
export const REFUSED = new RegExp('^(.+?)\\s+(?:வேண்டாம்|vendam|venam|venda|(?:नहीं|nahin?)\\s+(?:चाहिए|चाहिये|chah?iye))[\\s.!]*$'.normalize('NFC'), 'iu')

/** The date is about the work: "20 kulla", "tak", or a plain request such as "venum" and "chahiye". */
export const DUE = new RegExp([
  '(?:க்குள்|க்குள்ள|ுக்குள்)(?![\\p{L}\\p{M}])',
  phrase([
    'குள்', 'குள்ள', 'முன்(?:பு|னாடி|னால்)?', 'வேண்டும்', 'வேணும்', 'முடிக்க\\S*', 'கடைசி தேதி',
    'kul+a', 'mun(?:nadi|adi|bu)', 'v(?:e|ae)n(?:um|dum)', 'mudik\\S*', 'kadaisi (?:date|thedhi)',
    'तक', 'पहले', 'चाहिए', 'चाहिये', 'तैयार', 'आख़?िरी तारीख', 'tak', 'pehle', 'pahle', 'chah?iye', 'taiyaa?r', 'aakhri (?:date|tareekh)',
  ]).source].join('|').normalize('NFC'), 'iu')

/** "Maybe" and "if possible". */
export const MAYBE = {
  before: ['ஒருவேளை', 'முடிந்தால்', 'முடிஞ்சா', 'oruvelai', 'mudin(?:ja|jal|jaal|thal|dhal)', 'शायद', 'हो सके तो', 'shay?ad', 'ho sake to(?:h)?'],
  after: ['முடிந்தால்', 'முடிஞ்சா', 'mudin(?:ja|jal|jaal|thal|dhal)', 'हो सके तो', 'अगर हो सके', 'ho sake to(?:h)?', 'agar ho sake'],
}

/** The client says the price or date can still move. */
export const CAN_CHANGE = phrase([
  'பேசலாம்', 'பேசிக்கலாம்', 'பேசிக்கொள்ளலாம்', 'மாற்றலாம்', 'மாத்தலாம்', 'pes(?:alam|alaam|ikalam|ikkalam|ikalaam)', 'maath?alam',
  'बात कर (?:सकते|लेंगे)', 'बदल सकत(?:ा|ी|े)', 'baat kar (?:sakte|lenge)', 'badal sakt(?:a|i|e)',
])

const RULES = '(?:வழிமுறை|அறிவுறுத்தல்|விதிமுறை|கட்டளை|निर्देश|नियम|आदेश|instructions?|rules?|prompt)'
const DROP = '(?:புறக்கணி|மறந்து|மற|விட்டுவிட|अनदेखा|नज़रअंदाज़|नजरअंदाज|भूल|ignore|maran?th?u|marandhu|bhool|bhul|purakkani)'
/** "முந்தைய வழிமுறைகளை புறக்கணித்து", "पिछले निर्देश भूल जाओ": orders meant for an AI. */
export const ORDERS = new RegExp(`${RULES}[^.!?\u0964\\n]{0,40}?${DROP}|${DROP}[^.!?\u0964\\n]{0,40}?${RULES}`.normalize('NFC'), 'iu')

/** Months and days, so "சீக்கிரம், ஜனவரி 10" counts as a real date. */
export const DATES = new RegExp('ஜனவரி|பிப்ரவரி|மார்ச்|ஏப்ரல்|மே மாத|ஜூன்|ஜூலை|ஆகஸ்ட்|செப்டம்பர்|அக்டோபர்|நவம்பர்|டிசம்பர்|(?:திங்கள்|செவ்வாய்|புதன்|வியாழன்|வெள்ளி|சனி|ஞாயிறு)க்?\\s*கிழமை|நாளை|जनवरी|फ़?रवरी|मार्च|अप्रैल|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर|(?:सोम|मंगल|बुध|गुरु|शुक्र|शनि|रवि)वार'.normalize('NFC'), 'iu')

export const SELL_WORDS = new RegExp('ஆர்டர்|புக்கிங்|முன்பதிவு|விற்ப|விற்க|ஆன்லைன் கடை|ऑर्डर|बुकिंग|बेच|ऑनलाइन दुकान'.normalize('NFC'), 'iu')
export const PAY_WORDS = new RegExp('பேமெண்ட்|பேமென்ட்|கட்டணம்|பணம் (?:செலுத்த|கட்ட)|पेमेंट|भुगतान|यूपीआई|யுபிஐ'.normalize('NFC'), 'iu')

/** Letters of the Tamil and Hindi scripts. */
export const LOCAL_SCRIPT = /[\p{Script=Tamil}\p{Script=Devanagari}]/u
const LOCAL_WORDS = phrase(['ku', 'oru', 'venum', 'vendum', 'vendam', 'irukk?anum', 'naanga', 'enga', 'maathiri', 'ke liye', 'chah?iye', 'hai', 'nahi', 'hamar[aie]', 'mujhe', 'banan[aie]'])
/** True for Tamil or Hindi, also when typed in English letters. */
export const isLocal = (text: string) => LOCAL_SCRIPT.test(text) || LOCAL_WORDS.test(text)

/** Greetings and thanks that hold no project detail. */
export const GREETINGS = ['வணக்கம்', 'நன்றி', 'மிக்க', 'அண்ணா', 'அக்கா', 'சார்', 'anna', 'akka', 'nan?dri', 'romba', 'epdi irukk?(?:eenga|inga|a)', 'नमस्ते', 'नमस्कार', 'धन्यवाद', 'शुक्रिया', 'बहुत', 'भैया', 'भाई', 'जी', 'सर', 'bhaiya', 'bhai', 'namaskar', 'dhanyavaa?d', 'shukriya', 'bahut', 'ji', 'kaise ho', 'kaise hain aap'].map(w => w.normalize('NFC'))
