import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ES_TACTIL } from '../../servicios/dispositivo';
import { Vehiculo } from '../../modelos/estado-auto';
import { LUGARES, Lugar } from '../../modelos/lugares';

export interface Partida { lugar: Lugar; token: string; vehiculo: Vehiculo; }

const CLAVE = 'cesiumToken';

@Component({
  selector: 'app-menu',
  imports: [FormsModule],
  templateUrl: './menu.html',
  styleUrl: './menu.scss',
})
export class Menu {
  readonly cargando = input(false);
  readonly error = input('');
  readonly volar = output<Partida>();

  readonly lugares = LUGARES;
  readonly esTactil = ES_TACTIL;
  readonly vehiculo = signal<Vehiculo>(localStorage.getItem('vehiculo') === 'auto' ? 'auto' : 'avion');
  readonly indice = signal(0);
  readonly token = signal(localStorage.getItem(CLAVE) ?? '');

  enviar(): void {
    const token = this.token().trim();
    localStorage.setItem(CLAVE, token);
    localStorage.setItem('vehiculo', this.vehiculo());
    this.volar.emit({ lugar: LUGARES[this.indice()], token, vehiculo: this.vehiculo() });
  }
}
