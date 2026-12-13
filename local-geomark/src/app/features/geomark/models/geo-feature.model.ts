import type { Feature, Geometry } from 'geojson';

export interface GeoMarkProperties {
  name: string;
  description?: string;
  color: string;
  fillOpacity: number;
  borderColor: string;
  borderWidth: number;
  visible?: boolean;
  [key: string]: unknown;
}

export type GeoMarkFeature = Feature<Geometry, GeoMarkProperties> & { id: string };

export interface GeoMarkProject {
  name: string;
  features: GeoMarkFeature[];
  center: [number, number];
  zoom: number;
}

export const DEFAULT_STYLE: Pick<GeoMarkProperties, 'color' | 'fillOpacity' | 'borderColor' | 'borderWidth' | 'visible'> = {
  color: '#1769aa', fillOpacity: 0.25, borderColor: '#1769aa', borderWidth: 2, visible: true,
};
