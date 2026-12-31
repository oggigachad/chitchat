export interface CityItem {
  city: string;
  region: string;
  country: string;
  label: string;
}

export const POPULAR_CITIES: CityItem[] = [
  { city: 'Mumbai', region: 'Maharashtra', country: 'India', label: 'Mumbai, Maharashtra, India' },
  { city: 'Delhi', region: 'Delhi', country: 'India', label: 'Delhi, India' },
  { city: 'Bengaluru', region: 'Karnataka', country: 'India', label: 'Bengaluru, Karnataka, India' },
  { city: 'Hyderabad', region: 'Telangana', country: 'India', label: 'Hyderabad, Telangana, India' },
  { city: 'Ahmedabad', region: 'Gujarat', country: 'India', label: 'Ahmedabad, Gujarat, India' },
  { city: 'Chennai', region: 'Tamil Nadu', country: 'India', label: 'Chennai, Tamil Nadu, India' },
  { city: 'Kolkata', region: 'West Bengal', country: 'India', label: 'Kolkata, West Bengal, India' },
  { city: 'Pune', region: 'Maharashtra', country: 'India', label: 'Pune, Maharashtra, India' },
  { city: 'Jaipur', region: 'Rajasthan', country: 'India', label: 'Jaipur, Rajasthan, India' },
  { city: 'Thane', region: 'Maharashtra', country: 'India', label: 'Thane, Maharashtra, India' },
  { city: 'Navi Mumbai', region: 'Maharashtra', country: 'India', label: 'Navi Mumbai, Maharashtra, India' },
  { city: 'Noida', region: 'Uttar Pradesh', country: 'India', label: 'Noida, Uttar Pradesh, India' },
  { city: 'Gurugram', region: 'Haryana', country: 'India', label: 'Gurugram, Haryana, India' },
  { city: 'Chandigarh', region: 'Punjab', country: 'India', label: 'Chandigarh, India' },
  { city: 'New York', region: 'New York', country: 'USA', label: 'New York, NY, USA' },
  { city: 'Los Angeles', region: 'California', country: 'USA', label: 'Los Angeles, CA, USA' },
  { city: 'San Francisco', region: 'California', country: 'USA', label: 'San Francisco, CA, USA' },
  { city: 'Chicago', region: 'Illinois', country: 'USA', label: 'Chicago, IL, USA' },
  { city: 'Miami', region: 'Florida', country: 'USA', label: 'Miami, FL, USA' },
  { city: 'Seattle', region: 'Washington', country: 'USA', label: 'Seattle, WA, USA' },
  { city: 'Austin', region: 'Texas', country: 'USA', label: 'Austin, TX, USA' },
  { city: 'London', region: 'Greater London', country: 'United Kingdom', label: 'London, United Kingdom' },
  { city: 'Manchester', region: 'Greater Manchester', country: 'United Kingdom', label: 'Manchester, United Kingdom' },
  { city: 'Paris', region: 'Île-de-France', country: 'France', label: 'Paris, France' },
  { city: 'Berlin', region: 'Berlin', country: 'Germany', label: 'Berlin, Germany' },
  { city: 'Tokyo', region: 'Kanto', country: 'Japan', label: 'Tokyo, Japan' },
  { city: 'Kyoto', region: 'Kansai', country: 'Japan', label: 'Kyoto, Japan' },
  { city: 'Dubai', region: 'Dubai', country: 'UAE', label: 'Dubai, United Arab Emirates' },
  { city: 'Abu Dhabi', region: 'Abu Dhabi', country: 'UAE', label: 'Abu Dhabi, United Arab Emirates' },
  { city: 'Singapore', region: 'Singapore', country: 'Singapore', label: 'Singapore, Singapore' },
  { city: 'Toronto', region: 'Ontario', country: 'Canada', label: 'Toronto, Ontario, Canada' },
  { city: 'Vancouver', region: 'British Columbia', country: 'Canada', label: 'Vancouver, BC, Canada' },
  { city: 'Sydney', region: 'New South Wales', country: 'Australia', label: 'Sydney, NSW, Australia' },
  { city: 'Melbourne', region: 'Victoria', country: 'Australia', label: 'Melbourne, VIC, Australia' },
  { city: 'Amsterdam', region: 'North Holland', country: 'Netherlands', label: 'Amsterdam, Netherlands' },
  { city: 'Seoul', region: 'Seoul Capital Area', country: 'South Korea', label: 'Seoul, South Korea' },
];

export const searchCities = (query: string): CityItem[] => {
  const clean = query.trim().toLowerCase();
  if (!clean) return POPULAR_CITIES.slice(0, 6);
  return POPULAR_CITIES.filter(
    (c) =>
      c.city.toLowerCase().includes(clean) ||
      c.region.toLowerCase().includes(clean) ||
      c.country.toLowerCase().includes(clean) ||
      c.label.toLowerCase().includes(clean)
  ).slice(0, 6);
};

export const detectCurrentCity = async (): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation not supported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10`
          );
          if (res.ok) {
            const data = await res.json();
            const addr = data.address || {};
            const city =
              addr.city ||
              addr.town ||
              addr.village ||
              addr.county ||
              addr.state_district ||
              addr.state ||
              '';
            const country = addr.country || '';
            if (city && country) {
              resolve(`${city}, ${country}`);
              return;
            } else if (city) {
              resolve(city);
              return;
            }
          }
          resolve(`Near (${latitude.toFixed(2)}, ${longitude.toFixed(2)})`);
        } catch {
          resolve('Local Area');
        }
      },
      (err) => {
        reject(err);
      },
      { timeout: 7000 }
    );
  });
};

