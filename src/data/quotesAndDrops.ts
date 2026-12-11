export interface QuoteDrop {
  id: string;
  tag: string;
  title: string;
  body: string;
  context: 'loading' | 'post_test' | 'both';
}

export const QUOTE_VAULT: QuoteDrop[] = [
  {
    id: 'q1',
    tag: 'Reality Check',
    title: 'Vaibhav Suryavanshi Energy',
    body: 'Dekha Vaibhav Suryavanshi 13-14 ki age me IPL me centuries maar raha hai... aur tu 19 ka hoke 3 ghante baith ke MCQ solve karne me thak raha hai? Lock in ho ja bhai!',
    context: 'both',
  },
  {
    id: 'q2',
    tag: '3-Hour Stamina',
    title: 'First 30 Minutes Rule',
    body: 'Exam ke pehle 30 minute me easy questions uda kar confidence lock kar le. Jab start solid hota hai, agle 2.5 ghante automatic smooth nikalte hain!',
    context: 'loading',
  },
  {
    id: 'q3',
    tag: 'Reels Trap',
    title: 'Dopamine Detox',
    body: 'Insta Reels 2 ghante scroll karne pe bhi battery full lagti hai, par 20 questions ke baad neend aane lagti hai. Aaj apna focus stamina tod de!',
    context: 'loading',
  },
  {
    id: 'q4',
    tag: 'World Champion',
    title: 'Gukesh at 18',
    body: 'D. Gukesh 18 ki age me World Chess Champion bana kyunki usne 5-5 ghante ke boring endgame drills kabhi skip nahi kiye. Tera yeh 3 ghante ka mock wahi match hai.',
    context: 'both',
  },
  {
    id: 'q5',
    tag: 'Topper Hack',
    title: 'Ego Pe Mat Lena',
    body: 'Exam me kisi ek tough question ko ego pe lena sabse mehengi galti hoti hai. 60 second se zyada lage to Mark for Review daba aur aage nikal!',
    context: 'loading',
  },
  {
    id: 'q6',
    tag: 'Virat Chase Mode',
    title: 'Deep Breath In Pressure',
    body: 'Jab paper tough lage, panic mat karna—yaad rakh paper tough sabke liye hota hai. Jo shant rehke 3 ghante tik gaya, rank usi ki hoti hai.',
    context: 'loading',
  },
  {
    id: 'q7',
    tag: 'ISRO Mindset',
    title: 'Fail Fast, Fix Faster',
    body: 'Chandrayaan-2 ke baad ISRO ne haar nahi maani — exact bug analytics nikala aur Chandrayaan-3 seedhe Moon pe land kar diya. Galti analyze karna hi asli power hai.',
    context: 'post_test',
  },
  {
    id: 'q8',
    tag: 'Negative Tax',
    title: 'Blind Tukka Mat Maar',
    body: 'Ek galat tukka sirf -1 nahi le jata, jo +4 aane wala tha wo bhi zero kar deta hai—seedhe 5 marks ka nuksaan! 2 options eliminate ho tabhi risk le.',
    context: 'loading',
  },
  {
    id: 'q9',
    tag: 'MSD Finish',
    title: 'Last Hour Magic',
    body: 'Bahut saare students 2 ghante baad mentally thak jaate hain aur aakhri ghante me silly mistakes karte hain. Paani pee aur last minute tak sharp reh!',
    context: 'loading',
  },
  {
    id: 'q10',
    tag: 'Post-Match',
    title: 'Scorecard Check Time',
    body: 'Itni der batting karne ke baad scoreboard dekhe bina ground se kaun jata hai? Answer Key daal aur dekh asli rank aur XP kitna upar gaya!',
    context: 'post_test',
  },
  {
    id: 'q11',
    tag: 'Spicy Truth',
    title: 'Silent Grind',
    body: 'Result wale din jab doston ke WhatsApp messages aayenge, tab aaj ki yeh shaant 3 ghante ki practice sabse zyada shor machayegi.',
    context: 'both',
  },
  {
    id: 'q12',
    tag: 'Speed Hack',
    title: 'Units & Dimensions Trick',
    body: 'Physics aur Maths ke 25% numericals poora solve karne ki zaroorat hi nahi hoti — options ke units aur extreme values check karke 15 sec me tick lagao.',
    context: 'loading',
  },
  {
    id: 'q13',
    tag: 'Silly Error',
    title: 'Last Line Double-Check',
    body: '"Which of the following is NOT correct?" ko galti se "IS correct" padhne ki aadat har exam me 12-16 marks chura leti hai. Dhyan se padhna!',
    context: 'loading',
  },
  {
    id: 'q14',
    tag: 'Energy Reset',
    title: '2-Second Micro Break',
    body: 'Har 25 questions ke baad 5 second aankh band karke ek lambi saans le—brain fatigue turant reset hota hai aur calculation mistakes aadhi ho jaati hain.',
    context: 'loading',
  },
  {
    id: 'q15',
    tag: 'Comeback Rule',
    title: 'Low Score = Free Upgrade',
    body: 'Agar aaj mock test tough gaya ho to panic mat kar — aaj jo questions galat huye, unhi ke topics revise karke tu final exam me +30 jump marega.',
    context: 'post_test',
  },
  {
    id: 'q16',
    tag: 'Math Fact',
    title: '1% Daily Compound',
    body: 'Roz sirf 1 mock aur uska honest review karne wala student 30 din baad bina extra coaching ke average crowd se 3x aage hota hai.',
    context: 'both',
  },
  {
    id: 'q17',
    tag: 'Athlete Mindset',
    title: 'Neeraj Chopra Consistency',
    body: 'Neeraj Chopra gold jeetne ke baad bhi next morning 6 AM ground pe training karta hai. Consistency hi average ko extraordinary banati hai.',
    context: 'loading',
  },
  {
    id: 'q18',
    tag: 'No Zero Day',
    title: 'Momentum Locked',
    body: 'Bina test analyze kiye uthna matlab gym jaake bina protein piye wapas aana. Bas 1 minute aur de de, aaj ka effort 100% count hoga!',
    context: 'post_test',
  },
  {
    id: 'q19',
    tag: 'Brain Science',
    title: 'Active Recall Wins',
    body: 'Notes 5 baar padhne se behtar hai ek timed CBT test dena — exam hall ka pressure handle karne ki training sirf real timer ke saath hi aati hai.',
    context: 'loading',
  },
  {
    id: 'q20',
    tag: 'Section Strategy',
    title: 'Pick Your Strongest Turf First',
    body: 'Agar paper sections me bata hai to apna strongest subject pehle attempt karke momentum bana—confidence high hoga to tough section bhi smooth chalega.',
    context: 'loading',
  },
  {
    id: 'q21',
    tag: 'Gen-Z Check',
    title: 'Comparison Kill Switch',
    body: 'Dusron ki rank stories dekh ke demotivate mat ho — apna pichhla test score beat karne pe focus rakh, bas wahi real growth hai.',
    context: 'post_test',
  },
  {
    id: 'q22',
    tag: 'Midnight Grind',
    title: 'Raat Ke Rahi',
    body: 'Raat ko jab poori duniya so rahi hai aur tu dark mode on karke test laga raha hai — bhai yahi discipline kal tere sapne sach karega.',
    context: 'both',
  },
  {
    id: 'q23',
    tag: 'Rough Work Tip',
    title: 'Clean Rough = Fewer Blunders',
    body: 'Rough calculation jaldbazi me ghich-pich likhne se 2 ki jagah 3 padh liya jata hai. Clean rough sheet use kar aur +4 free me bacha!',
    context: 'loading',
  },
  {
    id: 'q24',
    tag: 'Seat Reality',
    title: 'One Seat Is All You Need',
    body: 'Tujhe 10 lakh logon ko nahi harana hai, tujhe sirf apni 1 seat ke liye aaj kal se thoda behtar perform karna hai. Phone silent kar aur lag ja!',
    context: 'loading',
  },
  {
    id: 'q25',
    tag: 'Time Trap',
    title: 'Per-Question Clock',
    body: 'Kaunsa question easy dikh ke 4 minute kha gaya? Answer key submit karte hi Analytics graph seedha us chor question ko pakad lega!',
    context: 'post_test',
  },
  {
    id: 'q26',
    tag: 'Future Flex',
    title: 'Parents Smile Loading',
    body: 'Ek baar imagine kar jab result ke din ghar me khushi ka mahaul hoga. Wo pal aaj ke isi 3 ghante ke focus se banta hai.',
    context: 'both',
  },
];

const SEEN_QUOTES_KEY = 'paper2cbt_seen_quotes_v1';

/**
 * Picks a fresh batch of quotes for the current attempt so the user does NOT
 * see the exact same quotes every time they upload a PDF or finish a test.
 */
export function pickFreshSessionQuotes(
  context: 'loading' | 'post_test',
  count = 8
): QuoteDrop[] {
  const eligible = QUOTE_VAULT.filter(
    (q) => q.context === context || q.context === 'both'
  );

  let seenIds: string[] = [];
  try {
    const raw = localStorage.getItem(SEEN_QUOTES_KEY);
    if (raw) seenIds = JSON.parse(raw) as string[];
  } catch {
    seenIds = [];
  }

  let unseen = eligible.filter((q) => !seenIds.includes(q.id));

  if (unseen.length < count) {
    const otherIds = seenIds.filter((id) => !eligible.some((q) => q.id === id));
    seenIds = otherIds;
    unseen = [...eligible];
  }

  const shuffled = [...unseen];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const picked = shuffled.slice(0, Math.min(count, shuffled.length));

  try {
    const updatedSeen = Array.from(new Set([...seenIds, ...picked.map((p) => p.id)]));
    localStorage.setItem(SEEN_QUOTES_KEY, JSON.stringify(updatedSeen));
  } catch {
    // ignore storage quota errors
  }

  return picked;
}
