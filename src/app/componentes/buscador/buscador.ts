import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DestinoService, Lugar } from '../../servicios/destino.service';

const CLAVE = 'ultimaBusqueda';

/** Caja de búsqueda de destino, arriba del mapa. */
@Component({
  selector: 'app-buscador',
  imports: [FormsModule],
  templateUrl: './buscador.html',
  styleUrl: './buscador.scss',
})
export class Buscador {
  protected readonly destinos = inject(DestinoService);
  readonly elegido = output<Lugar>();
  readonly cancelado = output<void>();

  readonly texto = signal(localStorage.getItem(CLAVE) ?? '');
  readonly resultados = signal<Lugar[]>([]);
  readonly mensaje = signal('');
  readonly buscando = signal(false);

  async buscar(): Promise<void> {
    const texto = this.texto().trim();
    if (!texto || this.buscando()) return;
    localStorage.setItem(CLAVE, texto);       // queda solo en este navegador
    this.buscando.set(true);
    this.mensaje.set('');
    this.resultados.set([]);
    try {
      const lista = await this.destinos.buscar(texto);
      this.resultados.set(lista);
      if (!lista.length) this.mensaje.set('No encontré esa dirección. Probá agregando la localidad, o hacé clic en el mapa.');
    } catch (e) {
      console.error(e);
      this.mensaje.set('El buscador no respondió. También podés elegir el destino con un clic en el mapa.');
    }
    this.buscando.set(false);
  }

  elegir(lugar: Lugar): void {
    this.resultados.set([]);
    (document.activeElement as HTMLElement | null)?.blur();   // las teclas vuelven al avión
    this.elegido.emit(lugar);
  }
}
