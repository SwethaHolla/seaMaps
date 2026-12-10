export interface SeedPort {
  name: string;
  country: string;
  lat: number;
  lng: number;
}

export const PORTS: SeedPort[] = [
  { name: 'Rotterdam', country: 'Netherlands', lat: 51.9494, lng: 4.1052 },
  { name: 'Singapore', country: 'Singapore', lat: 1.2644, lng: 103.8198 },
  { name: 'Hamburg', country: 'Germany', lat: 53.5461, lng: 9.9661 },
  { name: 'Antwerp', country: 'Belgium', lat: 51.2603, lng: 4.3813 },
  { name: 'Shanghai', country: 'China', lat: 31.2304, lng: 121.4737 },
  { name: 'Jebel Ali', country: 'United Arab Emirates', lat: 24.9857, lng: 55.0272 },
  { name: 'Los Angeles', country: 'United States', lat: 33.7395, lng: -118.261 },
  { name: 'Piraeus', country: 'Greece', lat: 37.9475, lng: 23.6425 },
  { name: 'Mumbai', country: 'India', lat: 18.9388, lng: 72.8354 },
  { name: 'Santos', country: 'Brazil', lat: -23.9535, lng: -46.334 },
];
