import { Component, input } from '@angular/core';
import { ES_TACTIL } from '../../servicios/dispositivo';

export interface DatosTablero { kmh: number; marcha: number; rpm: number; calle: string; }

/** Velocidad, marcha y nombre de la calle. */
@Component({
  selector: 'app-tablero-auto',
  templateUrl: './tablero-auto.html',
  styleUrl: './tablero-auto.scss',
  host: { '[class.tactil]': 'esTactil' },
})
export class TableroAuto {
  protected readonly esTactil = ES_TACTIL;
  readonly datos = input.required<DatosTablero>();
  readonly aviso = input('');
}
