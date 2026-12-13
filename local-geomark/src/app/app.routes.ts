import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: 'geomark', loadComponent: () => import('./features/geomark/geomark.component').then(m => m.GeoMarkComponent) },
  { path: '', pathMatch: 'full', redirectTo: 'geomark' },
  { path: '**', redirectTo: 'geomark' },
];
