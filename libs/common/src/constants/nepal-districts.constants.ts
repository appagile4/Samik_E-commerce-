/**
 * Approximate position of each district's main town. Used as a shop's starting location until the
 * seller sets the exact spot, so a shop in Pokhara is not measured from Kathmandu.
 */
const DISTRICT_CENTRES: Record<string, [latitude: number, longitude: number]> = {
  achham: [29.12, 81.3],
  arghakhanchi: [27.98, 83.13],
  baglung: [28.27, 83.59],
  baitadi: [29.53, 80.47],
  bajhang: [29.55, 81.2],
  bajura: [29.44, 81.49],
  banke: [28.05, 81.62],
  bara: [27.03, 85.0],
  bardiya: [28.21, 81.34],
  bhaktapur: [27.672, 85.428],
  bhojpur: [27.17, 87.05],
  chitwan: [27.68, 84.43],
  dadeldhura: [29.3, 80.58],
  dailekh: [28.84, 81.71],
  dang: [28.04, 82.49],
  darchula: [29.85, 80.55],
  dhading: [27.91, 84.9],
  dhankuta: [26.98, 87.34],
  dhanusha: [26.73, 85.93],
  dolakha: [27.67, 86.05],
  dolpa: [28.94, 82.91],
  doti: [29.26, 80.94],
  gorkha: [28.0, 84.63],
  gulmi: [28.07, 83.25],
  humla: [29.97, 81.83],
  ilam: [26.91, 87.93],
  jajarkot: [28.7, 82.19],
  jhapa: [26.57, 88.08],
  jumla: [29.27, 82.18],
  kailali: [28.7, 80.59],
  kalikot: [29.14, 81.62],
  kanchanpur: [28.96, 80.18],
  kapilvastu: [27.55, 83.05],
  kaski: [28.21, 83.985],
  kathmandu: [27.7172, 85.324],
  kavrepalanchok: [27.62, 85.55],
  khotang: [27.2, 86.79],
  lalitpur: [27.667, 85.324],
  lamjung: [28.23, 84.38],
  mahottari: [26.65, 85.8],
  makwanpur: [27.43, 85.03],
  manang: [28.55, 84.24],
  morang: [26.455, 87.27],
  mugu: [29.55, 82.16],
  mustang: [28.78, 83.72],
  myagdi: [28.34, 83.57],
  nawalpur: [27.65, 84.12],
  nuwakot: [27.92, 85.16],
  okhaldhunga: [27.32, 86.5],
  palpa: [27.87, 83.55],
  panchthar: [27.13, 87.77],
  parasi: [27.53, 83.67],
  parbat: [28.22, 83.68],
  parsa: [27.01, 84.88],
  pyuthan: [28.1, 82.87],
  ramechhap: [27.33, 86.08],
  rasuwa: [28.11, 85.3],
  rautahat: [26.77, 85.28],
  rolpa: [28.3, 82.63],
  'rukum east': [28.63, 82.63],
  'rukum west': [28.63, 82.49],
  rupandehi: [27.59, 83.46],
  salyan: [28.38, 82.16],
  sankhuwasabha: [27.37, 87.21],
  saptari: [26.54, 86.75],
  sarlahi: [26.86, 85.56],
  sindhuli: [27.21, 85.91],
  sindhupalchok: [27.78, 85.71],
  siraha: [26.66, 86.2],
  solukhumbu: [27.51, 86.58],
  sunsari: [26.6, 87.15],
  surkhet: [28.6, 81.63],
  syangja: [28.09, 83.87],
  tanahun: [27.98, 84.27],
  taplejung: [27.35, 87.67],
  terhathum: [27.13, 87.54],
  udayapur: [26.79, 86.7],
};

const OTHER_NAMES: Record<string, string> = {
  kavre: 'kavrepalanchok',
  kapilbastu: 'kapilvastu',
  dhanusa: 'dhanusha',
  tanahu: 'tanahun',
  makawanpur: 'makwanpur',
  nawalparasi: 'nawalpur',
  'nawalparasi east': 'nawalpur',
  'nawalparasi west': 'parasi',
  sindhupalchowk: 'sindhupalchok',
  tehrathum: 'terhathum',
  chitawan: 'chitwan',
  'eastern rukum': 'rukum east',
  'western rukum': 'rukum west',
  rukum: 'rukum west',
  pokhara: 'kaski',
  bharatpur: 'chitwan',
  biratnagar: 'morang',
  butwal: 'rupandehi',
  birgunj: 'parsa',
  janakpur: 'dhanusha',
  nepalgunj: 'banke',
  dharan: 'sunsari',
  itahari: 'sunsari',
  hetauda: 'makwanpur',
  dhangadhi: 'kailali',
};

/** First of the given place names we know; Kathmandu when none is. */
export function resolveDistrictCentre(...names: Array<string | null | undefined>): {
  latitude: number;
  longitude: number;
} {
  for (const name of names) {
    const key = (name ?? '')
      .toLowerCase()
      .replace(/\b(district|metropolitan|sub-metropolitan|city|municipality)\b/g, '')
      .replace(/[^a-z ]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const centre = DISTRICT_CENTRES[OTHER_NAMES[key] ?? key];
    if (centre) return { latitude: centre[0], longitude: centre[1] };
  }
  return { latitude: DISTRICT_CENTRES.kathmandu[0], longitude: DISTRICT_CENTRES.kathmandu[1] };
}
