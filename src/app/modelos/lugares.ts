export interface Lugar {
  nombre: string;
  lat: number;
  lon: number;
  alt: number;    // metros sobre el suelo al arrancar
  rumbo: number;  // grados: 0 norte, 90 este
}

// Para sumar un lugar, copiá una línea: lat y lon salen de Google Maps
export const LUGARES: Lugar[] = [
  { nombre: 'Wilde',                  lat: -34.7300, lon: -58.3200, alt: 500, rumbo: 0 },
  { nombre: 'Obelisco, Buenos Aires', lat: -34.6300, lon: -58.3816, alt: 500, rumbo: 0 },
  { nombre: 'Puerto Madero',          lat: -34.6400, lon: -58.3630, alt: 500, rumbo: 0 },
  { nombre: 'Riachuelo, La Boca',     lat: -34.6440, lon: -58.3400, alt: 400, rumbo: 290 },
  { nombre: 'Manhattan, Nueva York',  lat: 40.6800,  lon: -74.0250, alt: 600, rumbo: 25 },
];
