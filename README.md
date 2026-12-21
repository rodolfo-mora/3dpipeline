# 3D System & Data Flow Visualizer

Interactive Three.js visualizer for system topologies, with a preloaded Observability Pipeline (OpenTelemetry, VictoriaStack, Grafana, AI SRE Agent, Alertmanager).

## Run locally

```bash
npm install
npm run dev
```

This starts the Vite app and the SQLite pipeline API. Open [http://127.0.0.1:5173](http://127.0.0.1:5173).

Production build:

```bash
npm run build
npm run preview
```

## Run with Docker

```bash
docker compose up --build
```

Then open [http://localhost:8080](http://localhost:8080).

The image builds the Vite app and serves it with the SQLite API. Saved pipelines persist in the `pipeline-data` volume. Stop it with `docker compose down`.

## Using the app

- **Orbit** the 3D scene by Alt-dragging or right-dragging empty space. Scroll or pinch to zoom. Click a node to inspect it and open the editor.
- **Multi-select** by dragging a box over empty space, or with Shift-click / Command-click in the scene or editor list. Drag any selected node to move the whole group. **Snap height** sets every selected node to the same height.
- **Move nodes** by clicking and dragging them in the 3D scene.
- **Stop spin** pauses camera auto-rotation and node idle rotation. **Start spin** resumes them. The **Spin** slider sets how fast that rotation runs.
- **Edit Mode** adds, removes, and restyles nodes and vectors: labels, colors, shapes, curve offsets, packet speed, signal tags, and flow direction (`forward`, `backward`, `bidirectional`). Updating a node color also recolors the vectors connected to that node. Available shapes include `layers`, `sunburst`, `beacon`, `helm`, `penguin`, `flame`, `db`, `cloud`, and `agent`. The same panel also sets the scene background color and label text color. Drag the left edge of the editor to resize it.
- **Node type** and **Quantity** create that many nodes of one kind. For example, VictoriaMetrics with quantity 4 shows four VictoriaMetrics nodes and copies the original connections.
- **Labels** can be created on their own and dragged anywhere in the scene. Tagging nodes is optional if you also want the label to mark a group.
- **Normal Traffic / High Load Spike** adds more packets on each vector and also changes packet speed, node rotation, ring pulse, and the EPS counter.
- **Trigger Alert / Resolve Alert** pulses red rings on alert-enabled nodes.
- **Signal pills** filter the scene by edge tag. **Reset** restores every signal.
- **Record 5s** captures the live canvas and downloads `pipeline-3d.webm`.
- **Topologies** opens the saved-graph panel. Type a name, then **Save**. **Save as new** stores another copy. Click a saved name to load it, and use the trash button to delete it. Preset graphs are listed as buttons in the same panel.

The current topology, scene background color, label text color, editor width, spin speed, camera view, and session controls (edit mode, traffic, alerts, spin on/off, and signal filter) are saved to `localStorage` automatically. Named pipelines are saved in the SQLite database at `data/pipelines.db`. Reset restores the default view and controls along with the Observability Pipeline.

## Customize or export presets as JSON

1. Edit the graph in **Edit Mode**, or start from **Observability Pipeline** / **Starter Flow**.
2. Click **Export** to download `pipeline-topology.json`.
3. Click **Import** to load a JSON file with this shape:

```json
{
  "backgroundColor": "#070c0e",
  "labelColor": "#EDE6D9",
  "nodes": [
    {
      "id": "otel",
      "label": "OTel Collector",
      "subtitle": "Ingest & fan-out",
      "color": "#f59e0b",
      "shape": "octahedron",
      "position": [-3.6, 0.35, 0],
      "hasPulseRing": true
    }
  ],
  "edges": [
    {
      "id": "e-otel-vm",
      "source": "otel",
      "target": "vm",
      "color": "#D64218",
      "curveOffset": [0.2, 1.4, -0.6],
      "packetSpeed": 0.42,
      "signalTag": "metrics",
      "flowDirection": "forward"
    }
  ]
}
```

Built-in presets live in `src/data/presets.ts`. Duplicate a preset object there to add another named topology.

**Reset** restores the default Observability Pipeline.

## Stack

React, TypeScript, Vite, Tailwind CSS, Three.js, Zustand, lucide-react, Node.js, SQLite.
