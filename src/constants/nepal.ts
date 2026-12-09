export const NEPAL_PROVINCES = [
  'Koshi',
  'Madhesh',
  'Bagmati',
  'Gandaki',
  'Lumbini',
  'Karnali',
  'Sudurpashchim',
] as const;

export type NepalProvince = (typeof NEPAL_PROVINCES)[number];

export interface DeliveryHubZone {
  id: string;
  label: string;
  city: string;
  district: string;
  province: NepalProvince;
  pinCode: string;
  lat: number;
  lng: number;
}

export const NEPAL_DELIVERY_HUBS: DeliveryHubZone[] = [
  {
    id: 'ktm-core',
    label: 'Kathmandu Valley · New Road',
    city: 'Kathmandu',
    district: 'Kathmandu',
    province: 'Bagmati',
    pinCode: '44600',
    lat: 27.7172,
    lng: 85.324,
  },
  {
    id: 'lalitpur-patan',
    label: 'Lalitpur · Patan Durbar / Jhamsikhel',
    city: 'Lalitpur',
    district: 'Lalitpur',
    province: 'Bagmati',
    pinCode: '44700',
    lat: 27.6644,
    lng: 85.3188,
  },
  {
    id: 'bhaktapur-hub',
    label: 'Bhaktapur · Suryabinayak',
    city: 'Bhaktapur',
    district: 'Bhaktapur',
    province: 'Bagmati',
    pinCode: '44800',
    lat: 27.671,
    lng: 85.4298,
  },
  {
    id: 'pokhara-hub',
    label: 'Pokhara · Lakeside',
    city: 'Pokhara',
    district: 'Kaski',
    province: 'Gandaki',
    pinCode: '33700',
    lat: 28.2096,
    lng: 83.9856,
  },
  {
    id: 'biratnagar-hub',
    label: 'Biratnagar · Traffic Chowk',
    city: 'Biratnagar',
    district: 'Morang',
    province: 'Koshi',
    pinCode: '56613',
    lat: 26.4525,
    lng: 87.2718,
  },
  {
    id: 'chitwan-hub',
    label: 'Bharatpur · Narayangadh',
    city: 'Bharatpur',
    district: 'Chitwan',
    province: 'Bagmati',
    pinCode: '44200',
    lat: 27.6833,
    lng: 84.4333,
  },
  {
    id: 'butwal-hub',
    label: 'Butwal · Milanchowk',
    city: 'Butwal',
    district: 'Rupandehi',
    province: 'Lumbini',
    pinCode: '32907',
    lat: 27.7006,
    lng: 83.4484,
  },
  {
    id: 'janakpur-hub',
    label: 'Janakpur · Bhanuchowk',
    city: 'Janakpur',
    district: 'Dhanusha',
    province: 'Madhesh',
    pinCode: '45600',
    lat: 26.7271,
    lng: 85.9407,
  },
  {
    id: 'surkhet-hub',
    label: 'Birendranagar · Surkhet',
    city: 'Birendranagar',
    district: 'Surkhet',
    province: 'Karnali',
    pinCode: '21700',
    lat: 28.5983,
    lng: 81.6134,
  },
  {
    id: 'dhangadhi-hub',
    label: 'Dhangadhi · Chauraha',
    city: 'Dhangadhi',
    district: 'Kailali',
    province: 'Sudurpashchim',
    pinCode: '10900',
    lat: 28.6852,
    lng: 80.5683,
  },
];

export const NEPAL_PHONE_REGEX = /^(\+977[-\s]?)?(9[678]\d{8}|0\d{7,9})$/;

export const RETURN_REASON_OPTIONS = [
  'Damaged item received',
  'Defective or not working',
  'Wrong product delivered',
  'Missing item from package',
  'Missing accessories',
  'Not as described on listing',
  'Size / fit or colour issue',
  'Other valid issue',
] as const;

export const CANCELLATION_REASONS = [
  'Ordered by mistake',
  'Found a better price elsewhere',
  'Expected delivery is too late',
  'Need to change delivery address or payment method',
  'No longer needed',
] as const;
