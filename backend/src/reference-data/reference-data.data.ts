// GEN-12 and project description section 5.1.
// Official workbook snapshot retrieved 2026-11-07:
// https://docs.google.com/spreadsheets/d/1SlKUTRqlHuBJAMC-Z-QOZzSrzKpGHT_TgQUI5gVm-BA/edit
// Keep the source columns and identifiers unchanged here; mapping happens in the seed runner.

export const countries = [
  { code: 'EG', name: 'Egypt', currency: 'EGP' },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
  { code: 'US', name: 'United States', currency: 'USD' },
  { code: 'FR', name: 'France', currency: 'EUR' },
  { code: 'DE', name: 'Germany', currency: 'EUR' },
  { code: 'JP', name: 'Japan', currency: 'JPY' },
  { code: 'SA', name: 'Saudi Arabia', currency: 'SAR' },
];

export const cities = [
  { city_id: 'cairo', name: 'Cairo', country_code: 'EG' },
  { city_id: 'dubai', name: 'Dubai', country_code: 'AE' },
  { city_id: 'london', name: 'London', country_code: 'GB' },
  { city_id: 'new_york', name: 'New York', country_code: 'US' },
  { city_id: 'paris', name: 'Paris', country_code: 'FR' },
  { city_id: 'tokyo', name: 'Tokyo', country_code: 'JP' },
  { city_id: 'riyadh', name: 'Riyadh', country_code: 'SA' },
  { city_id: 'frankfurt', name: 'Frankfurt', country_code: 'DE' },
  // Not in the 2026-11-07 workbook: added for the final evaluation Seed List (F1/F2 CAI-LXR, H4, I1).
  { city_id: 'luxor', name: 'Luxor', country_code: 'EG' },
];

export const airports = [
  {
    iata_code: 'CAI',
    name: 'Cairo International Airport',
    city_id: 'cairo',
    country_code: 'EG',
    time_zone: 'Africa/Cairo',
  },
  {
    iata_code: 'DXB',
    name: 'Dubai International Airport',
    city_id: 'dubai',
    country_code: 'AE',
    time_zone: 'Asia/Dubai',
  },
  {
    iata_code: 'LHR',
    name: 'Heathrow Airport',
    city_id: 'london',
    country_code: 'GB',
    time_zone: 'Europe/London',
  },
  {
    iata_code: 'JFK',
    name: 'John F. Kennedy International Airport',
    city_id: 'new_york',
    country_code: 'US',
    time_zone: 'America/New_York',
  },
  {
    iata_code: 'CDG',
    name: 'Charles de Gaulle Airport',
    city_id: 'paris',
    country_code: 'FR',
    time_zone: 'Europe/Paris',
  },
  {
    iata_code: 'HND',
    name: 'Haneda Airport',
    city_id: 'tokyo',
    country_code: 'JP',
    time_zone: 'Asia/Tokyo',
  },
  {
    iata_code: 'RUH',
    name: 'King Khalid International Airport',
    city_id: 'riyadh',
    country_code: 'SA',
    time_zone: 'Asia/Riyadh',
  },
  {
    iata_code: 'FRA',
    name: 'Frankfurt Airport',
    city_id: 'frankfurt',
    country_code: 'DE',
    time_zone: 'Europe/Berlin',
  },
  // Not in the 2026-11-07 workbook: added for the final evaluation Seed List (F1/F2 CAI-LXR).
  {
    iata_code: 'LXR',
    name: 'Luxor International Airport',
    city_id: 'luxor',
    country_code: 'EG',
    time_zone: 'Africa/Cairo',
  },
];

export const attractions = [
  {
    attraction_id: 'att-1',
    name: 'Giza Pyramids and Sphinx',
    city_id: 'cairo',
  },
  {
    attraction_id: 'att-2',
    name: 'Burj Khalifa Observation Deck',
    city_id: 'dubai',
  },
  { attraction_id: 'att-3', name: 'British Museum', city_id: 'london' },
  { attraction_id: 'att-4', name: 'Central Park', city_id: 'new_york' },
  { attraction_id: 'att-5', name: 'Louvre Museum', city_id: 'paris' },
  { attraction_id: 'att-6', name: 'Senso-ji Temple', city_id: 'tokyo' },
  {
    attraction_id: 'att-7',
    name: 'Kingdom Centre Tower (Sky Bridge)',
    city_id: 'riyadh',
  },
  { attraction_id: 'att-8', name: 'Römerberg', city_id: 'frankfurt' },
];

// The workbook has no currency tab. Use its distinct country currency codes.
export const currencies = [
  ...new Set(countries.map(({ currency }) => currency)),
]
  .sort()
  .map((code) => ({ code }));
