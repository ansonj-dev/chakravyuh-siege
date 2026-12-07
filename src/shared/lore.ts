import { mulberry32 } from './vyuh';

/** The five rings are five guardians of the formation (a nod to the Mahabharata, day 13). */
export type Guardian = { name: string; epithet: string; glyphs: string[]; color: string; edge: string; lore: string };

const cycle = (s: string): string[] => Array.from({ length: 12 }, (_, i) => s[i % s.length] ?? '*');

export const GUARDIANS: Guardian[] = [
  {
    name: 'Jayadratha',
    epithet: 'Warden of the Gate',
    glyphs: cycle('JAYADRATHA'),
    color: '#d9a944',
    edge: '#fff0b0',
    lore: 'A boon from Shiva let him hold back four of the five Pandavas for a whole day while Abhimanyu rode in alone.',
  },
  {
    name: 'Kritavarma',
    epithet: 'Shield of the Bhojas',
    // Om Namo Bhagavate Vasudevaya: exactly 12 syllables, one per sector
    glyphs: ['ॐ', 'न', 'मो', 'भ', 'ग', 'व', 'ते', 'वा', 'सु', 'दे', 'वा', 'य'],
    color: '#c27a45',
    edge: '#ffd2a0',
    lore: 'This ring carries the 12-syllable Vasudeva mantra, one syllable in every sector. He fought for the Kauravas though his clan loved Krishna.',
  },
  {
    name: 'Kripa',
    epithet: 'The Deathless Teacher',
    glyphs: cycle('KRIPA'),
    color: '#a3607f',
    edge: '#ffc4e0',
    lore: 'One of the seven chiranjivis, the beings said never to die. He lived through the whole war and trained the next generation.',
  },
  {
    name: 'Karna',
    epithet: 'Son of the Sun',
    glyphs: ['ॐ', 'न', 'मः', 'शि', 'वा', 'य', 'ॐ', 'न', 'मः', 'शि', 'वा', 'य'],
    color: '#4f8f93',
    edge: '#b8fff0',
    lore: 'Born with golden armour. He is said never to have refused a gift, even the armour that kept him alive.',
  },
  {
    name: 'Drona',
    epithet: 'Master of the Formation',
    glyphs: cycle('DRONA'),
    color: '#6e58b0',
    edge: '#d8c8ff',
    lore: 'The teacher of both armies and the commander who arranged the Chakravyuh on the thirteenth day.',
  },
];

export type Asura = {
  letter: string;
  name: string;
  title: string;
  color: string;
  /** a one-line taunt shown during a raid */
  taunt: string;
  /** the "crazy fact" shown on the Dex card */
  fact: string;
  /** original to this game (not a named figure of the texts) */
  original?: boolean;
};

export const ASURAS: Asura[] = [
  { letter: 'A', name: 'Aghasura', title: 'The Serpent Demon', color: '#3fbf55', taunt: 'Step into my mouth. Everyone does.', fact: 'In the Bhagavata Purana, Krishna lets Aghasura swallow him and his friends, then grows inside the demon until it bursts.' },
  { letter: 'B', name: 'Bakasura', title: 'The Crane Demon', color: '#e8e8f0', taunt: 'My beak splits stone.', fact: 'A different Baka in the Mahabharata demanded a cartload of food a week from a town. Bhima ate the food himself, then fought him.' },
  { letter: 'C', name: 'Chanda', title: 'General of the Twin Blades', color: '#e0452f', taunt: 'Two blades, one wall.', fact: 'The goddess Chamunda is named for killing the generals Chanda and Munda.' },
  { letter: 'D', name: 'Dhenukasura', title: 'The Ass Demon', color: '#b79f86', taunt: 'Kick, and the rings fly.', fact: 'Balarama is said to have killed him by whirling him into a palm tree in the Talavana forest.' },
  { letter: 'E', name: 'Ekaaksha', title: 'The One-Eyed Watcher', color: '#a966e0', taunt: 'I see every move you make.', fact: 'Original to this game. It nods to Shukracharya, guru of the asuras, said to have lost an eye to a blade of kusha grass.', original: true },
  { letter: 'F', name: 'Phenasura', title: 'The Foam Demon', color: '#58a8f0', taunt: 'Wash away, little warrior.', fact: 'Original to this game. In legend Indra defeated the asura Namuchi, who could not die wet or dry, using sea foam at twilight.', original: true },
  { letter: 'G', name: 'Gajasura', title: 'The Elephant Demon', color: '#9aa0aa', taunt: 'Trample first. Think never.', fact: 'Shiva is said to have worn Gajasura\'s hide, which is why one of his names is Krittivasa, "clad in hide".' },
  { letter: 'H', name: 'Hiranyakashipu', title: 'The Boon-Proud King', color: '#f0c040', taunt: 'Neither day nor night can touch me!', fact: 'His boon forbade death by man or beast, indoors or out, day or night. Narasimha killed him at dusk, on a doorstep, on his own lap.' },
  { letter: 'I', name: 'Indrajit', title: 'Conqueror of Indra', color: '#4aa8ff', taunt: 'I beat the king of the gods.', fact: 'Born Meghanada, he earned the name Indrajit, "conqueror of Indra", after defeating the king of the gods.' },
  { letter: 'J', name: 'Jalandhara', title: 'Lord of the Ocean-Born', color: '#3cd6c6', taunt: 'The sea obeys me.', fact: 'In the Puranas he is born from a spark of Shiva\'s third eye that fell into the ocean.' },
  { letter: 'K', name: 'Kumbhakarna', title: 'The Sleeping Giant', color: '#a89888', taunt: 'Who dares wake me?', fact: 'Said to sleep for six months at a stretch, he is woken in the Ramayana by drums, trumpets and elephants walking over him.' },
  { letter: 'L', name: 'Lavanasura', title: 'The Trident Bearer', color: '#b27ae0', taunt: 'The trident never misses.', fact: 'In the Ramayana\'s last book, Shatrughna kills him and is said to have founded Mathura on that land.' },
  { letter: 'M', name: 'Mahishasura', title: 'The Buffalo Demon', color: '#e8472a', taunt: 'No man can kill me!', fact: 'His boon protected him from men, so the gods forged the goddess Durga. The festival of Navaratri recalls her nine-night battle.' },
  { letter: 'N', name: 'Narakasura', title: 'Lord of Pragjyotisha', color: '#ff5fb0', taunt: 'The earth itself is my mother.', fact: 'Son of the Earth goddess, he ruled Pragjyotisha, tied to present-day Assam. Diwali\'s Naraka Chaturdashi marks his fall.' },
  { letter: 'O', name: 'Oghasura', title: 'The Flood Demon', color: '#46d3f2', taunt: 'Drown in the tide.', fact: 'Original to this game. "Ogha" is Sanskrit for flood or torrent.', original: true },
  { letter: 'P', name: 'Putana', title: 'The Poisoned Nurse', color: '#9be02a', taunt: 'Come, little one. Drink.', fact: 'She came to the infant Krishna with poisoned milk. He drank, and she lost her life instead.' },
  { letter: 'Q', name: 'Qalasura', title: 'Devourer of Hours', color: '#b98aff', taunt: 'Your time is mine.', fact: 'Original to this game. In Sanskrit "kala" means both time and death.', original: true },
  { letter: 'R', name: 'Raktabija', title: 'The Blood-Seed', color: '#e0182a', taunt: 'Strike me and I multiply.', fact: 'Every drop of his blood that touched the ground grew into another Raktabija, until Kali drank the blood before it fell.' },
  { letter: 'S', name: 'Shumbha', title: 'Brother of Nishumbha', color: '#f0b23c', taunt: 'I will take the goddess for myself.', fact: 'He and Nishumbha fall in the Devi Mahatmya, a 700-verse text, which is why it is also called the Durga Saptashati.' },
  { letter: 'T', name: 'Tadaka', title: 'The Forest Ogress', color: '#78a85a', taunt: 'This forest is mine.', fact: 'Rama\'s first battle, as a teenager under the sage Vishwamitra, was against Tadaka.' },
  { letter: 'U', name: 'Upasunda', title: 'The Unbreakable Brother', color: '#d08a5a', taunt: 'Together we cannot fall.', fact: 'He and his brother Sunda were unbeatable until the apsara Tilottama made them fight over her and kill each other.' },
  { letter: 'V', name: 'Vritra', title: 'The Drought Dragon', color: '#5b84ff', taunt: 'I hold back every river.', fact: 'In the Rigveda, Indra kills the dragon Vritra and frees the waters. The Vajra thunderbolt is made from the sage Dadhichi\'s bones.' },
  { letter: 'W', name: 'Wyala', title: 'The Lion-Serpent Beast', color: '#f2b030', taunt: 'Lion\'s claws, serpent\'s tail.', fact: 'Original to this game. Vyalas, lion-like creatures with serpent traits, guard the pillars of many Indian temples.', original: true },
  { letter: 'X', name: 'Akshasura', title: 'Son of the Ten-Headed King', color: '#8fb4ff', taunt: 'Ten heads gave me my father. I have one sharp sword.', fact: 'Prince Akshaya, Ravana\'s son, is killed by Hanuman in the Ashoka garden of Lanka.' },
  { letter: 'Y', name: 'Yatudhana', title: 'Night-Walking Rakshasa', color: '#b34cf0', taunt: 'The dark is where I live.', fact: 'The Rigveda uses "yatudhana" for sorcerers and night-spirits long before the word rakshasa is common.' },
];

/** every asura appears once per 25 days, in a fixed shuffled order */
const ORDER: number[] = (() => {
  const a = Array.from({ length: ASURAS.length }, (_, i) => i);
  const rng = mulberry32(20261201);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j] as number, a[i] as number];
  }
  return a;
})();
export const asuraOfDay = (day: number): number => ORDER[(((day - 1) % ASURAS.length) + ASURAS.length) % ASURAS.length] as number;

export const FACTS: string[] = [
  'The Mahabharata has about 100,000 couplets, roughly ten times the Iliad and the Odyssey combined.',
  'In the legend, Abhimanyu learned how to enter the Chakravyuh while still in the womb, but not how to leave it.',
  'Only four warriors were said to know how to break the Chakravyuh: Krishna, Arjuna, Pradyumna and Abhimanyu.',
  'The Kurukshetra war lasted 18 days. The Bhagavad Gita has 18 chapters, and the Mahabharata has 18 books.',
  'Each ring here is a 12-bit pattern. The solver checks all 12^5, about 249,000, ring positions to find par.',
  'The word asura is cognate with Ahura in Avestan. In the oldest Vedic hymns, asura was a title of honour for powerful gods.',
  'Sanskrit has no word for "demon" that matches the Western one. Asura, rakshasa, daitya and danava are all different things.',
  'The Vasudeva mantra on the second ring has exactly 12 syllables, one for each sector.',
  'Chakra means wheel. The Chakravyuh, "wheel formation", is a military array that spins and closes like a wheel.',
  'Kripa is one of the seven chiranjivis, beings said to live until the end of the age.',
  'Drona is said to have arranged the Chakravyuh on the 13th day, to capture Yudhishthira alive.',
  'Raktabija is the original "splitting enemy": every drop of blood grew into a copy of him.',
  'Navaratri, "nine nights", recalls the goddess\'s battle with Mahishasura.',
  'In the Ramayana, Kumbhakarna asked Brahma for a boon and, as the story goes, his tongue slipped so that he asked for sleep instead.',
  'Yatudhana is a Rigvedic word, from hymns composed over 3,000 years ago.',
  'Vritra, the drought dragon, is the Vedic ancestor of every "dragon blocks the water" story in the region.',
  'Yali and Vyala figures, lion-like guardians with serpent traits, appear on temple pillars across South India.',
  'Hiranyakashipu\'s boon had so many loopholes that Vishnu needed a half-man, half-lion to use them all.',
];
