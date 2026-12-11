import type { OfferingHotspotInfo, SceneId } from '../types';

export interface SceneContent {
  id: SceneId;
  index: number;
  badge: string;
  hindiSubtitle: string;
  title: string;
  shortLabel: string;
  timeOfDay: string;
  summary: string;
  highlights: string[];
  align: 'left' | 'right';
  accentColor: string;
  interactiveHint?: string;
}

export interface HeritageCardItem {
  tag: string;
  title: string;
  hindi?: string;
  body: string;
  meta?: string;
}

export interface HeritageTabSection {
  id: 'significance' | 'rituals' | 'mythology' | 'eco-science';
  label: string;
  hindiTitle: string;
  heading: string;
  intro: string;
  items: HeritageCardItem[];
}

export const SNPSU_REFERENCE = {
  title: 'Chhath Puja: Significance, Traditions and Celebrations in India',
  publisher: 'Sapthagiri NPS University (SNPSU)',
  url: 'https://snpsu.edu.in/blog/chhath-puja',
  summary:
    'Explores Chhath Puja as an ancient Vedic festival of pure gratitude to Surya Dev and Chhathi Maiya — celebrating inner discipline, ecological reverence, social harmony, and deep community spirit across India, Nepal, and the global diaspora.',
};

export const SCENE_CONTENT: SceneContent[] = [
  {
    id: 'invocation',
    index: 0,
    badge: 'Prologue',
    hindiSubtitle: 'छठ महापर्व · सूर्य उपासना',
    title: 'Surya Dev & Chhathi Maiya',
    shortLabel: 'Prologue',
    timeOfDay: 'First Light',
    summary:
      'Rooted in the hymns of the Rigveda, Chhath Mahaparva is an intimate festival of gratitude to the visible life-sustainer — Surya Dev — and his divine consort Usha, revered lovingly as Chhathi Maiya. Celebrated without idols or intermediaries, it is pure communion between humanity, sacred water, and solar light.',
    highlights: ['Vedic Sun Worship', 'Zero-Idol Devotion', '4-Day Sacred Journey'],
    align: 'left',
    accentColor: '#f6bc66',
  },
  {
    id: 'nahay-khay',
    index: 1,
    badge: 'Day 01',
    hindiSubtitle: 'नहाय खाय · शुद्धि एवं संकल्प',
    title: 'Nahay Khay',
    shortLabel: 'Nahay Khay',
    timeOfDay: 'Morning Purity',
    summary:
      'The festival begins with a purifying dawn dip in the sacred Ganga or a cleansed water body, washing away restlessness before the vow begins. Devotees return home to prepare a strictly Sattvic meal of unpolished Arwa rice, golden chana dal, and tender lauki cooked in pure ghee and rock salt.',
    highlights: ['Holy River Bath', 'Sattvic Lauki-Bhat', 'Pure Ghee & Sendha Namak'],
    align: 'right',
    accentColor: '#76c5d6',
  },
  {
    id: 'kharna',
    index: 2,
    badge: 'Day 02',
    hindiSubtitle: 'लोहंडा एवं खरना · तपोव्रत आरंभ',
    title: 'Lohanda & Kharna',
    shortLabel: 'Kharna',
    timeOfDay: 'Sacred Dusk',
    summary:
      'After a serene day-long fast without food or water, devotees light an earthen mitti ka chulha using fragrant mango wood to slow-simmer Gur ki Kheer (Rasiya) and soft rotis. Shared silently after dusk prayers, this sacred prasad marks the threshold of the rigorous 36-hour nirjala (waterless) fast.',
    highlights: ['Clay Chulha & Mango Wood', 'Gur ki Kheer (Rasiya)', '36-Hour Nirjala Fast'],
    align: 'left',
    accentColor: '#f08b49',
  },
  {
    id: 'offerings',
    index: 3,
    badge: 'Sacred Prasad',
    hindiSubtitle: 'सूप, दउरा और ठेकुआ · प्रकृति का अर्पण',
    title: 'Sacred Offerings',
    shortLabel: 'Offerings',
    timeOfDay: 'Golden Hour',
    summary:
      'Every offering in Chhath Puja comes directly from the living earth — hand-woven bamboo baskets brimming with seasonal harvest, handmade jaggery thekua, sugarcane stalks, and earthen clay lamps. Nothing is synthetic, wasteful, or artificial; each gift returns gracefully to nature.',
    highlights: ['100% Biodegradable', 'Hand-Woven Bamboo', 'Harvest Gratitude'],
    align: 'left',
    accentColor: '#f8c362',
    interactiveHint: 'Hover or click any floating 3D offering — or choose one below — to inspect its meaning.',
  },
  {
    id: 'sandhya-arghya',
    index: 4,
    badge: 'Day 03',
    hindiSubtitle: 'संध्या अर्घ्य · अस्ताचलगामी सूर्य को नमन',
    title: 'Sandhya Arghya',
    shortLabel: 'Sandhya Arghya',
    timeOfDay: 'Molten Sunset',
    summary:
      'Perhaps the only sacred festival on earth that reverently worships the setting sun — honoring Astachalgami Surya with the truth that every decline holds the quiet promise of renewal. Standing waist-deep in glowing river water, communities gather side by side in complete equality to pour milk and water arghya.',
    highlights: ['Worship of Setting Sun', 'Waist-Deep River Offering', 'Ghat Community Equality'],
    align: 'right',
    accentColor: '#ff7b3b',
  },
  {
    id: 'kosi-bharna',
    index: 5,
    badge: 'Sacred Night',
    hindiSubtitle: 'कोसी भरना एवं छठ गीत · रात्रि जागरण',
    title: 'Kosi Bharna & Chhath Geet',
    shortLabel: 'Kosi Bharna',
    timeOfDay: 'Starlit Vigil',
    summary:
      'Under a velvet indigo sky, families bind tall sugarcane stalks into a glowing canopy over an earthen Kosi crowned with twelve flickering clay diyas — a nocturnal thanksgiving for answered prayers. Across courtyards and ghats, timeless Chhath Geet — immortalized by Padma Bhushan Sharda Sinha — float tenderly into the night.',
    highlights: ['Sugarcane Canopy', 'Twelve Sacred Diyas', 'Sharda Sinha & Folk Melodies'],
    align: 'left',
    accentColor: '#d9b56e',
  },
  {
    id: 'usha-arghya',
    index: 6,
    badge: 'Day 04',
    hindiSubtitle: 'उषा अर्घ्य एवं पारण · नवप्रभात का स्वागत',
    title: 'Usha Arghya & Parana',
    shortLabel: 'Usha Arghya',
    timeOfDay: 'Radiant Dawn',
    summary:
      'Before daybreak, devotees return to the cool waters to welcome the rising sun with Usha Arghya — completing the full solar cycle of dusk and dawn. As liquid gold spreads across the horizon, the 36-hour fast concludes with Parana: fresh ginger, pure water, and thekua shared generously with every neighbor.',
    highlights: ['Rising Sun Offering', 'Parana with Ginger & Prasad', 'Ecological & Inner Harmony'],
    align: 'left',
    accentColor: '#ffd67a',
  },
];

export const OFFERING_HOTSPOTS: OfferingHotspotInfo[] = [
  {
    id: 'soop',
    name: 'Bamboo Soop & Daura',
    hindiName: 'बाँस का सूप और दउरा',
    tagline: 'Hand-Woven Winnowing Tray & Harvest Basket',
    description:
      'Crafted by local artisans from split bamboo, the flat Soop holds offerings lifted directly to the Sun while the deep Daura carries the family’s prasad on the head during the devotional procession to the ghat.',
    ecoNote: '100% biodegradable natural bamboo — supports rural artisan livelihoods with zero plastic waste.',
  },
  {
    id: 'thekua',
    name: 'Sacred Thekua',
    hindiName: 'ठेकुआ महाप्रसाद',
    tagline: 'Carved Whole-Wheat, Jaggery & Ghee Delicacy',
    description:
      'The signature prasad of Chhath Puja: sun-patterned whole-wheat dough enriched with organic jaggery, fennel, cardamom, and coconut, hand-pressed on wooden molds and slow-fried in pure desi ghee.',
    ecoNote: 'Nutrient-dense, naturally preserved autumn energy food shared across households without wrappers.',
  },
  {
    id: 'ganna',
    name: 'Sugarcane Stalks (Ganna)',
    hindiName: 'ईख / गन्ना',
    tagline: 'Living Symbol of Sweetness, Harvest & Resilience',
    description:
      'Tall green-gold sugarcane stalks with full leafy crowns frame the riverside arghya altar and form the ceremonial Kosi canopy at night, honoring autumn agricultural abundance and strength.',
    ecoNote: 'Fresh seasonal crop offered whole; every cane is shared as natural nourishment after the ritual.',
  },
  {
    id: 'coconut',
    name: 'Whole Coconut & Banana Bunch',
    hindiName: 'नारियल और केला',
    tagline: 'Purity, Fertility & Abundant Gratitude',
    description:
      'An unbroken green-gold coconut (Shriphal) and a fresh cluster of bananas represent purity of heart and nature’s effortless generosity — offered untouched as a tribute to Chhathi Maiya.',
    ecoNote: 'Naturally sealed by nature’s own shell and peel — completely compostable and zero-waste.',
  },
  {
    id: 'sindoor',
    name: 'Vermilion Sindoor & Fresh Ginger',
    hindiName: 'सिंदूर, अदरक और डाभ नींबू',
    tagline: 'Solar Radiance, Auspiciousness & Warmth',
    description:
      'Vibrant saffron-orange sindoor reflects the dawn’s first flame and is worn along the forehead for family wellbeing, paired with raw ginger root and giant citrus (Dabh Nimbu) used to gently break the fast.',
    ecoNote: 'Traditional mineral & botanical offerings aligned with seasonal immunity as winter approaches.',
  },
  {
    id: 'diya',
    name: 'Terracotta Diya',
    hindiName: 'मिट्टी का दीया',
    tagline: 'Earthen Flame Mirroring Surya on the Water',
    description:
      'Hand-thrown unbaked or kiln-fired clay lamps filled with pure ghee or mustard oil and hand-rolled cotton wicks illuminate the ghats from twilight through dawn, carrying quiet prayers across the river.',
    ecoNote: 'Pure river clay and cotton dissolve peacefully back into soil and silt — honoring the river’s health.',
  },
];

export const HERITAGE_SECTIONS: HeritageTabSection[] = [
  {
    id: 'significance',
    label: 'Significance & SNPSU',
    hindiTitle: 'सांस्कृतिक महत्व एवं आध्यात्मिक दृष्टि',
    heading: 'Gratitude to the Visible Source of Life',
    intro:
      'Drawing from ancient Vedic wisdom and cultural insights highlighted by Sapthagiri NPS University (SNPSU), Chhath Puja stands apart as a deeply egalitarian, nature-first festival honoring Surya Dev — the sustainer of all vitality — and Chhathi Maiya, protector of children, health, and cosmic balance.',
    items: [
      {
        tag: 'Core Philosophy',
        title: 'Worship Without Idols or Intermediaries',
        hindi: 'प्रत्यक्ष देव सूर्य की उपासना',
        body: 'Unlike ornate temple festivals, Chhath requires no sculpted idol and no priestly intermediary. Every vrati (fasting devotee) stands directly before the sky and flowing water, speaking straight to the Sun with humility and purity.',
      },
      {
        tag: 'SNPSU Cultural Insight',
        title: 'Discipline, Purity & Collective Unity',
        hindi: 'अनुशासन और समरसता',
        body: 'As noted in SNPSU’s feature on Chhath traditions in India, the festival weaves extraordinary personal austerity with joyful communal solidarity — uniting families, neighbors, and travelers across Bihar, Jharkhand, Eastern Uttar Pradesh, Madhya Pradesh, Nepal, and global diaspora communities.',
      },
      {
        tag: 'Universal Reverence',
        title: 'Honoring Both Sunset and Sunrise',
        hindi: 'अस्त और उदय — दोनों का वंदन',
        body: 'Offering Sandhya Arghya to the setting sun teaches one of humanity’s rarest spiritual lessons: honor grace in departure as much as triumph in arrival, for darkness is merely the cradle of tomorrow’s dawn.',
      },
      {
        tag: 'Living Music',
        title: 'Chhath Geet & Sharda Sinha’s Immortal Voice',
        hindi: 'लोकगीत और श्रद्धा का स्वर',
        body: 'Oral folk songs passed across generations — cherished worldwide through the luminous voice of Padma Bhushan Sharda Sinha — transform kitchens, lanes, and riverbanks into a unified chorus of devotion and longing.',
      },
    ],
  },
  {
    id: 'rituals',
    label: '4-Day Rituals',
    hindiTitle: 'चार दिवसीय महापर्व विधान',
    heading: 'The Sacred Cadence of Four Days',
    intro:
      'Observed on the sixth day (Shashthi) of the lunar month of Kartika — six days after Diwali — Chhath unfolds over four meticulously structured days of cleansing, fasting, nocturnal vigil, and radiant dawn gratitude.',
    items: [
      {
        tag: 'Day 01 · Chaturthi',
        title: 'Nahay Khay — Bathing & Sattvic Preparation',
        hindi: 'नहाय खाय',
        body: 'Devotees bathe in sacred rivers or purified waters and cleanse every corner of the home. A single pure meal of Arwa rice, chana dal, and bottle gourd (lauki) cooked without onion or garlic inaugurates the vow.',
        meta: 'Pure Ghee · Rock Salt · Inner Stillness',
      },
      {
        tag: 'Day 02 · Panchami',
        title: 'Lohanda & Kharna — Hearth Fire & Fast Begins',
        hindi: 'लोहंडा एवं खरना',
        body: 'After fasting from sunrise to sunset, devotees cook jaggery kheer (Rasiya) and rotis over an earthen chulha fed with mango wood. Once dusk prasad is shared, the austere 36-hour waterless (nirjala) fast begins.',
        meta: 'Earthen Chulha · Gur Kheer · 36-Hour Nirjala Vrat',
      },
      {
        tag: 'Day 03 · Shashthi',
        title: 'Sandhya Arghya & Kosi Bharna',
        hindi: 'संध्या अर्घ्य एवं कोसी भरना',
        body: 'Families carry bamboo dauras to riverbanks to offer milk and water arghya to the setting sun. After nightfall, many households perform Kosi Bharna beneath a sugarcane canopy lit with earthen lamps and folk hymns.',
        meta: 'Setting Sun · River Immersion · Night Vigil',
      },
      {
        tag: 'Day 04 · Saptami',
        title: 'Usha Arghya & Parana — Dawn & Renewal',
        hindi: 'उषा अर्घ्य एवं पारण',
        body: 'Standing in cool pre-dawn waters, devotees offer final arghya to the rising sun. Prayers are offered for universal wellbeing before breaking the fast gently with raw ginger, pure water, and shared thekua prasad.',
        meta: 'Rising Sun · Ginger & Prasad · Universal Blessing',
      },
    ],
  },
  {
    id: 'mythology',
    label: 'Mythology & Epics',
    hindiTitle: 'पौराणिक एवं वैदिक गाथाएँ',
    heading: 'Echoes Across the Vedas & Great Epics',
    intro:
      'Long before modern calendars, sacred texts and oral traditions recorded kings, sages, and heroes turning to the Sun along India’s timeless rivers for healing, strength, and righteous renewal.',
    items: [
      {
        tag: 'Vedic Roots',
        title: 'Hymns of the Rigveda to Savitr & Usha',
        hindi: 'ऋग्वेद के सूर्य सूक्त',
        body: 'The earliest Vedic verses extol Surya as the cosmic eye and Usha (Dawn) as the luminous awakener. Yogic rishis practiced prolonged sun-gazing and fasting during Kartika to absorb prana directly from solar radiance.',
      },
      {
        tag: 'Mahabharata · Anga',
        title: 'Karna, Son of Surya on the Banks of the Ganga',
        hindi: 'दानवीर कर्ण की सूर्य साधना',
        body: 'Legend holds that Karna — ruler of ancient Anga (modern-day Bhagalpur in Bihar) and son of Surya Dev — stood waist-deep in the Ganga every dawn offering water arghya, pioneering the iconic riverside posture of Chhath.',
      },
      {
        tag: 'Mahabharata · Exile',
        title: 'Draupadi & the Pandavas Guided by Sage Dhaumya',
        hindi: 'द्रौपदी का छठ व्रत',
        body: 'During their forest exile, Sage Dhaumya counseled Draupadi and the Pandavas to observe Surya Shashthi with pure devotion. Their steadfast observance is remembered as restoring their spiritual resolve and eventual kingdom.',
      },
      {
        tag: 'Ramayana · Ayodhya',
        title: 'Lord Rama & Mata Sita on the Saryu River',
        hindi: 'राम-सीता का सूर्य पूजन',
        body: 'Upon returning to Ayodhya after fourteen years of exile, Lord Rama — scion of the Suryavansha (Solar Dynasty) — and Mata Sita observed a sacred fast and offered arghya to Surya Dev on the banks of the Saryu on Kartika Shashthi.',
      },
    ],
  },
  {
    id: 'eco-science',
    label: 'Eco & Science',
    hindiTitle: 'पर्यावरण संरक्षण एवं वैज्ञानिक आधार',
    heading: 'Zero-Waste Blueprint & Therapeutic Wisdom',
    intro:
      'Celebrated during the autumn-to-winter seasonal transition, Chhath Puja is both one of the world’s most genuinely eco-friendly mass festivals and a sophisticated rhythm of circadian, immunological, and mental renewal.',
    items: [
      {
        tag: 'Zero-Waste Design',
        title: '100% Biodegradable Ritual Ecosystem',
        hindi: 'प्रकृति-अनुकूल महापर्व',
        body: 'Bamboo soops, terracotta diyas, mango wood, banana leaves, sugarcane, and fresh seasonal produce leave no toxic paint, plaster idols, or plastic behind. Entire neighborhoods voluntarily sweep streets and clean river ghats before dawn.',
        meta: 'Zero Idols · Zero Plastic · Community River Care',
      },
      {
        tag: 'Heliotherapy',
        title: 'Safe Dawn & Dusk Solar Spectrum',
        hindi: 'सूर्य चिकित्सा',
        body: 'At sunrise and sunset, solar rays travel at low angles through the atmosphere — delivering gentle infrared warmth and low-glare UV that support Vitamin D synthesis, melatonin-serotonin calibration, and seasonal circadian balance.',
        meta: 'Vitamin D · Circadian Rhythm · Gentle UV',
      },
      {
        tag: 'Metabolic Reset',
        title: 'Fasting Detoxification & Gut Renewal',
        hindi: 'उपवास एवं आत्मशुद्धि',
        body: 'Transitioning from light Sattvic foods (bottle gourd, rock salt, jaggery) into a disciplined fast mirrors modern insights into cellular autophagy, digestive rest, and heightened metabolic clarity ahead of winter.',
        meta: 'Sattvic Prep · Cellular Renewal · Ginger Parana',
      },
      {
        tag: 'Hydrotherapy & Mind',
        title: 'Flowing Water, Negative Ions & Collective Song',
        hindi: 'जल-चिकित्सा और मानसिक शांति',
        body: 'Standing calmly in cool flowing river water while breathing fresh dawn air rich in negative ions lowers cortisol, improves circulation, and — paired with rhythmic community Chhath Geet — induces deep meditative tranquility.',
        meta: 'Hydrotherapy · Negative Ions · Community Calm',
      },
    ],
  },
];
