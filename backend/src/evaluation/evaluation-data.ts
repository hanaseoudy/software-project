// Final evaluation Seed List (SP1_Final_Evaluation_Student_Pack.xlsx, "Seed List" tab).
// Every record the evaluation seed creates is described here, keyed by its Seed List ID.
// Amounts are plain numbers in the platform currency (PLATFORM_CURRENCY); nothing here names a currency
// except itinerary budget entries, which have their own currency (ITN-14).

export const EMAIL_DOMAIN = 'evaltrip.test';

export interface SeedUser {
  id: string; // Seed List ID, e.g. U1
  email: string;
  firstName: string;
  lastName: string;
  role: 'user' | 'moderator' | 'admin';
  status: 'active' | 'suspended';
  note: string; // shown in the account list for the evaluator
}

const user = (
  id: string,
  local: string,
  firstName: string,
  lastName: string,
  note: string,
  role: SeedUser['role'] = 'user',
  status: SeedUser['status'] = 'active',
): SeedUser => ({ id, email: `${local}@${EMAIL_DOMAIN}`, firstName, lastName, role, status, note });

export const USERS: SeedUser[] = [
  user('A1', 'admin', 'Amira', 'Admin', 'Admin (no admin registration path)', 'admin'),
  user('U1', 'u1.laila', 'Laila', 'Hassan', 'Traveler - main (owns I1-I5, P1, P2, FB1, FB2, FB6, HB1, HB2, HB6)'),
  user('U2', 'u2.omar', 'Omar', 'Farouk', 'Traveler - second (owns P3, I3c, I7, FB3, FB5, FB7, HB4, HB5)'),
  user('U3', 'u3.mona', 'Mona', 'Adel', 'Suspended traveler', 'user', 'suspended'),
  user('U4', 'u4.karim', 'Karim', 'Nabil', 'Locked traveler (lock re-applied before the slot)'),
  user('U5', 'u5.sara', 'Sara', 'Fathy', 'Disposable traveler (P15, I6, comment on P2, review in RV1)'),
  user('U6', 'u6.youssef', 'Youssef', 'Samir', 'Traveler for suspension (FB4, published post)'),
  user('U7', 'u7.nour', 'Nour', 'Tarek', 'Traveler for admin password reset'),
  user('M1', 'm1.airline', 'Hany', 'Lotfy', 'Airline moderator - AL1', 'moderator'),
  user('M2', 'm2.airline', 'Dina', 'Kamal', 'Airline moderator - AL2', 'moderator'),
  user('M3', 'm3.hotel', 'Rania', 'Mostafa', 'Hotel moderator - H1', 'moderator'),
  user('M4', 'm4.hotel', 'Tamer', 'Saleh', 'Hotel moderator - H2', 'moderator'),
  user('M5', 'm5.airline', 'Salma', 'Ezz', 'Airline moderator for suspension - AL4', 'moderator'),
  // Extra travelers: authors of the P4-P14 search set, reporters (REP1-REP4) and reviewers (RV1).
  user('X1', 'x1.hoda', 'Hoda', 'Ali', 'Extra traveler (blog author, reporter, reviewer)'),
  user('X2', 'x2.ahmed', 'Ahmed', 'Gamal', 'Extra traveler (blog author, reviewer)'),
  user('X3', 'x3.mariam', 'Mariam', 'Fouad', 'Extra traveler (blog author, reviewer)'),
  user('X4', 'x4.tarek', 'Tarek', 'Sherif', 'Extra traveler (blog author, reporter, reviewer)'),
  user('X5', 'x5.yasmin', 'Yasmin', 'Reda', 'Extra traveler (blog author, reporter, reviewer)'),
  user('X6', 'x6.khaled', 'Khaled', 'Mansour', 'Extra traveler (blog author, reviewer)'),
  user('X7', 'x7.salma', 'Salma', 'Wahba', 'Extra traveler (blog author, reviewer)'),
  user('X8', 'x8.hassan', 'Hassan', 'Badr', 'Extra traveler (blog author, reviewer)'),
];

// ---------- Hotels (currency-free: rooms are in ROOMS) ----------

export interface SeedHotel {
  id: string;
  name: string;
  cityId: string; // official city ID
  countryCode: string;
  address: string;
  starRating: number;
  amenities: string[];
  description: string;
  moderator?: string; // Seed user ID
}

const HOTEL_TIERS = [
  { daysBeforeCheckIn: 7, refundPercentage: 100 },
  { daysBeforeCheckIn: 3, refundPercentage: 50 },
  { daysBeforeCheckIn: 1, refundPercentage: 20 },
];
export const HOTEL_CANCELLATION_TIERS = HOTEL_TIERS;

export const HOTELS: SeedHotel[] = [
  {
    id: 'H1',
    name: 'Nile Pearl Hotel',
    cityId: 'cairo',
    countryCode: 'EG',
    address: '12 Corniche El Nil, Garden City, Cairo',
    starRating: 4,
    amenities: ['Free Wi-Fi', 'Pool', 'Breakfast included', 'Airport shuttle', 'Gym'],
    description: 'A riverside hotel in Garden City with Nile views, ten minutes from Tahrir Square.',
    moderator: 'M3',
  },
  {
    id: 'H2',
    name: 'Zamalek Garden Inn',
    cityId: 'cairo',
    countryCode: 'EG',
    address: '5 Mohamed Mazhar Street, Zamalek, Cairo',
    starRating: 3,
    amenities: ['Free Wi-Fi', 'Garden', 'Breakfast included'],
    description: 'A quiet guesthouse on Zamalek island. No reviews yet.',
    moderator: 'M4',
  },
  {
    id: 'H4',
    name: 'Karnak View Hotel',
    cityId: 'luxor',
    countryCode: 'EG',
    address: '20 Karnak Temple Street, East Bank, Luxor',
    starRating: 4,
    amenities: ['Free Wi-Fi', 'Pool', 'Nile view'],
    description: 'Walking distance from Karnak Temple on the East Bank.',
  },
];

// ---------- Money rows (seeded only with --with-money, after the currency switch) ----------

export const AIRLINE_CANCELLATION_RULES = [
  { daysBeforeDeparture: 7, refundPercent: 100 },
  { daysBeforeDeparture: 3, refundPercent: 50 },
  { daysBeforeDeparture: 1, refundPercent: 20 },
];

export interface SeedAirline {
  id: string;
  name: string;
  code: string;
  moderator: string;
  description: string;
  extraBagPrice: number;
  maxExtraBagsPerPassenger: number;
}

export const AIRLINES: SeedAirline[] = [
  { id: 'AL1', name: 'Lotus Wings', code: 'LWA', moderator: 'M1', description: 'Domestic and regional flights from Cairo.', extraBagPrice: 200, maxExtraBagsPerPassenger: 2 },
  { id: 'AL2', name: 'Papyrus Airways', code: 'PPA', moderator: 'M2', description: 'Gulf and regional routes.', extraBagPrice: 250, maxExtraBagsPerPassenger: 2 },
  { id: 'AL4', name: 'Sphinx Jet', code: 'SPX', moderator: 'M5', description: 'Airline used for the deactivation scenario.', extraBagPrice: 150, maxExtraBagsPerPassenger: 1 },
];

export interface SeedCabin {
  cabinClass: 'ECONOMY' | 'BUSINESS';
  totalSeats: number;
  price: number;
  freeBags: number;
  maxBagWeightKg: number;
}

const economy = (totalSeats: number, price = 1000): SeedCabin => ({ cabinClass: 'ECONOMY', totalSeats, price, freeBags: 1, maxBagWeightKg: 23 });
const business = (totalSeats: number, price = 2000): SeedCabin => ({ cabinClass: 'BUSINESS', totalSeats, price, freeBags: 2, maxBagWeightKg: 32 });

export interface SeedFlight {
  id: string;
  airline: string; // Seed airline ID
  flightNumber: string;
  from: string; // IATA
  to: string;
  dayOffset: number; // departure day = D + dayOffset, local time at the departure airport
  departs: string; // HH:mm local at the departure airport
  minutes: number;
  cabins: SeedCabin[];
  note: string;
  /** Past flights are first created on D + bookableOffset so they can be booked and paid normally;
   *  part 3 (evaluation.finish) then moves them to dayOffset and marks them Departed. */
  bookableOffset?: number;
}

export const FLIGHTS: SeedFlight[] = [
  { id: 'F1', airline: 'AL1', flightNumber: 'LWA101', from: 'CAI', to: 'LXR', dayOffset: 5, departs: '08:00', minutes: 65, cabins: [economy(60), business(12)], note: 'Outbound CAI-LXR, D+5' },
  { id: 'F2', airline: 'AL1', flightNumber: 'LWA102', from: 'LXR', to: 'CAI', dayOffset: 9, departs: '18:00', minutes: 65, cabins: [economy(60), business(12)], note: 'Return LXR-CAI, D+9' },
  { id: 'F3', airline: 'AL1', flightNumber: 'LWA301', from: 'CAI', to: 'DXB', dayOffset: 12, departs: '10:30', minutes: 210, cabins: [economy(1)], note: 'Last-seat flight: exactly 1 Economy seat' },
  { id: 'F4', airline: 'AL1', flightNumber: 'LWA401', from: 'CAI', to: 'LHR', dayOffset: 5, departs: '11:00', minutes: 330, cabins: [economy(40), business(8)], note: 'Flight with bookings FB1 (U1) and FB3 (U2)' },
  { id: 'F5', airline: 'AL1', flightNumber: 'LWA501', from: 'CAI', to: 'CDG', dayOffset: 15, departs: '09:15', minutes: 300, cabins: [economy(40), business(8)], note: 'Flight to cancel (FB5)' },
  { id: 'F6', airline: 'AL1', flightNumber: 'LWA601', from: 'CAI', to: 'FRA', dayOffset: -10, departs: '07:45', minutes: 270, cabins: [economy(40)], note: 'Departed flight (FB6 past booking)', bookableOffset: 3 },
  { id: 'F7', airline: 'AL1', flightNumber: 'LWA701', from: 'CAI', to: 'HND', dayOffset: 20, departs: '23:30', minutes: 780, cabins: [economy(40), business(8)], note: 'Time-zone flight (Africa/Cairo to Asia/Tokyo)' },
  { id: 'F8', airline: 'AL2', flightNumber: 'PPA801', from: 'CAI', to: 'RUH', dayOffset: 10, departs: '14:00', minutes: 150, cabins: [economy(40)], note: "Other airline's flight (cross-ownership attempt)" },
  { id: 'F9', airline: 'AL4', flightNumber: 'SPX901', from: 'CAI', to: 'DXB', dayOffset: 14, departs: '16:20', minutes: 210, cabins: [economy(40)], note: 'Deactivation flight (FB4)' },
  { id: 'F10', airline: 'AL2', flightNumber: 'PPA110', from: 'DXB', to: 'CAI', dayOffset: 5, departs: '09:00', minutes: 220, cabins: [economy(40), business(8)], note: 'Itinerary flight search: DXB-CAI, D+5' },
  { id: 'F11', airline: 'AL2', flightNumber: 'PPA111', from: 'CAI', to: 'DXB', dayOffset: 8, departs: '19:00', minutes: 210, cabins: [economy(40), business(8)], note: 'Itinerary flight search: CAI-DXB, D+8' },
  // BON-CHG (FLT-27): same route and cabins as F4, one day later and dearer, so changing FB3 shows a fare difference paid with Stripe.
  { id: 'CHG1', airline: 'AL1', flightNumber: 'LWA402', from: 'CAI', to: 'LHR', dayOffset: 6, departs: '11:00', minutes: 330, cabins: [economy(40, 1200), business(8, 2200)], note: 'BON-CHG alternative flight for FB3 / FB1 (same route and cabin as F4)' },
];

// EMPTY: a route/date with no flights (checked, never created).
export const EMPTY_SEARCH = { from: 'CAI', to: 'JFK', dayOffset: 5 };

export interface SeedRoom {
  id: string;
  hotel: string;
  roomNumber: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  blocked?: [number, number]; // inclusive night offsets from D
  note: string;
}

export const ROOMS: SeedRoom[] = [
  { id: 'R1', hotel: 'H1', roomNumber: '101', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1000, note: 'Free D+5 to D+8 (HB2 on D+20 to D+22)' },
  { id: 'R2', hotel: 'H1', roomNumber: '102', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1500, note: 'Free D+5 to D+8' },
  { id: 'R3', hotel: 'H1', roomNumber: '103', type: 'Twin', beds: 2, maxOccupancy: 2, pricePerNight: 1200, note: 'Free D+5 to D+8' },
  { id: 'R4', hotel: 'H1', roomNumber: '104', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1100, note: 'HB5 D+6 to D+7' },
  { id: 'R5', hotel: 'H1', roomNumber: '105', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1000, blocked: [5, 8], note: 'Blocked D+5 to D+8' },
  { id: 'R6', hotel: 'H1', roomNumber: '106', type: 'Suite', beds: 1, maxOccupancy: 2, pricePerNight: 2000, note: 'Never reserved (deletable)' },
  { id: 'R7', hotel: 'H1', roomNumber: '107', type: 'Suite', beds: 1, maxOccupancy: 2, pricePerNight: 2000, note: 'Past reservation HB1 (deletion rejected)' },
  { id: 'R8', hotel: 'H1', roomNumber: '108', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 900, note: 'HB4 D+5 to D+6' },
  { id: 'H2-201', hotel: 'H2', roomNumber: '201', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 800, note: 'H2 free room' },
  { id: 'H2-202', hotel: 'H2', roomNumber: '202', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 800, note: 'H2 free room' },
  { id: 'H4-401', hotel: 'H4', roomNumber: '401', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1000, note: 'Luxor room, free D+7 to D+9' },
  { id: 'H4-402', hotel: 'H4', roomNumber: '402', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 1300, note: 'Luxor room, free D+7 to D+9' },
];

// Every room is available from D+1 to D+30 (inclusive nights).
export const ROOM_AVAILABLE_FROM = 1;
export const ROOM_AVAILABLE_TO = 30;

// ---------- Itineraries (budget entries carry their own currency) ----------

export interface SeedActivity {
  name: string;
  description: string;
  time?: string;
  cost?: number;
  currency?: string;
}
export interface SeedBudget {
  category: 'FOOD' | 'ACCOMMODATION' | 'IN_CITY_TRANSPORT' | 'ACTIVITIES';
  description: string;
  amount: number;
  currency: string;
}
export interface SeedTransport {
  fromCityId: string;
  toCityId: string;
  mode: 'TRAIN' | 'BUS' | 'FLIGHT' | 'CAR' | 'FERRY' | 'OTHER';
  amount: number;
  currency: string;
}
export interface SeedDay {
  cityId: string;
  notes?: string;
  activities?: SeedActivity[];
  budgets?: SeedBudget[];
  transport?: SeedTransport[];
}
export interface SeedItinerary {
  id: string;
  owner: string;
  title: string;
  countryIds: string[];
  startOffset: number;
  visibility: 'PRIVATE' | 'PUBLIC';
  days: SeedDay[];
}

const sightseeing = (name: string, description: string, time?: string): SeedActivity => ({ name, description, time });

const sixtyDays: SeedDay[] = Array.from({ length: 60 }, (_, i) => ({
  cityId: i < 30 ? 'cairo' : 'luxor',
  notes: `Day ${i + 1} of the long Egypt trip.`,
}));

export const ITINERARIES: SeedItinerary[] = [
  {
    id: 'I1',
    owner: 'U1',
    title: 'Cairo and Luxor in four days',
    countryIds: ['EG'],
    startOffset: 5,
    visibility: 'PRIVATE',
    days: [
      { cityId: 'cairo', notes: 'Arrive and explore downtown.', activities: [sightseeing('Egyptian Museum', 'Tutankhamun galleries and the royal mummies.', '10:00')] },
      { cityId: 'cairo', notes: 'Pyramids day.', activities: [sightseeing('Giza Pyramids', 'Pyramids and the Sphinx with a guide.', '08:30')] },
      { cityId: 'luxor', notes: 'East Bank temples.', activities: [sightseeing('Karnak Temple', 'Hypostyle hall and the sacred lake.', '07:00')] },
      { cityId: 'luxor', notes: 'West Bank.', activities: [sightseeing('Valley of the Kings', 'Three royal tombs on the West Bank.', '06:30')] },
    ],
  },
  {
    id: 'I2',
    owner: 'U1',
    title: 'Nile cruise week',
    countryIds: ['EG'],
    startOffset: 10,
    visibility: 'PUBLIC',
    days: [
      { cityId: 'cairo', notes: 'Start in Cairo.', activities: [{ name: 'Khan el-Khalili', description: 'Old bazaar and Fishawy cafe.', time: '17:00', cost: 300, currency: 'EGP' }], budgets: [{ category: 'FOOD', description: 'Dinner at the bazaar', amount: 400, currency: 'EGP' }] },
      { cityId: 'cairo', notes: 'Fly to Luxor in the evening.', activities: [sightseeing('Coptic Cairo', 'Hanging Church and Ben Ezra Synagogue.', '10:00')], budgets: [{ category: 'IN_CITY_TRANSPORT', description: 'Taxi to the airport', amount: 250, currency: 'EGP' }] },
      { cityId: 'luxor', notes: 'Board the Nile cruise.', activities: [{ name: 'Luxor Temple at night', description: 'Evening visit to Luxor Temple.', time: '19:00', cost: 400, currency: 'EGP' }], transport: [{ fromCityId: 'cairo', toCityId: 'luxor', mode: 'FLIGHT', amount: 1000, currency: 'EGP' }], budgets: [{ category: 'ACCOMMODATION', description: 'Cruise cabin', amount: 3000, currency: 'EGP' }] },
      { cityId: 'luxor', notes: 'Sailing on the Nile.', activities: [sightseeing('Felucca ride', 'Sunset felucca on the Nile.', '16:30')] },
      { cityId: 'luxor', notes: 'Last day on the cruise.', activities: [sightseeing('Hot air balloon', 'Sunrise balloon over the West Bank.', '05:30')], budgets: [{ category: 'FOOD', description: 'Farewell dinner', amount: 600, currency: 'EGP' }] },
    ],
  },
  {
    id: 'I3',
    owner: 'U1',
    title: 'Sixty days across Egypt',
    countryIds: ['EG'],
    startOffset: 30,
    visibility: 'PUBLIC',
    days: sixtyDays,
  },
  {
    id: 'I4',
    owner: 'U1',
    title: 'Budget weekend in Egypt',
    countryIds: ['EG'],
    startOffset: 12,
    visibility: 'PRIVATE',
    days: [
      {
        cityId: 'cairo',
        notes: 'All costs in EGP: total 4,500.',
        budgets: [
          { category: 'FOOD', description: 'Meals', amount: 500, currency: 'EGP' },
          { category: 'ACCOMMODATION', description: 'Hotel night', amount: 2000, currency: 'EGP' },
          { category: 'IN_CITY_TRANSPORT', description: 'Metro and taxis', amount: 300, currency: 'EGP' },
        ],
        activities: [{ name: 'Cairo Tower', description: 'View over the city at sunset.', time: '17:30', cost: 700, currency: 'EGP' }],
      },
      {
        cityId: 'luxor',
        notes: 'Train to Luxor.',
        transport: [{ fromCityId: 'cairo', toCityId: 'luxor', mode: 'TRAIN', amount: 1000, currency: 'EGP' }],
      },
    ],
  },
  {
    id: 'I5',
    owner: 'U1',
    title: 'Mixed currency day trip',
    countryIds: ['EG'],
    startOffset: 14,
    visibility: 'PRIVATE',
    days: [
      {
        cityId: 'cairo',
        notes: 'Food in EGP, the tour in USD.',
        budgets: [{ category: 'FOOD', description: 'Meals', amount: 1000, currency: 'EGP' }],
        activities: [{ name: 'Private Saqqara tour', description: 'Guided tour priced in USD.', time: '09:00', cost: 50, currency: 'USD' }],
      },
    ],
  },
  {
    id: 'I6',
    owner: 'U5',
    title: 'Weekend in Cairo',
    countryIds: ['EG'],
    startOffset: 18,
    visibility: 'PUBLIC',
    days: [
      { cityId: 'cairo', notes: 'Islamic Cairo.', activities: [sightseeing('Al-Azhar Park', 'Gardens and city views.', '16:00')] },
      { cityId: 'cairo', notes: 'Museums.', activities: [sightseeing('Grand Egyptian Museum', 'The new museum near the pyramids.', '10:00')] },
    ],
  },
  {
    id: 'I7',
    owner: 'U2',
    title: 'Dubai stopover',
    countryIds: ['AE'],
    startOffset: 22,
    visibility: 'PUBLIC',
    days: [
      { cityId: 'dubai', notes: 'Downtown Dubai.', activities: [sightseeing('Dubai Mall', 'Aquarium and fountain show.', '18:00')] },
      { cityId: 'dubai', notes: 'Old Dubai.', activities: [sightseeing('Dubai Creek', 'Abra ride and the souks.', '10:00')] },
    ],
  },
];

// ---------- Blog ----------

export interface SeedPost {
  id: string;
  author: string;
  title: string;
  content: string;
  tags: string[];
  status: 'draft' | 'published';
  createdOffset: number; // days before D
  likers?: string[]; // seed user IDs
}

const searchAuthors = ['X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8', 'U5', 'U6', 'U7'];
const likerPool = ['U1', 'U2', 'U5', 'U6', 'U7', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8'];
// P4-P14: distinct scores 11..3 for P4-P12, then P13 and P14 both score 2 (P13 newer).
const searchScores = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 2];
const searchTitles = [
  'Sunrise over Luxor from a hot air balloon',
  'Three days on the Luxor West Bank',
  'Karnak by night: the Luxor sound and light show',
  'Eating my way through Luxor',
  'Luxor on a budget',
  'Cycling the Luxor countryside',
  'A family trip to Luxor',
  'Luxor Temple at golden hour',
  'Where to stay in Luxor',
  'Luxor in the summer heat',
  'First time in Luxor: what I learned',
];

export const POSTS: SeedPost[] = [
  { id: 'P1', author: 'U1', title: 'Draft: packing list for Egypt', content: 'Still writing this one: what to pack for Cairo and Luxor in December.', tags: ['egypt', 'packing'], status: 'draft', createdOffset: 2 },
  { id: 'P2', author: 'U1', title: 'A week on the Nile', content: 'From Cairo up the Nile by cruise boat: temples, feluccas and long dinners on deck.', tags: ['egypt', 'nile'], status: 'published', createdOffset: 9, likers: ['U2'] },
  { id: 'P3', author: 'U2', title: 'A long weekend in Dubai', content: 'Desert safari, the creek and the old souks in three days.', tags: ['dubai'], status: 'published', createdOffset: 12 },
  ...searchTitles.map((title, i): SeedPost => {
    const author = searchAuthors[i];
    return {
      id: `P${i + 4}`,
      author,
      title,
      content: `${title}. Notes and tips from my trip to Luxor, Egypt.`,
      tags: ['luxor', 'egypt'],
      status: 'published',
      createdOffset: i === 9 ? 3 : i === 10 ? 6 : 20 - i,
      likers: likerPool.filter((u) => u !== author).slice(0, searchScores[i]),
    };
  }),
  { id: 'P15', author: 'U5', title: 'My first Cairo food tour', content: 'Koshary, feteer and sugarcane juice in one afternoon.', tags: ['cairo', 'food'], status: 'published', createdOffset: 4 },
];

export interface SeedComment {
  id: string;
  post: string;
  author: string;
  text: string;
}

export const COMMENTS: SeedComment[] = [
  { id: 'C1', post: 'P2', author: 'U2', text: 'Great write-up! Which cruise company did you use?' },
  { id: 'C2', post: 'P2', author: 'X2', text: 'This cruise was a total rip-off, avoid it.' },
  { id: 'C3', post: 'P3', author: 'X3', text: 'Buy cheap fake watches at my shop, link in bio!' },
  { id: 'C-U5', post: 'P2', author: 'U5', text: 'Adding this to my list for next spring.' },
];

// ---------- Reports and audit history ----------

export interface SeedReport {
  id: string;
  reporter: string;
  contentType: 'post' | 'comment' | 'review' | 'itinerary';
  target: string; // seed ID of the reported content
  reason: string;
}

export const REPORTS: SeedReport[] = [
  { id: 'REP1', reporter: 'X1', contentType: 'post', target: 'P5', reason: 'Copied text from another travel site.' },
  { id: 'REP2', reporter: 'X5', contentType: 'comment', target: 'C2', reason: 'Insulting and not helpful.' },
  // REP3 (a review in RV1) needs a Completed stay, so it is created after the bookings.
  { id: 'REP4', reporter: 'X4', contentType: 'itinerary', target: 'I7', reason: 'Contains misleading prices.' },
];

export interface SeedAudit {
  id: string;
  action: string;
  targetType: string;
  target: string; // seed user ID
  daysAgo: number;
}

export const AUDIT_LOGS: SeedAudit[] = [
  { id: 'LOG1-a', action: 'MODERATOR_CREATED', targetType: 'account', target: 'M3', daysAgo: 20 },
  { id: 'LOG1-b', action: 'MODERATOR_CREATED', targetType: 'account', target: 'M4', daysAgo: 19 },
  { id: 'LOG1-c', action: 'ACCOUNT_SUSPENDED', targetType: 'account', target: 'U3', daysAgo: 7 },
];

// ---------- Bookings (part 2 books and pays them on the deployed site; part 3 finishes them) ----------

export type BookingOutcome = 'confirmed' | 'cancelled' | 'completed' | 'expired';

export interface SeedFlightBooking {
  id: string;
  user: string;
  flight: string;
  cabin: 'ECONOMY' | 'BUSINESS';
  outcome: BookingOutcome;
  note: string;
}

export const FLIGHT_BOOKINGS: SeedFlightBooking[] = [
  { id: 'FB1', user: 'U1', flight: 'F4', cabin: 'ECONOMY', outcome: 'confirmed', note: 'U1 protected booking: never cancel' },
  { id: 'FB2', user: 'U1', flight: 'F7', cabin: 'ECONOMY', outcome: 'cancelled', note: 'U1 cancelled booking (real Stripe refund)' },
  { id: 'FB3', user: 'U2', flight: 'F4', cabin: 'ECONOMY', outcome: 'confirmed', note: 'Fallback: 1 adult Economy one-way, total 1,000' },
  { id: 'FB4', user: 'U6', flight: 'F9', cabin: 'ECONOMY', outcome: 'confirmed', note: 'Booking on AL4' },
  { id: 'FB5', user: 'U2', flight: 'F5', cabin: 'ECONOMY', outcome: 'confirmed', note: 'Booking on F5 (flight to cancel)' },
  { id: 'FB6', user: 'U1', flight: 'F6', cabin: 'ECONOMY', outcome: 'completed', note: 'Past booking (F6 departed)' },
  { id: 'FB7', user: 'U2', flight: 'F8', cabin: 'ECONOMY', outcome: 'expired', note: 'Expired hold, PaymentIntent cancelled' },
];

export interface SeedHotelBooking {
  id: string;
  user: string;
  hotel: string;
  room: string;
  stay: [number, number]; // check-in / check-out offsets from D when booked
  past?: [number, number]; // where part 3 moves a completed stay
  outcome: BookingOutcome;
  rating?: number; // review written after completion (RV1)
  review?: string;
  note: string;
}

const reviewers = ['U5', 'U6', 'U7', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8'];
const reviewTexts = [
  'Lovely Nile view and very helpful staff.',
  'Clean rooms, breakfast could be better.',
  'Great location in Garden City.',
  'Quiet room and a comfortable bed.',
  'The pool was closed, but the staff made up for it.',
  'Excellent service from check-in to check-out.',
  'Good value for the price.',
  'Room was smaller than in the photos.',
  'Would stay again on my next Cairo trip.',
  'Airport shuttle was on time, thank you!',
  'Perfect for a short city break.',
];
const reviewRatings = [5, 4, 5, 4, 3, 5, 4, 2, 5, 4, 4];

export const HOTEL_BOOKINGS: SeedHotelBooking[] = [
  { id: 'HB1', user: 'U1', hotel: 'H1', room: 'R7', stay: [25, 26], past: [-6, -4], outcome: 'completed', note: 'Completed stay, no review yet' },
  { id: 'HB2', user: 'U1', hotel: 'H1', room: 'R1', stay: [20, 22], outcome: 'confirmed', note: 'U1 protected stay: never cancel' },
  { id: 'HB3', user: 'U7', hotel: 'H4', room: 'H4-402', stay: [10, 11], outcome: 'expired', note: 'Expired reservation, room released' },
  { id: 'HB4', user: 'U2', hotel: 'H1', room: 'R8', stay: [5, 6], outcome: 'confirmed', note: 'Fallback reservation (900, refund 450)' },
  { id: 'HB5', user: 'U2', hotel: 'H1', room: 'R4', stay: [6, 7], outcome: 'confirmed', note: 'Conflict reservation' },
  { id: 'HB6', user: 'U1', hotel: 'H4', room: 'H4-401', stay: [12, 13], outcome: 'cancelled', note: 'Cancelled reservation (real Stripe refund)' },
  ...reviewers.map((user, i): SeedHotelBooking => ({
    id: `RV1-${i + 1}`,
    user,
    hotel: 'H1',
    room: i % 2 === 0 ? 'R2' : 'R3',
    stay: [23 + Math.floor(i / 2), 24 + Math.floor(i / 2)],
    past: [-70 + i * 5, -68 + i * 5],
    outcome: 'completed',
    rating: reviewRatings[i],
    review: reviewTexts[i],
    note: `Completed stay reviewed by ${user}`,
  })),
];

// REP3: a report on a review in RV1 (the review by X5, reported by X6).
export const REVIEW_REPORT = { id: 'REP3', reporter: 'X6', reviewOf: 'RV1-8', reason: 'Unfair review, the photos match the room.' };
