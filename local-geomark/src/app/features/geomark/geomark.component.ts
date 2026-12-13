import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, ViewChild, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { Geometry } from 'geojson';
import { DEFAULT_STYLE, GeoMarkFeature, GeoMarkProject, GeoMarkProperties } from './models/geo-feature.model';
import { GeoJsonService } from './services/geojson.service';
import { GeoMarkMapService, MapMeasurement, MeasurementMode } from './services/geomark-map.service';
import { GeoMarkStorageService } from './services/geomark-storage.service';

@Component({ selector: 'app-geomark', imports: [CommonModule, FormsModule], templateUrl: './geomark.component.html', styleUrl: './geomark.component.scss' })
export class GeoMarkComponent implements AfterViewInit, OnDestroy {
  @ViewChild('map') mapElement!: ElementRef<HTMLElement>;
  @ViewChild('detailsDialog') detailsDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('importInput') importInput!: ElementRef<HTMLInputElement>;
  @ViewChild('projectInput') projectInput!: ElementRef<HTMLInputElement>;
  @ViewChild('importDialog') importDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('mapPanel') mapPanel!: ElementRef<HTMLElement>;
  @ViewChild('deleteDialog') deleteDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('newProjectDialog') newProjectDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('projectRestoreDialog') projectRestoreDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('projectErrorDialog') projectErrorDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('exportMenu') exportMenu!: ElementRef<HTMLDetailsElement>;
  @ViewChild('drawMenu') drawMenu!: ElementRef<HTMLDetailsElement>;
  @ViewChild('projectMenu') projectMenu!: ElementRef<HTMLDetailsElement>;
  @ViewChild('measureMenu') measureMenu!: ElementRef<HTMLDetailsElement>;
  readonly projectName = signal('Untitled project');
  readonly projectNameDraft = signal('Untitled project');
  readonly features = signal<GeoMarkFeature[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly search = signal('');
  // India-wide default view; saved projects retain their own last position and zoom.
  readonly center = signal<[number, number]>([22.5937, 78.9629]);
  readonly zoom = signal(4);
  readonly cursor = signal<[number, number]>([0, 0]);
  readonly drawing = signal('Ready');
  readonly undoStack = signal<GeoMarkFeature[][]>([]);
  readonly redoStack = signal<GeoMarkFeature[][]>([]);
  readonly pendingGeometry = signal<Geometry | null>(null);
  readonly pendingKind = signal<'feature' | 'road'>('feature');
  readonly editor = signal<GeoMarkProperties>({ name: '', description: '', ...DEFAULT_STYLE });
  readonly selected = computed(() => this.features().find(f => f.id === this.selectedId()) ?? null);
  readonly visibleFeatures = computed(() => this.features().filter(f => f.properties.visible !== false));
  readonly filtered = computed(() => { const q = this.search().toLowerCase().trim(); return q ? this.features().filter(f => f.properties.name.toLowerCase().includes(q)) : this.features(); });
  readonly showJson = signal(false);
  readonly darkMode = signal(localStorage.getItem('local-geomark-theme') === 'dark');
  readonly copied = signal(false);
  readonly importText = signal('');
  readonly importError = signal('');
  readonly leftCollapsed = signal(false);
  readonly rightCollapsed = signal(false);
  readonly pendingProject = signal<GeoMarkProject | null>(null);
  readonly projectUploadError = signal('');
  readonly measurement = signal<MapMeasurement | null>(null);
  readonly liveJson = computed(() => {
    const selected = this.selected();
    const data = selected ? { ...selected, properties: { ...this.editor() } } : this.geojson.collection(this.features());
    return JSON.stringify(data, null, 2);
  });
  private initialized = false;

  constructor(private readonly map: GeoMarkMapService, private readonly geojson: GeoJsonService, private readonly storage: GeoMarkStorageService) {
    const saved = storage.load(); if (saved) { const name = saved.name || 'Untitled project'; this.projectName.set(name); this.projectNameDraft.set(name); this.features.set(saved.features ?? []); this.center.set(saved.center ?? this.center()); this.zoom.set(saved.zoom ?? this.zoom()); }
    effect(() => { const project: GeoMarkProject = { name: this.projectName(), features: this.features(), center: this.center(), zoom: this.zoom() }; storage.save(project); if (this.initialized) this.map.render(this.features(), this.selectedId()); });
  }
  ngAfterViewInit(): void {
    this.map.initialize(this.mapElement.nativeElement, {
      created: geometry => this.openCreate(geometry), geometryChanged: (id, geometry) => this.updateGeometry(id, geometry), selected: id => this.select(id),
      cleared: () => this.clearSelection(),
      moved: (center, zoom) => { this.center.set(center); this.zoom.set(zoom); }, cursor: (lat, lng) => this.cursor.set([lat, lng]), measurementChanged: measurement => this.measurement.set(measurement),
    }, this.center(), this.zoom());
    this.initialized = true; this.map.render(this.features(), this.selectedId()); this.map.invalidate();
  }
  ngOnDestroy(): void { this.map.destroy(); }
  select(id: string): void {
    if (this.selectedId() === id) { this.clearSelection(); return; }
    const f = this.features().find(item => item.id === id); if (!f) return;
    this.selectedId.set(id); this.editor.set({ ...f.properties }); this.map.render(this.features(), id); this.map.focusFeature(id);
  }
  clearSelection(): void { if (!this.selectedId()) return; this.selectedId.set(null); this.map.render(this.features(), null); }
  selectFromSidebar(id: string): void { this.select(id); }
  openCreate(geometry: Geometry): void { this.pendingGeometry.set(geometry); const road = this.pendingKind() === 'road'; this.editor.set({ name: '', description: '', ...DEFAULT_STYLE, ...(road ? { color: '#f97316', borderColor: '#f97316', borderWidth: 5, kind: 'road' } : {}) }); this.drawing.set('Name the new feature'); this.detailsDialog.nativeElement.showModal(); }
  saveFeature(): void {
    const details = this.editor(); const name = details.name.trim(); if (!name) return;
    if (this.features().some(f => f.id !== this.selectedId() && f.properties.name.toLowerCase() === name.toLowerCase())) { alert('Feature names must be unique.'); return; }
    this.snapshot(); const pending = this.pendingGeometry(); const selected = this.selected();
    if (pending) { const feature: GeoMarkFeature = { type: 'Feature', id: crypto.randomUUID(), properties: { ...details, name }, geometry: pending }; this.features.update(items => [...items, feature]); this.selectedId.set(feature.id); this.pendingGeometry.set(null); }
    else if (selected) this.features.update(items => items.map(f => f.id === selected.id ? { ...f, properties: { ...details, name } } : f));
    // Effects also persist this state, but render now so style edits are visible immediately.
    this.map.render(this.features(), this.selectedId());
    this.pendingKind.set('feature'); this.detailsDialog.nativeElement.close(); this.drawing.set('Ready');
  }
  closeDetails(): void { this.pendingGeometry.set(null); this.pendingKind.set('feature'); this.detailsDialog.nativeElement.close(); this.drawing.set('Ready'); }
  updateGeometry(id: string, geometry: Geometry): void { this.snapshot(); this.features.update(items => items.map(f => f.id === id ? { ...f, geometry } : f)); }
  toggleVisibility(feature: GeoMarkFeature, event: Event): void { event.stopPropagation(); this.snapshot(); this.features.update(items => items.map(f => f.id === feature.id ? { ...f, properties: { ...f.properties, visible: !f.properties.visible } } : f)); }
  duplicate(feature: GeoMarkFeature, event: Event): void { event.stopPropagation(); this.snapshot(); const clone: GeoMarkFeature = structuredClone(feature); clone.id = crypto.randomUUID(); clone.properties.name = `${feature.properties.name} copy`; this.features.update(items => [...items, clone]); this.select(clone.id); }
  openDeleteDialog(): void { if (this.selected()) this.deleteDialog.nativeElement.showModal(); }
  deleteSelected(): void { const selected = this.selected(); if (!selected) return; this.snapshot(); this.features.update(items => items.filter(f => f.id !== selected.id)); this.selectedId.set(null); this.deleteDialog.nativeElement.close(); }
  openNewProjectDialog(): void { this.newProjectDialog.nativeElement.showModal(); }
  newProject(): void { this.projectName.set('Untitled project'); this.projectNameDraft.set('Untitled project'); this.features.set([]); this.selectedId.set(null); this.undoStack.set([]); this.redoStack.set([]); this.newProjectDialog.nativeElement.close(); }
  undo(): void { const previous = this.undoStack().at(-1); if (!previous) return; this.redoStack.update(s => [...s, structuredClone(this.features())]); this.undoStack.update(s => s.slice(0, -1)); this.features.set(structuredClone(previous)); this.selectedId.set(null); }
  redo(): void { const next = this.redoStack().at(-1); if (!next) return; this.undoStack.update(s => [...s, structuredClone(this.features())]); this.redoStack.update(s => s.slice(0, -1)); this.features.set(structuredClone(next)); this.selectedId.set(null); }
  openImport(): void { this.importText.set(''); this.importError.set(''); this.importDialog.nativeElement.showModal(); }
  importFile(event: Event): void { const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => { this.importText.set(String(reader.result)); this.importError.set(''); }; reader.onerror = () => this.importError.set('Unable to read this file.'); reader.readAsText(file); input.value = ''; }
  importGeoJson(): void {
    try { const imported = this.geojson.parse(this.importText()); const append = confirm(`Valid GeoJSON: ${imported.length} feature(s). Press OK to append, or Cancel to replace the current project.`); this.snapshot(); if (append) this.features.update(f => [...f, ...imported]); else this.features.set(imported); this.selectedId.set(null); this.importDialog.nativeElement.close(); }
    catch (error) { this.importError.set(error instanceof Error ? error.message : 'Import failed.'); }
  }
  exportData(scope: 'all' | 'visible' | 'selected' = 'all', format: 'geojson' | 'json' = 'geojson'): void {
    const items = scope === 'visible' ? this.visibleFeatures() : scope === 'selected' && this.selected() ? [this.selected()!] : this.features();
    const data = JSON.stringify(this.geojson.collection(items), null, 2);
    const extension = format === 'json' ? 'json' : 'geojson';
    const filename = scope === 'selected' ? `${items[0].properties.name.toLowerCase().replace(/\s+/g, '-')}.${extension}` : `local-geomark-export.${extension}`;
    const blob = new Blob([data], { type: format === 'json' ? 'application/json' : 'application/geo+json' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = filename; link.click(); URL.revokeObjectURL(link.href);
  }
  downloadProject(): void {
    const project: GeoMarkProject = { name: this.projectName(), features: this.features(), center: this.center(), zoom: this.zoom() };
    const backup = { type: 'LocalGeoMarkProject', version: 1, project };
    const filename = `${this.projectName().trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'local-geomark-project'}.local-geomark.json`;
    this.downloadFile(JSON.stringify(backup, null, 2), filename, 'application/json');
  }
  uploadProject(event: Event): void {
    const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const backup = JSON.parse(String(reader.result)) as { type?: string; version?: number; project?: Partial<GeoMarkProject> };
        const source = backup.type === 'LocalGeoMarkProject' && backup.version === 1 ? backup.project : undefined;
        if (!source || !Array.isArray(source.features) || !Array.isArray(source.center) || source.center.length !== 2 || typeof source.zoom !== 'number') throw new Error('This is not a valid Local GeoMark project file.');
        const features = this.geojson.parse(JSON.stringify({ type: 'FeatureCollection', features: source.features }));
        const name = typeof source.name === 'string' && source.name.trim() ? source.name.trim() : 'Untitled project';
        const center: [number, number] = [Number(source.center[0]), Number(source.center[1])];
        if (!Number.isFinite(center[0]) || !Number.isFinite(center[1])) throw new Error('Project map center is invalid.');
        this.pendingProject.set({ name, features, center, zoom: source.zoom }); this.projectRestoreDialog.nativeElement.showModal();
      } catch (error) { this.projectUploadError.set(error instanceof Error ? error.message : 'Project upload failed.'); this.projectErrorDialog.nativeElement.showModal(); }
    };
    reader.readAsText(file); input.value = '';
  }
  restoreUploadedProject(): void {
    const project = this.pendingProject(); if (!project) return;
    this.projectName.set(project.name); this.projectNameDraft.set(project.name); this.features.set(project.features); this.center.set(project.center); this.zoom.set(project.zoom); this.selectedId.set(null); this.undoStack.set([]); this.redoStack.set([]);
    this.map.setView(project.center, project.zoom); this.map.render(project.features, null); this.map.fitAll(); this.projectRestoreDialog.nativeElement.close(); this.pendingProject.set(null);
  }
  fitAll(): void { this.map.fitAll(); }
  locate(): void { this.map.locate(); }
  drawPolyline(): void { this.drawing.set('Drawing closed boundary — click the highlighted first point to finish'); this.map.drawPolyline(); }
  drawRoad(): void { this.pendingKind.set('road'); this.drawing.set('Drawing road — double-click to finish'); this.map.drawRoad(); }
  measure(mode: MeasurementMode): void { this.closeAllMenus(); this.drawing.set(mode === 'distance' ? 'Measure distance — click points, double-click the last point to finish' : 'Measure area — click corners, click the first point or double-click to finish'); this.map.startMeasurement(mode); }
  clearMeasurement(): void { this.map.clearMeasurement(); this.drawing.set('Ready'); }
  measurementValue(): string {
    const measurement = this.measurement(); if (!measurement) return '';
    if (measurement.mode === 'distance') { const meters = measurement.distanceMeters; return `${this.measureNumber(meters)} m · ${this.measureNumber(meters * 3.28084)} ft · ${this.measureNumber(meters / 1000)} km`; }
    const squareMeters = measurement.areaSquareMeters; const squareFeet = squareMeters * 10.7639104;
    return `${this.measureNumber(squareMeters)} m² · ${this.measureNumber(squareFeet)} ft² · ${this.measureNumber(squareFeet / 43560)} acres`;
  }
  saveProjectName(): void { const name = this.projectNameDraft().trim() || 'Untitled project'; this.projectName.set(name); this.projectNameDraft.set(name); }
  editGeometry(): void { const selected = this.selected(); if (!selected) return; this.map.editFeature(selected.id); this.drawing.set('Edit geometry — drag vertices or marker, then click Save changes'); }
  toggleTheme(): void { const next = !this.darkMode(); this.darkMode.set(next); localStorage.setItem('local-geomark-theme', next ? 'dark' : 'light'); }
  async copyLiveJson(): Promise<void> {
    try { await navigator.clipboard.writeText(this.liveJson()); this.copied.set(true); setTimeout(() => this.copied.set(false), 1800); }
    catch { alert('Copy was blocked by the browser. Please select the JSON text and copy it manually.'); }
  }
  async toggleFullscreen(): Promise<void> {
    if (document.fullscreenElement) { await document.exitFullscreen(); }
    else { await this.mapPanel.nativeElement.requestFullscreen(); }
    this.map.invalidate();
  }
  toggleLeftSidebar(): void { this.leftCollapsed.update(value => !value); this.map.invalidate(); }
  toggleRightSidebar(): void { this.rightCollapsed.update(value => !value); this.map.invalidate(); }
  closeOtherMenus(openMenu: HTMLDetailsElement): void {
    if (!openMenu.open) return;
    [this.exportMenu.nativeElement, this.drawMenu.nativeElement, this.projectMenu.nativeElement, this.measureMenu.nativeElement]
      .filter(menu => menu !== openMenu).forEach(menu => menu.open = false);
  }
  closeAllMenus(): void { [this.exportMenu, this.drawMenu, this.projectMenu, this.measureMenu].forEach(menu => menu?.nativeElement && (menu.nativeElement.open = false)); }
  @HostListener('document:click', ['$event'])
  closeMenusOnOutsideClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('.toolbar-menu')) this.closeAllMenus();
  }
  private snapshot(): void { this.undoStack.update(s => [...s.slice(-49), structuredClone(this.features())]); this.redoStack.set([]); }
  private measureNumber(value: number): string { return new Intl.NumberFormat(undefined, { maximumFractionDigits: value < 10 ? 2 : value < 1000 ? 1 : 0 }).format(value); }
  private downloadFile(data: string, filename: string, type: string): void { const blob = new Blob([data], { type }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = filename; link.click(); URL.revokeObjectURL(link.href); }
}
