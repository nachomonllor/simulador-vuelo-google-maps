/** Todo lo que se sabe del avión en un instante. Ángulos en radianes, distancias en metros. */
export interface EstadoVuelo {
  lat: number;        // grados
  lon: number;        // grados
  alt: number;        // altura absoluta, la que usa Cesium
  piso: number;       // altura absoluta del suelo debajo del avión
  rumbo: number;
  cabeceo: number;    // + nariz arriba
  alabeo: number;     // + inclinado a la derecha
  vel: number;        // metros por segundo
  velVertical: number;
  acelerador: number; // 0 a 1, lo que pide el piloto
  motor: number;      // 0 a 1, a cuánto gira la turbina (tarda en responder)
  g: number;
}

/** Lo que piden las teclas en este instante. */
export interface Mandos {
  palanca: number;    // -1 empujar (baja), +1 tirar (sube)
  giro: number;       // -1 izquierda, +1 derecha
  acelerar: number;   // -1 menos, +1 más
}

/** Lo que pide el piloto automático. */
export interface Objetivo {
  giro: number;       // velocidad de giro, radianes por segundo
  cabeceo: number;    // radianes
  vel: number;        // metros por segundo
}
