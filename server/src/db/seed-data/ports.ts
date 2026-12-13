export interface SeedPort {
  name: string;
  country: string;
  lat: number;
  lng: number;
  cityLat: number;
  cityLng: number;
  timezone: string;
}

export const PORTS: SeedPort[] = [
  {
    name: 'Rotterdam',
    country: 'Netherlands',
    lat: 51.9494,
    lng: 4.1052,
    cityLat: 51.9225,
    cityLng: 4.4792,
    timezone: 'Europe/Amsterdam',
  },
  {
    name: 'Singapore',
    country: 'Singapore',
    lat: 1.2644,
    lng: 103.8198,
    cityLat: 1.2903,
    cityLng: 103.852,
    timezone: 'Asia/Singapore',
  },
  {
    name: 'Hamburg',
    country: 'Germany',
    lat: 53.5461,
    lng: 9.9661,
    cityLat: 53.5511,
    cityLng: 9.9937,
    timezone: 'Europe/Berlin',
  },
  {
    name: 'Antwerp',
    country: 'Belgium',
    lat: 51.2603,
    lng: 4.3813,
    cityLat: 51.2211,
    cityLng: 4.3997,
    timezone: 'Europe/Brussels',
  },
  {
    name: 'Shanghai',
    country: 'China',
    lat: 31.2304,
    lng: 121.4737,
    cityLat: 31.2304,
    cityLng: 121.4737,
    timezone: 'Asia/Shanghai',
  },
  {
    name: 'Jebel Ali',
    country: 'United Arab Emirates',
    lat: 24.9857,
    lng: 55.0272,
    cityLat: 25.2048,
    cityLng: 55.2708,
    timezone: 'Asia/Dubai',
  },
  {
    name: 'Los Angeles',
    country: 'United States',
    lat: 33.7395,
    lng: -118.261,
    cityLat: 34.0522,
    cityLng: -118.2437,
    timezone: 'America/Los_Angeles',
  },
  {
    name: 'Piraeus',
    country: 'Greece',
    lat: 37.9475,
    lng: 23.6425,
    cityLat: 37.9475,
    cityLng: 23.6425,
    timezone: 'Europe/Athens',
  },
  {
    name: 'Mumbai',
    country: 'India',
    lat: 18.9388,
    lng: 72.8354,
    cityLat: 19.076,
    cityLng: 72.8777,
    timezone: 'Asia/Kolkata',
  },
  {
    name: 'Santos',
    country: 'Brazil',
    lat: -23.9535,
    lng: -46.334,
    cityLat: -23.9608,
    cityLng: -46.3336,
    timezone: 'America/Sao_Paulo',
  },
];
