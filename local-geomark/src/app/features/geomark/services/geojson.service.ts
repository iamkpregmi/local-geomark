import { Injectable } from '@angular/core';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { DEFAULT_STYLE, GeoMarkFeature, GeoMarkProperties } from '../models/geo-feature.model';
import { GeoJsonInput, validateGeoJson } from '../utils/geojson-validator';

@Injectable({ providedIn: 'root' })
export class GeoJsonService {
  normalize(input: GeoJsonInput): GeoMarkFeature[] {
    const candidates: Feature[] = input.type === 'FeatureCollection' ? input.features : input.type === 'Feature' ? [input] : [{ type: 'Feature', properties: {}, geometry: input }];
    return candidates.map((feature, index) => this.toFeature(feature, index));
  }
  parse(text: string): GeoMarkFeature[] {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new Error('The selected file is not valid JSON.'); }
    const error = validateGeoJson(parsed);
    if (error) throw new Error(error);
    return this.normalize(parsed as GeoJsonInput);
  }
  collection(features: GeoMarkFeature[]): FeatureCollection { return { type: 'FeatureCollection', features }; }
  private toFeature(feature: Feature, index: number): GeoMarkFeature {
    const source = (feature.properties ?? {}) as Record<string, unknown>;
    const properties: GeoMarkProperties = {
      ...source,
      ...DEFAULT_STYLE,
      name: typeof source['name'] === 'string' && source['name'].trim() ? source['name'] : `Imported feature ${index + 1}`,
      description: typeof source['description'] === 'string' ? source['description'] : '',
      color: typeof source['color'] === 'string' ? source['color'] : DEFAULT_STYLE.color,
      fillOpacity: typeof source['fillOpacity'] === 'number' ? source['fillOpacity'] : DEFAULT_STYLE.fillOpacity,
      borderColor: typeof source['borderColor'] === 'string' ? source['borderColor'] : DEFAULT_STYLE.borderColor,
      borderWidth: typeof source['borderWidth'] === 'number' ? source['borderWidth'] : DEFAULT_STYLE.borderWidth,
      visible: source['visible'] !== false,
    };
    return { type: 'Feature', id: String(feature.id ?? crypto.randomUUID()), properties, geometry: feature.geometry as Geometry };
  }
}
