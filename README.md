# 3D System & Data Flow Visualizer

Interactive Three.js visualizer for system topologies, with a preloaded Observability Pipeline (OpenTelemetry, VictoriaStack, Grafana, AI SRE Agent, Alertmanager).

![3D Pipeline visualizer showing the observability topology](docs/screenshot.png)
![2D Pipeline visualizer showing the observability topology](docs/screenshot2d.png)
## Run locally

```bash
npm install
npm run dev
```

This starts the Vite app and the SQLite pipeline API. Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The editor asks for a password before it can list, save, or share topologies. The default local password is `pipeline`. Set `PIPELINE_PASSWORD` to change it.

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

SQLite is the default. To use the MySQL service from the same Compose file:

```bash
DATABASE_CLIENT=mysql docker compose --profile mysql up --build
```

You can also point the API at a hosted MySQL database:

```bash
DATABASE_CLIENT=mysql MYSQL_HOST=db.example.com MYSQL_USER=pipeline MYSQL_PASSWORD=secret MYSQL_DATABASE=pipelines npm run dev:api
```

`DATABASE_URL=mysql://pipeline:secret@db.example.com:3306/pipelines` works as well. Leave `DATABASE_CLIENT` unset to keep SQLite at `data/pipelines.db`, or set `DATABASE_PATH` to move that file.

## Run with Helm

```bash
helm upgrade --install pipeline ./helm/pipeline-3d
```

The chart uses SQLite and a persistent volume by default. To run MySQL in the cluster:

```bash
helm upgrade --install pipeline ./helm/pipeline-3d \
  --set database.client=mysql \
  --set database.mysql.deploy=true
```

To use a hosted MySQL database, set `database.client=mysql` and `database.mysql.host`, plus the database name, user, and password. `database.mysql.existingSecret` can supply `mysql-password` and `mysql-root-password`.

## Using the app

- **2D view** switches the same topology to a flat top-down diagram. Nodes keep their X/Z layout and are drawn as the silhouette of their assigned shape. Dragging a node in 2D moves it in the 3D scene as well. **3D view** returns to the orbit scene. Switching between 2D and 3D opens on the current region. The choice is saved with the session and with named topologies.
- **Orbit** the 3D scene by Alt-dragging or right-dragging empty space. In 2D, the same gesture pans. **WASD** moves the view in both the 2D and 3D scenes, so one hand can pan while the other uses the mouse. Hold **Shift** to move faster. Scroll or pinch to zoom. Click a node, its name, a vector, or a label in the 2D or 3D view to open that item in the editor. Click empty canvas, a node, or a label to clear that vector selection. Drag the center handle to reshape the curve, and drag either end onto a node or onto the canvas. A dragged end snaps onto a node when it comes close. With **Lock Z** on, those handles stay on their current Z.
- **Regions** splits the canvas into a square map. **Quantity** in the **Regions** group sets the map to **1**, **4**, **9**, **16**, or **25** regions. The default is **9**, a 3×3 map with region **5** at the center. A contrasting cross marks the center of each region in both the 2D and 3D views. Open **Edit Mode**, then the **Scene** tab, and pick a number in the **Regions** group to fly the camera there. New nodes and labels are placed in the current region. The quantity and current region are saved with the session and with named topologies.
- **Detailed view** opens a separate 1×1 canvas for one parent node. Select the node, open **Edit node**, and turn on **Detailed view**. Then **Open detailed view**, or double-click that node in the 2D or 3D scene. The camera dives into that node, then settles on the inner canvas. A small nested-square badge marks every node that has a detailed view, in both the 2D and 3D scenes, including embeds. Hover that badge to see **Double-click to open the detailed view**. Build the inner topology with the same node, vector, and label tools. **Back to pipeline** pulls the camera back out to the parent map, region, and camera you left. Inner nodes cannot open another detailed view. Turning **Detailed view** off hides entry and the badge, and keeps the inner canvas until the parent node is deleted. Detailed views are saved with the session, named topologies, JSON, and embeds. In an embed, click or double-click a marked node to open its detailed view with the same dive, then use **Back to pipeline** to return. Embeds can open and leave a detailed view, and they cannot mark or build one.
- **Animate** builds a camera path across regions. On the **Scene** tab, open the **Animate** group, click regions in visit order, then **Play**. Keep clicking to add more stops, up to 16. The path lists those region numbers in order, such as **4 → 7 → 2**. Click a region in the path to remove that stop. The camera holds on each region, then flies to the next so nodes and vectors in those regions play as a short movie. **Length** sets how many seconds that movie lasts, from 2 to 60. **Loop** repeats the path. **Spin** starts on: if camera spin is already running, it keeps orbiting during the movie and during a region flyover. Turn **Spin** off to pause that orbit until playback ends. Orbit, pan, zoom, or **Stop** ends playback. The path, length, loop, and spin choices are saved with the session and with named topologies.
- **Multi-select** by dragging a box over empty space, or with Shift-click / Command-click in the scene or editor list. Drag any selected node to move the whole group. **Snap height** sets every selected node to the same height. With two or more nodes selected, **Align** lines them up on X or Z, and **Distribute** spaces three or more nodes evenly. **Fit all** frames the current region, and **Zoom selection** frames the selected nodes or vector.
- **Undo** and **Redo** are in the editor header. Keyboard shortcuts are Command/Ctrl+Z for undo, Command/Ctrl+Shift+Z or Command/Ctrl+Y for redo, Command/Ctrl+C / V / D for copy, paste, and duplicate. Paste places the copied items in the current region, so a selection copied in region 1 can be pasted into region 9. Delete or Backspace removes the selection, and the arrow keys nudge selected nodes. **W**, **A**, **S**, and **D** pan the canvas. Search in the editor jumps to a node or vector by name.
- **Insert** uses the floating toolbar on the left of the canvas. **Node** adds a node in the current region. **Vector** starts draw mode: click or drag from a node or empty canvas to another node or canvas point. The end snaps onto a nearby node. **Esc** or **Vector** again leaves draw mode. **Label** adds a label in the current region. The same inserts stay available in the editor panel.
- **Move nodes** by clicking and dragging them in the 3D scene. While a node is dragged, magenta guides appear when its center lines up with another node in the current region, or when the center-to-center floor distance matches another gap in that region. The dragged node snaps onto that alignment or equal spacing. The marks show left-to-right and front-to-back spacing in both the 2D and 3D views. **Spacing guides** starts on, and the button reads **Stop guides** while it is on. **Stop guides** turns the marks and that snap off. **Snap grid** rounds a dragged node, or a multi-selected group, to the nearest floor grid line in both views when no spacing guide is active. Height stays free. The toggle starts off, and the button reads **Stop snap** while it is on. **Lock Z** keeps each dragged node, and each dragged vector handle, on its current Z in the 3D view, so X and height can still change. The button reads **Unlock Z** while the lock is on, and it is unavailable in the 2D view. The lock starts off. Existing node positions stay where they are until a node is moved.

- Spin starts off. **Start spin** turns on camera auto-rotation. **Spin nodes** turns on node idle rotation, including while the camera is still. **Stop spin** and **Stop node spin** pause those motions. The **Spin** slider sets camera orbit speed, and the **Node spin** slider sets how fast the nodes rotate.
- **Edit Mode** opens a tabbed editor. **Scene** holds the **Regions**, **Animate**, and **Traffic** groups, then sets the background wall color, floor color, and the window theme. The **Node** group holds node label color, node label size, node label distance, and node size. The **Node label distance** slider moves node labels closer to or farther from the nodes in both the 2D and 3D views. The **Node size** slider scales nodes in both the 2D and 3D views. Each of those groups can be collapsed. **Nodes** groups **Create**, **Nodes**, **Layout**, and **Edit node** the same way, and **Vectors** groups **Flow**, **Vectors**, and **Edit vector**. Collapsed groups stay collapsed when you switch tabs. **Window**, **Panels**, and **Accent** recolor the toolbar, editor, and frame around the scene. Theme presets include Teal, Slate, Ink, Light, Tron, and 80 Synth. Tron sets a near-black scene background and light cyan labels. 80 Synth sets a deep purple scene background and pale pink labels. **Nodes** adds nodes and edits the selected node, including an optional icon from the built-in icon list. **Vectors** links nodes and edits the selected vector, including line width, solid or dotted lines, and packet size and shape. Packet shapes include spheres, boxes, cones, cylinders, and arrows. **Free vector** places a vector whose ends sit on the canvas. Each end can stay attached to a node or sit on the canvas, and **Canvas** in the Source or Target list detaches that end. Deleting a node leaves its vectors in place, with those ends resting where the node was. The **Flow** group on that tab holds **Interrupt flow**, **Fail node**, and **Random interrupts**. A vector can be marked **failover** and pointed at one or more primary vectors. While those primary vectors are flowing, the failover vector stays dim and dotted with no packets. The Traffic group can also capture the current traffic, alert, interrupt, and failure state as incident steps and play that sequence. **Labels** creates and tags labels. **Save** stores and loads named topologies. **Export** imports JSON, exports JSON, records a WebM or GIF, and resets the topology. Updating a node color also recolors the vectors connected to that node. Available shapes include `layers`, `sunburst`, `beacon`, `helm`, `penguin`, `flame`, `db`, `cloud`, `agent`, `stream`, and `proxy`. Nodes use a shader with a rim glow, scan lines, and a soft pulse. **More colors** opens the full palette. Drag the left edge of the editor to resize it.
- **Node type** and **Quantity** create that many new nodes of one kind in the current region. Quantity is the number to add in that request, even when nodes of the same type already exist. New nodes use the same type appearance and start with no vectors. **Kafka** is a built-in node type and uses the `stream` shape. **Proxy** is a built-in node type and uses the `proxy` shape and `proxy` icon.
- **Labels** can be created on their own and dragged anywhere in the scene. Each label has its own font color and font size, separate from the node label color and size. Tagging nodes is optional if you also want the label to mark a group. Dragging a label also moves the nodes tagged to it.
- **Normal Traffic / High Load Spike** lives in the editor **Traffic** group on the **Scene** tab. It adds more packets on each vector and also changes packet speed, ring pulse, and the EPS counter. Node rotation stays on the **Node spin** speed.
- **Trigger Alert / Resolve Alert** is in the same **Traffic** group. It sends an alert from the chosen source node to the chosen destination node. Use **From** and **To** to pick those nodes. The source and destination pulse red rings, and a red alert route with arrow packets runs between them.
- **Interrupt flow / Restore flow** lives on the editor **Vectors** tab. Open **Edit Mode**, choose **Vectors**, pick a primary vector in **Vector**, then **Interrupt flow**. Packets on the interrupted vector stop, and any failover vector watching it starts carrying traffic. On the Observability Pipeline, interrupting **OTel Collector → VictoriaLogs** activates **OTel Collector → Kafka**. **Restore flow** sends packets back onto the primary vector and returns the failover vector to standby.
- **Fail node / Restore node** is in the same **Flow** group. Pick a primary node, for example **VictoriaLogs**, then **Fail node**. A failed node dims, shows a red ring, and its vectors stop carrying packets. A node marked **failover** stays dim until any primary node it watches fails, or until a failover vector connected to it becomes active. On the Observability Pipeline, Kafka is a failover node for VictoriaLogs, so failing VictoriaLogs activates Kafka and **OTel Collector → Kafka**.
- **Random interrupts / Stop interrupts** is in the same **Flow** group. It interrupts primary vectors on a random timer so failover vectors can take over at unpredictable times. Each tick either restores the currently interrupted vector or interrupts another eligible primary, preferring vectors that already have a failover vector. **Random node failures** uses the same interval and fails one primary node, then restores failed nodes on the next tick. **Minimum seconds** and **Maximum seconds** set that range, from 2 to 30 seconds. On the Observability Pipeline, a random interrupt of **OTel Collector → VictoriaLogs** activates **OTel Collector → Kafka**.
- **Signal pills** filter the scene by edge tag. **Reset** restores every signal.
- The top toolbar is grouped into **View** and **Motion**. **Hide toolbar** collapses that bar so the canvas can use the extra height. **Show toolbar** brings it back. The choice is saved with the session.
- **Export** in the editor holds Import JSON, Export JSON, Export SVG, Export PNG, recording, and Reset. **Import JSON** accepts a topology file up to 1 MB, with at most 256 nodes and 512 vectors. Names, labels, and signal tags that exceed the editor length limits are rejected, and packet speed is kept between 0.05 and 1.5. **Export SVG** downloads a 2D drawing of the current topology. **Export PNG** downloads a screenshot of the current camera angle and zoom, including node and group labels. **Format** chooses **WebM** or **GIF**. **Quality** chooses **Regular**, **High**, or **Highest**. **Regular** records the current scene size at 2.5 Mbps, and PNG export uses that same scene size. **High** records at twice that resolution and 16 Mbps. **Highest** records at three times the scene resolution and 32 Mbps. PNG export uses the same resolution scales. GIF export uses the same length and quality choices, at 10 frames per second, and scales large captures down so the file stays usable. **Length** chooses 5, 10, or 15 seconds. **Record animation** plays the current camera path and records that movie for the animation length. While a recording is in progress, **Abort recording** stops it and discards the clip. The download name includes the quality, length, and format, such as `pipeline-3d-5s.webm`, `pipeline-3d-highest-15s.gif`, or `pipeline-3d-high.png`. Captures include node and group labels.
- **Save** in the editor shows the current topology name in the editor header when one is open. Type a name, then **Save**. Each saved topology needs its own name. **Save** and **Save as new** refuse a name that another saved topology already uses. **Save as new** stores another copy, including the background wall color, floor color, label color, label size, label distance, node size, window theme, labels, camera view, active region, detailed views, animation path, animation length, 2D or 3D view, spin speed, node spin speed, traffic, alerts, alert source and destination, scene spin, node spin, snap to grid, spacing guides, Z lock, random interrupts, random node failures, incident steps, interrupt interval, and signal filter. Each save also keeps a version. **Restore** on a version loads that snapshot back into the saved topology. The saved list shows each name and the last save time. Click a saved name to load it. Use **Delete** on a saved row, or **Delete** beside Save for the open topology, then confirm. Preset graphs are listed as buttons in the same panel. Loading a preset graph keeps the editor open and leaves the current camera in place.
- **Share** on a saved topology creates a random embed URL. **Rotate link** issues a new URL and **Revoke link** turns the current URL off. Open that URL, or paste the iframe snippet into another site, to show the canvas with flyover **Play** / **Stop**, a **Regions** pad that flies the camera to another region, **2D view** / **3D view** to switch the diagram, signal filters, traffic and alert controls, and **Start spin** / **Stop spin** plus **Spin nodes** / **Stop node spin**. The embed names any interrupted vector and any failed node beside the signal filters. If **Random interrupts** or **Random node failures** was on when the topology was saved, the embed keeps running that timer. If incident steps were saved, the embed can play that sequence. The embed can orbit, pan, and zoom, and it does not open the editor or change the topology. If a saved node has a detailed view, click that node to open the inner canvas, then **Back to pipeline** to return to the parent map. Save a path with at least two regions before sharing if the flyover should play. Updating the saved topology updates what the same URL shows.

The current topology, background wall color, floor color, label text color, label size, label distance, node size, window theme, editor width, toolbar visibility, active region, animation path, animation length, spin speed, node spin speed, camera view, 2D or 3D view, and session controls (edit mode, traffic, alerts, alert source and destination, interrupted vectors, failed nodes, random interrupts, random node failures, incident steps, interrupt interval, scene spin, node spin, snap to grid, spacing guides, Z lock, and signal filter) are saved to `localStorage` automatically. Named pipelines are saved in SQLite at `data/pipelines.db` by default, or in MySQL when `DATABASE_CLIENT=mysql`. Listing, loading, saving, and deleting those pipelines requires a login session. Share URLs use a random token on `/embed/<token>` and load that saved snapshot from `/api/shares/<token>` without a login. Reset restores the default view and controls along with the Observability Pipeline. Run `npm test` for the automated checks.

## Customize or export presets as JSON

1. Edit the graph in **Edit Mode**, or start from **Observability Pipeline** / **Starter Flow**.
2. Open **Edit Mode**, click **Export**, then **Export JSON** to download `pipeline-topology.json`.
3. Click **Import JSON** to load a JSON file up to 1 MB with this shape:

```json
{
  "backgroundColor": "#070c0e",
  "floorColor": "#38484e",
  "labelColor": "#EDE6D9",
  "spinSpeed": 1,
  "nodeSpinSpeed": 1,
  "cameraView": { "theta": 0.1, "phi": 1.02, "radius": 21.2 },
  "animationStops": [5, 1, 3],
  "animationLoop": false,
  "animationSpin": true,
  "animationDuration": 8,
  "trafficMode": "normal",
  "alertActive": false,
  "alertSourceId": "vm",
  "alertTargetId": "alertmanager",
  "autoRotate": false,
  "nodeSpin": false,
  "selectedSignal": null,
  "nodes": [
    {
      "id": "otel",
      "label": "OTel Collector",
      "subtitle": "Ingest & fan-out",
      "color": "#f59e0b",
      "shape": "octahedron",
      "position": [-3.6, 0.35, 0],
      "hasPulseRing": true,
      "hasDetailView": true
    },
    {
      "id": "kafka",
      "label": "Kafka",
      "subtitle": "Streaming buffer",
      "color": "#EDE6D9",
      "shape": "stream",
      "position": [1.55, 0.18, 5.05],
      "kind": "failover",
      "failoverFor": "vl"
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
      "flowDirection": "forward",
      "lineWidth": 0.02,
      "lineStyle": "solid",
      "packetSize": 0.055,
      "packetShape": "sphere"
    },
    {
      "id": "e-otel-kafka",
      "source": "otel",
      "target": "kafka",
      "color": "#69BFE0",
      "curveOffset": [0.35, 0.48, 0.62],
      "packetSpeed": 0.34,
      "signalTag": "logs",
      "flowDirection": "forward",
      "lineStyle": "dotted",
      "kind": "failover",
      "failoverFor": "e-otel-vl"
    }
  ],
  "detailViews": {
    "otel": {
      "nodes": [],
      "edges": [],
      "groupLabels": []
    }
  ]
}
```

Built-in presets live in `src/data/presets.ts`. Duplicate a preset object there to add another named topology.

**Reset** restores the default Observability Pipeline.

## Stack

React, TypeScript, Vite, Tailwind CSS, Three.js, Zustand, lucide-react, Node.js, SQLite.
