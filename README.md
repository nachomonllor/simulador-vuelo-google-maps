# Vuelo 3D

Simulador de vuelo sobre el mapa 3D de Google (Cesium ion), en Angular.

    npm install
    npm start

Se abre en http://localhost:4200. Pegá el token de https://ion.cesium.com/tokens en el menú, nunca en el código.

| Qué cambiar | Dónde |
|---|---|
| Lugares de salida | `src/app/modelos/lugares.ts` |
| Velocidades, giro, altura mínima | `src/app/servicios/vuelo.service.ts` |
| Piloto automático: radio y altura de las vueltas | `src/app/servicios/piloto-automatico.service.ts` |
| Búsqueda de direcciones | `src/app/servicios/destino.service.ts` |
| Teclas | `src/app/servicios/teclado.service.ts` |
| Sonido de la turbina | `src/app/servicios/sonido-motor.service.ts` |
| Mapa 3D, cámara y rendimiento | `src/app/servicios/mapa3d.service.ts` |
| HUD verde | `src/app/componentes/hud/` |
| Mapa de calles | `src/app/componentes/minimapa/` |

Pruebas: `npm test`
