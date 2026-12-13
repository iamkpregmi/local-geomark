import type { Feature, FeatureCollection, Geometry } from 'geojson';

export type GeoJsonInput = FeatureCollection | Feature | Geometry;

const supported = new Set(['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection']);

export function validateGeoJson(value: unknown): string | null {
  if (!value || typeof value !== 'object' || !('type' in value)) return 'The file does not contain a GeoJSON object.';
  const candidate = value as { type: string; geometry?: { type?: string }; features?: unknown[] };
  if (candidate.type === 'FeatureCollection') return Array.isArray(candidate.features) ? null : 'FeatureCollection.features must be an array.';
  if (candidate.type === 'Feature') return candidate.geometry && supported.has(candidate.geometry.type ?? '') ? null : 'Feature geometry is missing or unsupported.';
  return supported.has(candidate.type) ? null : `Unsupported GeoJSON type: ${candidate.type}.`;
}
