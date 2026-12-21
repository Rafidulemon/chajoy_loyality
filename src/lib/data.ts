/**
 * What the three apps share about ChaJoy: the UI types the API adapters produce, ChaJoy's starting card, and the outlet and
 * offer reference data the seed script loads into an empty database (prisma/seed.ts). Nothing here is customer data: every
 * customer, card, voucher and activity comes from the API. Every user-facing string is a { bn, en } pair.
 */
import type { Text } from './i18n';

const t = (bn: string, en: string): Text => ({ bn, en });

export type Shop = {
  id: string;
  name: Text;
  /** What the card is called, shown on it under the brand name. */
  cardName: Text;
  initial: Text;
  area: Text;
  reward: Text;
  rewardItems: Text[];
  total: number;
  collected: number;
  color: string;
  fg: string;
  /** True for a dark card, which needs light marks instead of dark ones. */
  dark: boolean;
  stampBg: string;
  stampFg: string;
  dash: string;
  deco1: string;
  deco2: string;
};

/** ChaJoy is the only vendor. This is the starting card; the live one is this with the loyalty program applied (see lib/program.ts). */
export const shop: Shop = {
  id: 'chajoy', name: t('চা জয়', 'ChaJoy'), cardName: t('লয়্যালটি কার্ড', 'Loyalty card'), initial: t('চা', 'C'),
  area: t('ডেজার্ট ও চা', 'Ice cream and tea'),
  reward: t('ফ্রি বাবল টি / আইসক্রিম', 'free bubble tea or scoop'),
  rewardItems: [t('বাবল টি', 'Bubble tea'), t('স্কুপ আইসক্রিম', 'Ice cream scoop'), t('মিল্কশেক', 'Milkshake')],
  total: 10, collected: 7,
  color: '#97C334', fg: '#171717', dark: false, stampBg: '#171717', stampFg: '#F5D900', dash: 'rgba(23,23,23,0.5)', deco1: 'rgba(245,217,0,0.9)', deco2: 'rgba(255,93,115,0.85)',
};

export type Branch = {
  id: string;
  name: Text;
  address: Text;
  /** The outlet's Google Maps pin: sorts outlets by distance and is where Directions leads. */
  lat: number;
  lng: number;
  staff: number;
  customers: number;
  main: boolean;
  chip: string;
};

/**
 * ChaJoy's outlets as Google Maps lists them (December 2026), with duplicate listings merged, grouped by area. The ids are
 * stable keys: the database, staff and customers refer to them, so never rename one. Staff and customer counts are sample
 * numbers.
 */
export const branches: Branch[] = [
  // Mirpur and around
  { id: 'mirpur-10', name: t('মিরপুর ১০', 'Mirpur 10'), address: t('১৯, মিরপুর ১০ গোলচত্বর', '19, Mirpur 10 Roundabout'), lat: 23.80662, lng: 90.37198, staff: 3, customers: 96, main: true, chip: '#C5E47D' },
  { id: 'mirpur-2', name: t('মিরপুর ২', 'Mirpur 2'), address: t('বাড়ি ৩০৭/৩০৮, ব্লক চ', 'House 307/308, Block CHA'), lat: 23.80506, lng: 90.36307, staff: 0, customers: 27, main: false, chip: '#F5D900' },
  { id: 'mirpur-2-eidgah', name: t('মিরপুর ২ (ঈদগাহ)', 'Mirpur 2 (Eidgah)'), address: t('ব্লক এ, প্লট ২/১, অ্যাভিনিউ ১', 'Block A, Plot 2/1, Avenue 1'), lat: 23.80307, lng: 90.35428, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'mirpur-1', name: t('মিরপুর ১', 'Mirpur 1'), address: t('প্লট ০৮, ব্লক বি, সেকশন ১', 'Plot 08, Block B, Section 1'), lat: 23.79876, lng: 90.35371, staff: 0, customers: 0, main: false, chip: '#97C334' },
  { id: 'sony-square', name: t('সনি স্কয়ার', 'Sony Square'), address: t('সনি স্কয়ার, মিরপুর ১', 'Sony Square, Mirpur 1'), lat: 23.80071, lng: 90.35501, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'rupnagar', name: t('রূপনগর', 'Rupnagar'), address: t('প্লট ১, বাড়ি ২৭/ক, রূপনগর রোড', 'Plot 1, House 27/Ka, Rupnagar Road'), lat: 23.81709, lng: 90.35608, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'shewrapara', name: t('শেওড়াপাড়া', 'Shewrapara'), address: t('শেওড়াপাড়া, মিরপুর', 'Shewrapara, Mirpur'), lat: 23.7953, lng: 90.37381, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'kochukhet', name: t('কচুক্ষেত', 'Kochukhet'), address: t('কচুক্ষেত রোড, ঢাকা', 'Kachukhet Road, Dhaka'), lat: 23.79357, lng: 90.3881, staff: 0, customers: 15, main: false, chip: '#97C334' },
  { id: 'shyamoli', name: t('শ্যামলী', 'Shyamoli'), address: t('৭/ক, পিসিকালচার হাউজিং সোসাইটি, রিং রোড', '7/Ka, Pisciculture Housing Society, Ring Road'), lat: 23.7737, lng: 90.36241, staff: 0, customers: 0, main: false, chip: '#C5E47D' },

  // Mohammadpur and Lalmatia
  { id: 'mohammadpur', name: t('মোহাম্মদপুর', 'Mohammadpur'), address: t('৩০, ২৩ তাজমহল রোড', '30, 23 Tajmahal Road'), lat: 23.76486, lng: 90.3606, staff: 1, customers: 29, main: false, chip: '#97C334' },
  { id: 'dhaka-uddan', name: t('ঢাকা উদ্যান', 'Dhaka Uddan'), address: t('ঢাকা উদ্যান, মোহাম্মদপুর', 'Dhaka Uddan, Mohammadpur'), lat: 23.76319, lng: 90.34829, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'noorjahan-road', name: t('নূরজাহান রোড', 'Noorjahan Road'), address: t('২, ১১ নূরজাহান রোড, মোহাম্মদপুর', '2, 11 Nurjahan Road, Mohammadpur'), lat: 23.75927, lng: 90.36224, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'kaderabad', name: t('কাদেরাবাদ', 'Kaderabad'), address: t('রোড ৪, কাদেরাবাদ, মোহাম্মদপুর', 'Road 4, Kaderabad, Mohammadpur'), lat: 23.75509, lng: 90.35893, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'lalmatia', name: t('লালমাটিয়া', 'Lalmatia'), address: t('জাকির হোসেন রোড, লালমাটিয়া', 'Zakir Hussain Road, Lalmatia'), lat: 23.75887, lng: 90.36673, staff: 0, customers: 0, main: false, chip: '#97C334' },

  // Dhanmondi, Farmgate and New Market
  { id: 'dhanmondi-32', name: t('ধানমন্ডি ৩২', 'Dhanmondi 32'), address: t('বাড়ি ১৯/এ, রোড ১২, ধানমন্ডি', 'House 19/A, Road 12, Dhanmondi'), lat: 23.75233, lng: 90.37547, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'dhanmondi', name: t('ধানমন্ডি', 'Dhanmondi'), address: t('ধানমন্ডি, ঢাকা', 'Dhanmondi, Dhaka'), lat: 23.73873, lng: 90.3746, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'dhanmondi-3', name: t('ধানমন্ডি ৩', 'Dhanmondi 3'), address: t('হ্যাপি আর্কেড শপিং মল, রোড ৩/এ, ধানমন্ডি', 'Happy Arcade Shopping Mall, Road 3A, Dhanmondi'), lat: 23.74011, lng: 90.38297, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'panthapath', name: t('পান্থপথ', 'Panthapath'), address: t('পান্থপথ, ঢাকা', 'Panthapath, Dhaka'), lat: 23.75255, lng: 90.38452, staff: 0, customers: 0, main: false, chip: '#97C334' },
  { id: 'indira-road', name: t('ইন্দিরা রোড', 'Indira Road'), address: t('৩৪ ইন্দিরা রোড', '34 Indira Road'), lat: 23.75803, lng: 90.3861, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'farmgate', name: t('ফার্মগেট', 'Farmgate'), address: t('৮৫ গ্রিন রোড', '85 Green Road'), lat: 23.75628, lng: 90.3898, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'free-school-street', name: t('ফ্রি স্কুল স্ট্রিট', 'Free School Street'), address: t('৪৩, ১ ফ্রি স্কুল স্ট্রিট', '43, 1 Free School Street'), lat: 23.74743, lng: 90.3888, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'new-market', name: t('নিউ মার্কেট', 'New Market'), address: t('ইস্টার্ন মল্লিকা, নিউ মার্কেট', 'Eastern Mollika, New Market'), lat: 23.7363, lng: 90.38616, staff: 0, customers: 0, main: false, chip: '#97C334' },
  { id: 'nilkhet', name: t('নীলক্ষেত', 'Nilkhet'), address: t('সিটি কর্পোরেশন মার্কেট, নীলক্ষেত রোড', 'City Corporation Market, Nilkhet Road'), lat: 23.73247, lng: 90.38622, staff: 0, customers: 0, main: false, chip: '#F5D900' },

  // Moghbazar to Banasree
  { id: 'moghbazar', name: t('মগবাজার (ইস্কাটন)', 'Moghbazar (Eskaton)'), address: t('১৬, ২৮০ নিউ ইস্কাটন রোড', '16, 280 New Eskaton Road'), lat: 23.74804, lng: 90.4025, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'malibagh', name: t('মালিবাগ', 'Malibagh'), address: t('ডিআইটি রোড, মালিবাগ', 'DIT Road, Malibagh'), lat: 23.74798, lng: 90.41229, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'shantinagar', name: t('শান্তিনগর', 'Shantinagar'), address: t('শান্তিনগর, ঢাকা', 'Shantinagar, Dhaka'), lat: 23.7411, lng: 90.41234, staff: 0, customers: 0, main: false, chip: '#97C334' },
  { id: 'khilgaon', name: t('খিলগাঁও', 'Khilgaon'), address: t('৩৭৯/বি শহীদ বাকী রোড (নিচতলা)', '379/B Shahid Baki Road (ground floor)'), lat: 23.75213, lng: 90.42186, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'bashabo', name: t('বাসাবো', 'Bashabo'), address: t('৪৪৪ দক্ষিণ বাসাবো', '444 South Bashabo'), lat: 23.74015, lng: 90.43236, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'rampura', name: t('রামপুরা', 'Rampura'), address: t('সার্কেল আম্বিয়া পয়েন্ট, রামপুরা বাজার', 'Circle Ambia Point, Rampura Bazar'), lat: 23.76019, lng: 90.41894, staff: 1, customers: 24, main: false, chip: '#C5E47D' },
  { id: 'banasree', name: t('বনশ্রী', 'Banasree'), address: t('ব্লক এফ, বাড়ি ০১, রোড ০৪', 'Block F, House 01, Road 04'), lat: 23.76106, lng: 90.43639, staff: 0, customers: 18, main: false, chip: '#97C334' },
  { id: 'south-banasree', name: t('দক্ষিণ বনশ্রী', 'South Banasree'), address: t('ব্লক এল, বাড়ি ১, রোড ৯', 'Block L, House 1, Road 9'), lat: 23.75878, lng: 90.4417, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'aftabnagar', name: t('আফতাবনগর', 'Aftabnagar'), address: t('বাড়ি ২১, ব্লক এ, মেইন রোড', 'House 21, Block A, Main Road'), lat: 23.76752, lng: 90.42606, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'badda', name: t('বাড্ডা', 'Badda'), address: t('এক্সআইসি পয়েন্ট, বীর উত্তম রফিকুল ইসলাম এভিনিউ', 'XIC Point, Bir Uttam Rafiqul Islam Avenue'), lat: 23.77281, lng: 90.42532, staff: 0, customers: 31, main: false, chip: '#C5E47D' },
  { id: 'link-road', name: t('গুলশান-বাড্ডা লিংক রোড', 'Gulshan-Badda Link Road'), address: t('গুলশান প্লাজা, ১৩৭/১ গুলশান-বাড্ডা লিংক রোড', 'Gulshan Plaza, 137/1 Gulshan-Badda Link Road'), lat: 23.78074, lng: 90.42201, staff: 0, customers: 0, main: false, chip: '#97C334' },

  // Banani, Bashundhara and Uttara
  { id: 'banani', name: t('বনানী', 'Banani'), address: t('বিল্ডিং ২৩, রোড ১১, বনানী', 'Building 23, Road 11, Banani'), lat: 23.79106, lng: 90.40193, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'bashundhara', name: t('বসুন্ধরা (যমুনা)', 'Bashundhara (Jamuna)'), address: t('১৮৬ বসুন্ধরা রোড', '186 Bashundhara Road'), lat: 23.81178, lng: 90.42189, staff: 0, customers: 22, main: false, chip: '#FF8A9A' },
  { id: 'ghatpar', name: t('ঘাটপাড়', 'Ghatpar'), address: t('১১, রোড ১১', '11, Road 11'), lat: 23.8162, lng: 90.42463, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'nikunja-2', name: t('নিকুঞ্জ ২', 'Nikunja 2'), address: t('বাড়ি ১৬, রোড ১, নিকুঞ্জ ২', 'House 16, Road 1, Nikunja 2'), lat: 23.82869, lng: 90.41786, staff: 0, customers: 0, main: false, chip: '#97C334' },
  { id: 'uttara-bns', name: t('উত্তরা (বিএনএস)', 'Uttara (BNS)'), address: t('প্লট ৮৯, রোড ২৮, সেক্টর ৭', 'Plot 89, Road 28, Sector 7'), lat: 23.87123, lng: 90.40019, staff: 0, customers: 38, main: false, chip: '#F5D900' },
  { id: 'uttara-rajlakshmi', name: t('উত্তরা (রাজলক্ষ্মী)', 'Uttara (Rajlakshmi)'), address: t('রাজলক্ষ্মী, উত্তরা', 'Rajlakshmi, Uttara'), lat: 23.86479, lng: 90.40024, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'uttara-13', name: t('উত্তরা সেক্টর ১৩', 'Uttara Sector 13'), address: t('২০ শাহ মখদুম অ্যাভিনিউ, সেক্টর ১৩', '20 Shah Makhdum Avenue, Sector 13'), lat: 23.87069, lng: 90.38417, staff: 0, customers: 0, main: false, chip: '#C5E47D' },

  // Old Dhaka and the south
  { id: 'laxmibazar', name: t('লক্ষ্মীবাজার', 'Laxmibazar'), address: t('লক্ষ্মীবাজার, পুরান ঢাকা', 'Laxmibazar, Old Dhaka'), lat: 23.70835, lng: 90.41557, staff: 0, customers: 12, main: false, chip: '#97C334' },
  { id: 'nazirabazar', name: t('নাজিরাবাজার', 'Nazirabazar'), address: t('২৯ কাজী আলাউদ্দিন রোড', '29 Kazi Alauddin Road'), lat: 23.72047, lng: 90.40609, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'wari', name: t('ওয়ারী', 'Wari'), address: t('৩/এ নবাব স্ট্রিট, ওয়ারী', '3/A Nawab Street, Wari'), lat: 23.71681, lng: 90.41693, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'shonir-akhra', name: t('শনির আখড়া', 'Shonir Akhra'), address: t('দনিয়া কলেজের পাশে (ইউসিবি ব্যাংকের নিচে)', 'Beside Dania College (below UCB Bank)'), lat: 23.70332, lng: 90.4484, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'kodomtoli', name: t('কদমতলী (কেরানীগঞ্জ)', 'Kodomtoli (Keraniganj)'), address: t('এম আর টাওয়ার, কদমতলী, কেরানীগঞ্জ', 'M.R. Tower, Kodomtoli, Keraniganj'), lat: 23.70227, lng: 90.39732, staff: 0, customers: 0, main: false, chip: '#97C334' },

  // Around Dhaka
  { id: 'savar', name: t('সাভার', 'Savar'), address: t('থানা রোড, সাভার', 'Thana Road, Savar'), lat: 23.83848, lng: 90.2538, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'tongi', name: t('টঙ্গী', 'Tongi'), address: t('কলেজ গেট, ঢাকা-ময়মনসিংহ রোড, টঙ্গী', 'College Gate, Dhaka-Mymensingh Road, Tongi'), lat: 23.9103, lng: 90.39752, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'hirajheel', name: t('হিরাঝিল', 'Hirajheel'), address: t('৮৫/এ হিরাঝিল, চট্টগ্রাম রোড', '85/A Hirajheel, Chittagong Road'), lat: 23.69526, lng: 90.50966, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'narayanganj', name: t('নারায়ণগঞ্জ', 'Narayanganj'), address: t('আল জয়নাল ট্রেড সেন্টার, নারায়ণগঞ্জ', 'Al Joynal Trade Center, Narayanganj'), lat: 23.62393, lng: 90.49894, staff: 0, customers: 0, main: false, chip: '#97C334' },

  // Other cities
  { id: 'chattogram-khulshi', name: t('চট্টগ্রাম (খুলশী)', 'Chattogram (Khulshi)'), address: t('নিচতলা, হোটেল দ্য আল-আকসা, জাকির হোসেন রোড, চট্টগ্রাম', 'Ground floor, Hotel The Al-Aqsa, Zakir Hossain Road, Chattogram'), lat: 22.36102, lng: 91.81746, staff: 0, customers: 0, main: false, chip: '#F5D900' },
  { id: 'cumilla', name: t('কুমিল্লা', 'Cumilla'), address: t('দেওয়ান মঞ্জিল, ৩৩০ ঝাউতলা, কুমিল্লা', 'Dewan Monjil, 330 Jhawtola, Cumilla'), lat: 23.46312, lng: 91.17753, staff: 0, customers: 0, main: false, chip: '#FF8A9A' },
  { id: 'bogura', name: t('বগুড়া', 'Bogura'), address: t('আশা কুঞ্জ, রেজাউল বাকী রোড, জলেশ্বরীতলা, বগুড়া', 'Asha Kunjo, Rezaul Baki Road, Jaleshwaritola, Bogura'), lat: 24.84452, lng: 89.37707, staff: 0, customers: 0, main: false, chip: '#C5E47D' },
  { id: 'coxs-bazar', name: t('কক্সবাজার', "Cox's Bazar"), address: t('১৭৪ কক্সবাজার-হিমছড়ি রোড, কক্সবাজার', "174 Cox's Bazar-Himchari Road, Cox's Bazar"), lat: 21.41582, lng: 91.98441, staff: 0, customers: 0, main: false, chip: '#97C334' },
];

export type ActivityType = 'stamp' | 'reward' | 'join';
export type HistoryItem = { group: Text; type: ActivityType; detail: Text; time: Text; count?: number };

export type CustomerStatus = 'active' | 'ready' | 'inactive';
export type Customer = { id: string; initial: Text; name: Text; phone: string; stamps: number; visits: number; last: Text; status: CustomerStatus; avatar: string };

export type VoucherStatus = 'ready' | 'used' | 'expired';
export type Voucher = {
  id: string;
  /** Shown as text and encoded in the voucher QR. */
  code: string;
  title: Text;
  source: Text;
  earned: Text;
  expires: Text;
  daysLeft: number;
  status: VoucherStatus;
  usedOn?: Text;
  /** Items the customer picks from at the counter. */
  choices?: Text[];
  /** The ids of those items, in the same order: this is what is sent to the server when the cashier picks one. */
  choiceIds?: string[];
};

export type OfferKind = 'double' | 'stamp' | 'voucher' | 'info' | 'birthday';
export type Offer = {
  id: string;
  kind: OfferKind;
  /** Big mark on the offer banner. */
  badge: Text;
  title: Text;
  body: Text;
  /** Days left, or null when the offer has no end date. */
  endsInDays: number | null;
  /** 'stamp' offers: stamps added when claimed. */
  bonusStamps?: number;
  /** 'voucher' offers: the voucher created when claimed. */
  reward?: Text;
  voucherDays?: number;
  /** 'birthday' offers: when it unlocks. */
  unlocksOn?: Text;
  terms: Text[];
  bg: string;
  fg: string;
};

export const offers: Offer[] = [
  {
    id: 'welcome-back', kind: 'stamp', badge: t('+১', '+1'), title: t('ফিরে আসার স্ট্যাম্প', 'Welcome-back stamp'),
    body: t('এই সপ্তাহে আসার জন্য ধন্যবাদ! ১টি বোনাস স্ট্যাম্প নিন।', 'Thanks for visiting this week! Claim a free bonus stamp.'), endsInDays: 3, bonusStamps: 1,
    terms: [t('প্রতি গ্রাহক একবারই নিতে পারবেন', 'One claim per customer'), t('স্ট্যাম্প সরাসরি আপনার কার্ডে যোগ হবে', 'The stamp is added straight to your card')],
    bg: '#97C334', fg: '#171717',
  },
  {
    id: 'free-topping', kind: 'voucher', badge: t('ফ্রি', 'FREE'), title: t('ফ্রি টপিং', 'Free topping'),
    body: t('যেকোনো বাবল টি বা মিল্কশেকের সাথে একটি ফ্রি টপিং।', 'A free topping with any bubble tea or milkshake.'), endsInDays: 6, reward: t('ফ্রি টপিং', 'Free topping'), voucherDays: 7,
    terms: [t('নেওয়ার ৭ দিনের মধ্যে ব্যবহার করতে হবে', 'Use within 7 days of claiming'), t('প্রতি ভিজিটে ১টি', 'One per visit')],
    bg: '#171717', fg: '#F5D900',
  },
  {
    id: 'double-friday', kind: 'double', badge: t('২×', '2×'), title: t('শুক্রবার ডাবল স্ট্যাম্প', 'Double stamp Friday'),
    body: t('শুক্রবার প্রতিটি কেনাকাটায় ২টি করে স্ট্যাম্প পাবেন, সব আউটলেটে।', 'Get 2 stamps on every purchase this Friday at every outlet.'), endsInDays: 5,
    terms: [t('প্রতি কেনাকাটায় সর্বোচ্চ ২টি স্ট্যাম্প', 'Up to 2 stamps per purchase'), t('অন্য অফারের সাথে মেশানো যাবে না', 'Cannot be combined with other offers')],
    bg: '#F5D900', fg: '#171717',
  },
  {
    id: 'tea-scoop-combo', kind: 'info', badge: t('কম্বো', 'COMBO'), title: t('গরম চা + স্কুপ কম্বো', 'Hot tea + scoop combo'),
    body: t('এক কাপ গরম চা আর এক স্কুপ আইসক্রিম। কাউন্টারে এই অফারটি দেখান।', 'A hot cup of tea with a scoop of ice cream. Show this offer at the counter.'), endsInDays: 12,
    terms: [t('সীমিত সময়ের জন্য', 'Limited time only'), t('স্ট্যাম্প যথারীতি পাবেন', 'Stamps are earned as usual')],
    bg: '#668C1F', fg: '#FFFFFF',
  },
  {
    id: 'birthday', kind: 'birthday', badge: t('জন্মদিন', 'BDAY'), title: t('জন্মদিনের উপহার', 'Birthday treat'),
    body: t('জন্মদিনের সপ্তাহে একটি ফ্রি স্কুপ আইসক্রিম।', 'A free ice cream scoop in your birthday week.'), endsInDays: null, unlocksOn: t('১২ মার্চ', '12 March'),
    terms: [t('জন্মদিনের সপ্তাহে ব্যবহার করতে হবে', 'Use it during your birthday week')],
    bg: '#FF8A9A', fg: '#171717',
  },
];

/** Offers a customer has to claim first. The rest apply automatically or are shown at the counter. */
export const isClaimable = (o: Offer) => o.kind === 'stamp' || o.kind === 'voucher';
