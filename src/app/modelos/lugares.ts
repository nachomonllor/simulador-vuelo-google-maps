export interface Lugar {
  nombre: string;
  lat: number;
  lon: number;
  alt: number;    // metros sobre el suelo al arrancar
  rumbo: number;  // grados: 0 norte, 90 este
  calle: { lat: number; lon: number };   // dónde aparece el auto (en la calle más cercana)
}

// Para sumar un lugar, copiá una línea: lat y lon salen de Google Maps
export const LUGARES: Lugar[] = [
  { nombre: 'Wilde',                  lat: -34.7300, lon: -58.3200, alt: 500, rumbo: 0, calle: { lat: -34.6990, lon: -58.3205 } },
  { nombre: 'Obelisco, Buenos Aires', lat: -34.6300, lon: -58.3816, alt: 500, rumbo: 0, calle: { lat: -34.6050, lon: -58.3816 } },
  { nombre: 'Puerto Madero',          lat: -34.6400, lon: -58.3630, alt: 500, rumbo: 0, calle: { lat: -34.6110, lon: -58.3640 } },
  { nombre: 'Riachuelo, La Boca',     lat: -34.6440, lon: -58.3400, alt: 400, rumbo: 290, calle: { lat: -34.6385, lon: -58.3620 } },
  { nombre: 'Manhattan, Nueva York',  lat: 40.6800,  lon: -74.0250, alt: 600, rumbo: 25, calle: { lat: 40.7580, lon: -73.9855 } },
];
