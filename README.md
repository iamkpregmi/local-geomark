# Local GeoMark

A browser-based GeoJSON editor. Draw, style, measure and export map features with no backend or account. Project is saved in your browser's local storage.

## Features

- **Drawing:** markers, lines, polygons, rectangles and circles, plus shortcuts for closed boundaries and roads
- **Feature management:** names, descriptions, fill and border styles, search, show/hide, duplicate, delete and geometry editing
- **Measurement:** distance (m, ft, km) and area (m², ft², acres)
- **Base maps:** Satellite (default), Street, Hybrid and Terrain
- **Import and export:** GeoJSON import, GeoJSON/JSON export, and project backup and restore
- **Editing safety:** autosave, and undo/redo for feature changes (up to 50 steps)
- **Interface:** light and dark themes, collapsible sidebars, fullscreen map and "use my location"
- **Live GeoJSON:** view and copy the selected feature's GeoJSON

## Tech stack

- Angular 22 (standalone components, signals) and TypeScript 6
- Leaflet and Leaflet-Geoman
- Bootstrap 5 and Bootstrap Icons
- Vitest

## Getting started

### Prerequisites

- Node.js `^22.22.3`, `^24.15.0` or `>=26.0.0`
- npm
- An internet connection for map tiles

### Run locally

```bash
git clone <repository-url>
cd local-geomark
npm install
npm start
```

Open <http://localhost:4200/geomark>.

### Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the development server |
| `npm run build` | Create a production build in `dist/local-geomark/browser` |
| `npm run watch` | Rebuild on changes (development configuration) |
| `npm test` | Run unit tests |

When deploying, configure your host to serve `index.html` for unknown paths so that `/geomark` loads directly.

## Usage

### Create a feature

1. Choose a tool from the map toolbar (top right) or the **Draw** menu.
2. Draw on the map:
   - **Closed boundary:** click the first point again to close the shape.
   - **Road:** double-click to finish.
3. Enter a unique name, optionally add a description and color, then select **Save feature**.

### Edit a feature

Select it on the map or in the sidebar. Change its properties and select **Save changes**, or select **Edit geometry** to drag its points. Use **Delete feature** to remove it.

### Measure

Choose **Measure → Distance** or **Area**, click to add points, and double-click to finish. Area measurements can also be closed by clicking the first point. Measurements are temporary and are not saved with the project.

### Import

Select **Import**, then paste GeoJSON or choose a `.geojson` or `.json` file. In the confirmation prompt, **OK** appends to the current project and **Cancel replaces it**.

`FeatureCollection`, `Feature` and bare geometry objects are accepted.

### Export and backup

| Option | Result |
| --- | --- |
| **Export → GeoJSON** | All features as a `.geojson` FeatureCollection |
| **Export → JSON** | The same content with a `.json` extension |
| **Export → Project backup** | A `.local-geomark.json` file with the project name, features, map center and zoom |

To restore a backup, choose **Project → Open project**. This replaces the current project.

## Data format

Coordinates are exported in `[longitude, latitude]` order. Styling is stored in each feature's `properties`:

```json
{
  "type": "Feature",
  "id": "8f14e45f-ceea-4c1b-9d7a-1f0c2b6a9e31",
  "properties": {
    "name": "North survey area",
    "description": "",
    "color": "#1769aa",
    "fillOpacity": 0.25,
    "borderColor": "#1769aa",
    "borderWidth": 2,
    "visible": true
  },
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[77.20, 28.60], [77.22, 28.60], [77.22, 28.62], [77.20, 28.60]]]
  }
}
```

Circles are saved as 64-segment polygons. Roads are `LineString` features with `"kind": "road"`.

## Privacy and storage

- There is no application server. Project data is stored under `local-geomark-project-v1` in local storage, and the theme under `local-geomark-theme`.
- Map tiles and base map previews are requested from OpenStreetMap, Esri and OpenTopoMap. These providers can see your IP address and the map areas you view.
- Clearing browser data removes your project, so download a backup of important work.

## Project structure

```
src/
├── main.ts
├── styles.css
└── app/
    ├── app.routes.ts
    └── features/geomark/
        ├── geomark.component.{ts,html,scss}
        ├── models/     # Feature and project types
        ├── services/   # Map, GeoJSON and storage logic
        └── utils/      # GeoJSON validation
```

## Known limitations

- Import validation checks the top-level structure and geometry type, not the coordinates.
- Exported polygon winding order is not normalized to the RFC 7946 recommendation.
- Removing a shape with the map toolbar's eraser does not delete it from the project. Use **Delete feature** instead.
- One unit test (`should render title`) still expects the default Angular heading and fails.
- The production build reports bundle size and CommonJS dependency warnings.

## Contributing

Issues and pull requests are welcome. Please run `npm run build` and `npm test` before submitting.

## License
https://github.com/iamkpregmi
