import { ApplicationConfig, isDevMode, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { provideServiceWorker } from '@angular/service-worker';
import { profileInterceptor } from './core/interceptors/profile.interceptor';
import { swBypassInterceptor } from './core/interceptors/sw-bypass.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(withFetch(), withInterceptors([profileInterceptor, swBypassInterceptor])),
    // Offline shell + recently-read chapters (MOBILE_READING_FIRST_PLAN.md Phase 6; see ngsw-config.json).
    // Production builds only, and browsers only run it on HTTPS or localhost. Registered once the app
    // settles, or after 30s: the chat's open connection can keep it from ever settling.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ]
};
