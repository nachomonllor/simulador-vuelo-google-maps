import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LUGARES, Lugar } from '../../modelos/lugares';

export interface Partida { lugar: Lugar; token: string; }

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
  readonly indice = signal(0);
  readonly token = signal(localStorage.getItem(CLAVE) ?? '');

  enviar(): void {
    const token = this.token().trim();
    localStorage.setItem(CLAVE, token);
    this.volar.emit({ lugar: LUGARES[this.indice()], token });
  }
}
