export interface SeedPort {
  name: string;
  country: string;
  lat: number;
  lng: number;
  timezone: string;
}

export const PORTS: SeedPort[] = [
  {
    name: 'Rotterdam',
    country: 'Netherlands',
    lat: 51.9494,
    lng: 4.1052,
    timezone: 'Europe/Amsterdam',
  },
  {
    name: 'Singapore',
    country: 'Singapore',
    lat: 1.2644,
    lng: 103.8198,
    timezone: 'Asia/Singapore',
  },
  {
    name: 'Hamburg',
    country: 'Germany',
    lat: 53.5461,
    lng: 9.9661,
    timezone: 'Europe/Berlin',
  },
  {
    name: 'Antwerp',
    country: 'Belgium',
    lat: 51.2603,
    lng: 4.3813,
    timezone: 'Europe/Brussels',
  },
  {
    name: 'Shanghai',
    country: 'China',
    lat: 31.2304,
    lng: 121.4737,
    timezone: 'Asia/Shanghai',
  },
  {
    name: 'Jebel Ali',
    country: 'United Arab Emirates',
    lat: 24.9857,
    lng: 55.0272,
    timezone: 'Asia/Dubai',
  },
  {
    name: 'Los Angeles',
    country: 'United States',
    lat: 33.7395,
    lng: -118.261,
    timezone: 'America/Los_Angeles',
  },
  {
    name: 'Piraeus',
    country: 'Greece',
    lat: 37.9475,
    lng: 23.6425,
    timezone: 'Europe/Athens',
  },
  {
    name: 'Mumbai',
    country: 'India',
    lat: 18.9388,
    lng: 72.8354,
    timezone: 'Asia/Kolkata',
  },
  {
    name: 'Santos',
    country: 'Brazil',
    lat: -23.9535,
    lng: -46.334,
    timezone: 'America/Sao_Paulo',
  },
];
