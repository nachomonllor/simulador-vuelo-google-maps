import { Component } from '@angular/core';
import { Simulador } from './componentes/simulador/simulador';

@Component({
  selector: 'app-root',
  imports: [Simulador],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {}
