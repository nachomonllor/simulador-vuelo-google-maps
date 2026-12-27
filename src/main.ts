import { bootstrapApplication } from '@angular/platform-browser';
import { buildModuleUrl } from 'cesium';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// Carpeta desde donde Cesium carga sus archivos (angular.json los copia ahí)
(buildModuleUrl as unknown as { setBaseUrl(url: string): void }).setBaseUrl('/cesium/');

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
