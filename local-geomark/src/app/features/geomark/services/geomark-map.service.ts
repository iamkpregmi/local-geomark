import { Injectable } from '@angular/core';
import * as L from 'leaflet';
import '@geoman-io/leaflet-geoman-free';
import type { GeoMarkFeature } from '../models/geo-feature.model';

export interface MapEvents {
  created: (geometry: GeoJSON.Geometry) => void;
  geometryChanged: (id: string, geometry: GeoJSON.Geometry) => void;
  selected: (id: string) => void;
  cleared: () => void;
  moved: (center: [number, number], zoom: number) => void;
  cursor: (lat: number, lng: number) => void;
  measurementChanged: (measurement: MapMeasurement | null) => void;
}

export type MeasurementMode = 'distance' | 'area';
export interface MapMeasurement {
  mode: MeasurementMode;
  points: number;
  distanceMeters: number;
  areaSquareMeters: number;
  complete: boolean;
}

@Injectable({ providedIn: 'root' })
export class GeoMarkMapService {
  private map?: L.Map;
  private layers = new Map<string, L.Layer>();
  private events?: MapEvents;
  private measurementMode?: MeasurementMode;
  private measurementPoints: L.LatLng[] = [];
  private measurementLayer?: L.Polyline | L.Polygon;
  private measurementPreview?: L.Polyline;
  private measurementMarkers: L.CircleMarker[] = [];

  initialize(element: HTMLElement, events: MapEvents, center: [number, number], zoom: number): void {
    if (this.map) return;
    this.events = events;
    this.map = L.map(element, { zoomControl: false, attributionControl: false }).setView(center, zoom);
    const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' });
    const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles &copy; Esri' });
    const terrain = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap' });
    const hybridLabels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles &copy; Esri' });
    const hybrid = L.layerGroup([satellite, hybridLabels]);
    satellite.addTo(this.map);
    L.control.zoom({ position: 'topright' }).addTo(this.map);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(this.map);
    this.addBaseMapPicker({ 'Street map': street, Satellite: satellite, Hybrid: hybrid, Terrain: terrain });
    this.map.pm.addControls({ position: 'topright', drawCircleMarker: false, drawText: false, rotateMode: false, cutPolygon: false });
    this.map.pm.setGlobalOptions({ continueDrawing: false, snappable: true, snapDistance: 24 });
    this.map.on('pm:create', ({ layer }: { layer: L.Layer }) => {
      const geometry = this.layerGeometry(layer);
      layer.remove();
      events.created(geometry);
    });
    this.map.on('moveend', () => { const c = this.map!.getCenter(); events.moved([c.lat, c.lng], this.map!.getZoom()); });
    this.map.on('mousemove', (event: L.LeafletMouseEvent) => {
      events.cursor(event.latlng.lat, event.latlng.lng);
      this.updateMeasurementPreview(event.latlng);
    });
    this.map.on('click', (event: L.LeafletMouseEvent) => {
      if (this.measurementMode) this.addMeasurementPoint(event.latlng);
      else events.cleared();
    });
    this.map.on('dblclick', (event: L.LeafletMouseEvent) => {
      if (!this.measurementMode || this.measurementPoints.length < 2) return;
      // The second click of a double-click was added by the click handler above.
      this.measurementPoints.pop();
      this.finishMeasurement(event.latlng);
    });
  }
  render(features: GeoMarkFeature[], selectedId: string | null): void {
    if (!this.map) return;
    const ids = new Set(features.map(f => f.id));
    for (const [id, layer] of this.layers) if (!ids.has(id)) { layer.remove(); this.layers.delete(id); }
    for (const feature of features) {
      const old = this.layers.get(feature.id); if (old) old.remove();
      if (feature.properties.visible === false) continue;
      const isLine = feature.geometry.type === 'LineString' || feature.geometry.type === 'MultiLineString';
      const isSelected = feature.id === selectedId;
      const layer = L.geoJSON(feature as GeoJSON.Feature, {
        style: () => ({
          color: isSelected ? '#facc15' : (isLine ? feature.properties.color : feature.properties.borderColor),
          weight: isSelected ? Math.max(feature.properties.borderWidth + 3, 5) : feature.properties.borderWidth,
          opacity: 1,
          fillColor: isSelected ? '#facc15' : feature.properties.color,
          fillOpacity: isSelected ? Math.max(feature.properties.fillOpacity, 0.38) : feature.properties.fillOpacity,
        }),
        // Keep Leaflet's familiar pin marker; selection is added as a glow below.
        pointToLayer: (_feature, latlng) => L.marker(latlng),
      });
      layer.eachLayer(child => {
        child.on('click', event => { L.DomEvent.stopPropagation(event); this.events?.selected(feature.id); });
        child.on('pm:edit', () => this.events?.geometryChanged(feature.id, this.layerGeometry(child)));
        child.on('pm:markerdragend', () => this.events?.geometryChanged(feature.id, this.layerGeometry(child)));
        child.on('pm:dragend', () => this.events?.geometryChanged(feature.id, this.layerGeometry(child)));
        if (isSelected) {
          // Geoman vertex handles make already-created lines and polygons editable again.
          this.enableEditing(child);
          child.bindTooltip(feature.properties.name, { permanent: true, direction: 'top', className: 'geomark-selected-tooltip', offset: [0, -10] });
          if (child instanceof L.Marker) child.on('add', () => child.getElement()?.classList.add('geomark-selected-marker'));
        }
      });
      layer.addTo(this.map); this.layers.set(feature.id, layer);
    }
  }
  fitAll(): void { if (!this.map || !this.layers.size) return; const group = L.featureGroup([...this.layers.values()]); this.map.fitBounds(group.getBounds().pad(0.12)); }
  focusFeature(id: string): void {
    const layer = this.layers.get(id);
    if (!this.map || !layer) return;
    if (layer instanceof L.Marker) { this.map.setView(layer.getLatLng(), Math.max(this.map.getZoom(), 16)); return; }
    if (!('getBounds' in layer)) return;
    const bounds = (layer as L.FeatureGroup).getBounds();
    if (bounds.isValid()) this.map.fitBounds(bounds.pad(0.2), { maxZoom: 17 });
  }
  locate(): void { this.map?.locate({ setView: true, maxZoom: 16 }); }
  setView(center: [number, number], zoom: number): void { this.map?.setView(center, zoom); }
  drawPolyline(): void {
    // A closed boundary is a GeoJSON Polygon, not an open LineString.
    // Geoman completes the polygon as soon as the cursor snaps back to its first vertex.
    this.map?.pm.enableDraw('Polygon', { finishOn: 'snap', continueDrawing: false, snappable: true, snapDistance: 24 });
  }
  drawRoad(): void {
    this.map?.pm.enableDraw('Line', { finishOn: 'dblclick', continueDrawing: false, snappable: true, snapDistance: 24 });
  }
  startMeasurement(mode: MeasurementMode): void {
    if (!this.map) return;
    this.clearMeasurement();
    this.measurementMode = mode;
    this.map.doubleClickZoom.disable();
    this.map.getContainer().style.cursor = 'crosshair';
    this.events?.measurementChanged({ mode, points: 0, distanceMeters: 0, areaSquareMeters: 0, complete: false });
  }
  clearMeasurement(): void {
    this.measurementLayer?.remove(); this.measurementPreview?.remove();
    this.measurementMarkers.forEach(marker => marker.remove());
    this.measurementLayer = undefined; this.measurementPreview = undefined; this.measurementMarkers = [];
    this.measurementPoints = []; this.measurementMode = undefined;
    if (this.map) { this.map.doubleClickZoom.enable(); this.map.getContainer().style.cursor = ''; }
    this.events?.measurementChanged(null);
  }
  editFeature(id: string): boolean {
    const group = this.layers.get(id);
    if (!group || !this.map) return false;
    this.map.pm.enableGlobalEditMode({ allowSelfIntersection: false, snappable: true, snapDistance: 24 });
    if (group instanceof L.GeoJSON) group.eachLayer(layer => this.enableEditing(layer));
    else this.enableEditing(group);
    return true;
  }
  invalidate(): void { setTimeout(() => this.map?.invalidateSize(), 0); }
  destroy(): void { this.map?.remove(); this.map = undefined; this.layers.clear(); }
  private addMeasurementPoint(latlng: L.LatLng): void {
    if (!this.map || !this.measurementMode) return;
    if (this.measurementMode === 'area' && this.measurementPoints.length >= 3 && latlng.distanceTo(this.measurementPoints[0]) < 18) {
      this.finishMeasurement(this.measurementPoints[0]); return;
    }
    this.measurementPoints.push(latlng);
    const marker = L.circleMarker(latlng, { radius: 5, color: '#fff', weight: 2, fillColor: '#1769aa', fillOpacity: 1, interactive: false }).addTo(this.map);
    this.measurementMarkers.push(marker);
    this.renderMeasurement();
  }
  private finishMeasurement(finalPoint: L.LatLng): void {
    if (!this.measurementMode) return;
    if (!this.measurementPoints.length || !this.measurementPoints.at(-1)?.equals(finalPoint)) this.measurementPoints.push(finalPoint);
    this.measurementPreview?.remove(); this.measurementPreview = undefined;
    this.renderMeasurement(true);
    const mode = this.measurementMode;
    this.measurementMode = undefined;
    if (this.map) { this.map.doubleClickZoom.enable(); this.map.getContainer().style.cursor = ''; }
    this.emitMeasurement(mode, true);
  }
  private updateMeasurementPreview(latlng: L.LatLng): void {
    if (!this.map || !this.measurementMode || !this.measurementPoints.length) return;
    const latlngs = [...this.measurementPoints, latlng];
    if (this.measurementPreview) this.measurementPreview.setLatLngs(latlngs);
    else this.measurementPreview = L.polyline(latlngs, { color: '#1769aa', weight: 2, dashArray: '6 6', interactive: false }).addTo(this.map);
    const points = this.measurementPoints.length ? latlngs : [];
    this.emitMeasurement(this.measurementMode, false, points);
  }
  private renderMeasurement(complete = false): void {
    if (!this.map || !this.measurementMode) return;
    this.measurementLayer?.remove();
    const points = this.measurementPoints;
    this.measurementLayer = this.measurementMode === 'area' && points.length >= 3
      ? L.polygon(points, { color: '#1769aa', weight: 3, fillColor: '#3b9ddd', fillOpacity: .18, interactive: false }).addTo(this.map)
      : L.polyline(points, { color: '#1769aa', weight: 3, interactive: false }).addTo(this.map);
    this.emitMeasurement(this.measurementMode, complete);
  }
  private emitMeasurement(mode: MeasurementMode, complete: boolean, points = this.measurementPoints): void {
    const distanceMeters = points.slice(1).reduce((total, point, index) => total + points[index].distanceTo(point), 0);
    const areaSquareMeters = mode === 'area' && points.length >= 3 ? Math.abs(this.sphericalArea(points)) : 0;
    this.events?.measurementChanged({ mode, points: points.length, distanceMeters, areaSquareMeters, complete });
  }
  private sphericalArea(points: L.LatLng[]): number {
    const radius = 6371008.8; let sum = 0;
    for (let index = 0; index < points.length; index++) {
      const current = points[index]; const next = points[(index + 1) % points.length];
      sum += (next.lng - current.lng) * Math.PI / 180 * (2 + Math.sin(current.lat * Math.PI / 180) + Math.sin(next.lat * Math.PI / 180));
    }
    return sum * radius * radius / 2;
  }
  private layerGeometry(layer: L.Layer): GeoJSON.Geometry {
    if (layer instanceof L.Circle) return this.circlePolygon(layer);
    return ((layer as L.GeoJSON).toGeoJSON() as GeoJSON.Feature).geometry as GeoJSON.Geometry;
  }
  private enableEditing(layer: L.Layer): void {
    const editableLayer = layer as L.Layer & { pm?: { enable: (options: { allowSelfIntersection: boolean; draggable: boolean }) => void } };
    editableLayer.pm?.enable({ allowSelfIntersection: false, draggable: true });
  }
  private addBaseMapPicker(layers: Record<string, L.Layer>): void {
    if (!this.map) return;
    const picker = new L.Control({ position: 'bottomleft' });
    picker.onAdd = () => {
      const element = L.DomUtil.create('div', 'geomark-basemap-picker');
      const toggle = L.DomUtil.create('button', 'geomark-basemap-toggle', element);
      toggle.type = 'button'; toggle.title = 'Choose map view'; toggle.setAttribute('aria-label', 'Choose map view');
      toggle.innerHTML = '<i class="bi bi-layers-fill"></i>';
      const options = L.DomUtil.create('div', 'geomark-basemap-options', element);
      const previews: Record<string, string> = {
        'Street map': 'https://a.tile.openstreetmap.org/3/6/3.png',
        Satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/3/3/6',
        Hybrid: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/3/3/6',
        Terrain: 'https://a.tile.opentopomap.org/3/6/3.png',
      };
      Object.entries(layers).forEach(([name, tileLayer]) => {
        const button = L.DomUtil.create('button', 'geomark-basemap-option', options);
        button.type = 'button'; button.title = name; button.setAttribute('aria-label', `Use ${name} map`);
        button.style.backgroundImage = `url("${previews[name]}")`;
        if (name === 'Satellite') button.classList.add('active');
        L.DomEvent.on(button, 'click', event => {
          L.DomEvent.stop(event);
          Object.values(layers).forEach(layer => this.map!.removeLayer(layer));
          tileLayer.addTo(this.map!);
          options.querySelectorAll('button').forEach(item => item.classList.remove('active'));
          button.classList.add('active');
          element.classList.remove('is-open');
        });
      });
      L.DomEvent.on(toggle, 'click', event => { L.DomEvent.stop(event); element.classList.toggle('is-open'); });
      L.DomEvent.disableClickPropagation(element);
      L.DomEvent.disableScrollPropagation(element);
      return element;
    };
    picker.addTo(this.map);
  }
  private circlePolygon(circle: L.Circle): GeoJSON.Polygon {
    const center = circle.getLatLng(); const radius = circle.getRadius(); const ring: number[][] = [];
    for (let i = 0; i <= 64; i++) { const a = i * Math.PI * 2 / 64; const lat = center.lat + (radius / 111320) * Math.cos(a); const lng = center.lng + (radius / (111320 * Math.cos(center.lat * Math.PI / 180))) * Math.sin(a); ring.push([lng, lat]); }
    return { type: 'Polygon', coordinates: [ring] };
  }
}
