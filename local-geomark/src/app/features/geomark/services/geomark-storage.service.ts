import { Injectable } from '@angular/core';
import type { GeoMarkProject } from '../models/geo-feature.model';

@Injectable({ providedIn: 'root' })
export class GeoMarkStorageService {
  private readonly key = 'local-geomark-project-v1';
  load(): GeoMarkProject | null {
    try { return JSON.parse(localStorage.getItem(this.key) ?? 'null') as GeoMarkProject | null; } catch { return null; }
  }
  save(project: GeoMarkProject): void { localStorage.setItem(this.key, JSON.stringify(project)); }
  clear(): void { localStorage.removeItem(this.key); }
}
