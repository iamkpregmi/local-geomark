# Local GeoMark

Local GeoMark is a privacy-friendly, browser-based GeoJSON editor. Geographic data stays in browser local storage unless you explicitly import or export a file.

## Features

- Leaflet + Leaflet-Geoman drawing for markers, lines, polygons, rectangles, and circles (circles export as 64-point GeoJSON polygons).
- Named features with description, fill/border styling, visibility, duplication, geometry editing, and deletion.
- GeoJSON import for FeatureCollections, Features, and supported geometries.
- RFC 7946 FeatureCollection export, local autosave, and serializable undo/redo history.

## Development

```bash
npm install
npm start
```

Open `http://localhost:4200/geomark`. Build a production bundle with `npm run build`.

## Using GeoMark

Choose a drawing tool in the map’s upper-right toolbar, draw on the map, then name and style the feature. Import adds to the current project (or choose replace in the prompt). Export downloads valid GeoJSON with longitude-latitude coordinates.

## Screenshots

_Screenshot placeholder — add product screenshots here._

## Contributing and license

Issues and pull requests are welcome. This project is intended for release under the MIT License; add a `LICENSE` file before publishing.
