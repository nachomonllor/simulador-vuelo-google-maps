export type Vehiculo = 'avion' | 'auto';

/** Lo que pide el conductor. */
export interface MandosAuto {
  acelerador: number;   // 0 a 1
  freno: number;        // 0 a 1; con el auto quieto, marcha atrás
  volante: number;      // -1 izquierda, +1 derecha
  freno_mano: boolean;
}

export interface EstadoAuto {
  lat: number;
  lon: number;
  piso: number;         // altura absoluta de la calle
  rumbo: number;        // radianes: 0 norte, π/2 este
  vel: number;          // m/s hacia adelante; negativa en marcha atrás
  derrape: number;      // 0 a 1
  marcha: number;       // -1 = marcha atrás
  rpm: number;          // 0 a 1
  acelerador: number;
  golpe: number;        // fuerza del último roce contra la línea de casas, 0 a 1
}
