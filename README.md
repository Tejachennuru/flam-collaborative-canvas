# Collaborative Canvas

A real-time, multi-user drawing application built from scratch using the **HTML5 Canvas API** and **Socket.io WebSockets**. Multiple users can draw simultaneously on a shared canvas with live cursor tracking, smooth Bezier rendering, and a fully synchronized global Undo/Redo system.

---

## Features

- **Real-time collaboration** — draw together with any number of users in the same room.
- **Room system** — create or join rooms with 6-digit codes for isolated drawing sessions.
- **Triple-layer canvas** — static (baked strokes), active (live strokes), and UI (ghost cursors) layers for maximum render performance.
- **Quadratic Bezier smoothing** — eliminates jagged edges at any brush speed.
- **Ghost cursors** — see exactly where every other user is pointing, with smart abbreviated labels.
- **Global Undo / Redo** — undo the most recent stroke globally, synchronized across all clients via a server-side Command-ID system.
- **Drawing tools** — Pen, Eraser, Color Picker, Brush Size slider.
- **Save canvas** — export the drawing as a PNG image.
- **Mobile touch support** — works on tablets and touch devices.
- **Keyboard shortcuts** — `Ctrl+Z` (Undo), `Ctrl+Shift+Z` / `Ctrl+Y` (Redo).
- **No drawing libraries** — everything is implemented with the native `getContext('2d')` API.

---

## Time Spent

**Approximately 8-9 hours** over the development period, including:
- Core canvas rendering and triple-layer architecture (~3 hours)
- WebSocket integration and real-time sync (~1 hours)
- Global Undo/Redo system design and implementation (~1.5 hours)
- Ghost cursor system with smart labels (~0.5 hour)
- Room system with create/join flow (~1.5 hour)
- UI/UX, mobile responsiveness, and polish (~0.25 hours)

---

## Known Limitations

1. **No persistence** — drawings are lost when all users leave a room (room is destroyed when empty).
2. **No authentication** — users are identified only by username (entered at join time).
3. **Eraser is white paint** — the eraser draws white strokes rather than truly erasing pixels, which means it won't work correctly on non-white backgrounds.
4. **No shape tools** — only freehand drawing is supported (no rectangles, circles, lines).
5. **Large canvas memory** — with thousands of strokes, memory usage may grow, consider implementing stroke batching for production use.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla JavaScript (ES6+), HTML5 Canvas API |
| Backend | Node.js + Express |
| Real-time | Socket.io v4 |
| IDs | Client-side UUID v4 generation |

---

## Project Structure

```
flam-collaborative-canvas/
├── client/
│   ├── index.html          # UI layout + triple canvas stack
│   ├── style.css           # Dark theme + canvas stacking context
│   ├── canvas.js           # Rendering engine (layers, Bezier, replay)
│   ├── websocket.js        # Socket.io event bridge + throttling
│   └── main.js             # Entry point: input handling + orchestration
├── server/
│   ├── server.js           # Express + Socket.io server
│   └── drawing-state.js    # Master Action Stack (undo/redo logic)
├── package.json
├── ARCHITECTURE.md         # Deep technical documentation
└── README.md               # This file
```

---

## Setup & Run

### Prerequisites

- **Node.js** v18 or higher
- **npm** (ships with Node.js)

### Step 1 — Install Dependencies

```bash
cd flam-collaborative-canvas
npm install
```

This installs three packages: `express`, `socket.io`, and `uuid`.

### Step 2 — Start the Server

```bash
npm start
```

You should see this output:

```
🎨 Flam Collaborative Canvas server running at http://localhost:3000
```

The server serves the client files automatically — no separate build step is needed.

### Step 3 — Open the App

Open **http://localhost:3000** in your browser.

---

## Testing Multi-User Collaboration

To test real-time sync, you need **two browser windows** (or two different browsers) pointing to the same URL:

1. Open `http://localhost:3000` in **Browser Window A**.
2. Open `http://localhost:3000` in **Browser Window B** (use an incognito window or a different browser to guarantee independent sessions).
3. Draw in Window A — the stroke should appear live in Window B, and vice versa.
4. Move your mouse in either window — a ghost cursor should appear in the other.
5. Click **Undo** in Window A — only Window A's last stroke disappears. Window B's strokes remain untouched.
6. Click **Undo** again — the previous stroke by Window A is removed.
7. Click **Redo** — the undone stroke reappears in both windows.
8. Click **Clear All** — every stroke is removed from both windows simultaneously.

### What to Watch For

| Action | Expected Behavior |
|---|---|
| Draw in A | Stroke appears in B in real time |
| Undo in A | Only A's last stroke disappears; B's strokes stay |
| Redo in A | A's undone stroke reappears in both windows |
| Clear All | Both windows go blank simultaneously |
| Ghost cursor | Colored circle follows the other user's mouse |

---

## Changing the Port

If port 3000 is already in use, set the `PORT` environment variable before starting:

```bash
PORT=8080 npm start
```

Then open `http://localhost:8080`.

---

## Key Design Decisions

1. **Server as Sequencer** — The server owns the single source of truth. Clients never decide what the canvas looks like; they replay what the server tells them. This eliminates conflict bugs entirely.

2. **Triple-Layer Canvas** — Separating baked strokes, live strokes, and cursors into independent layers means a cursor movement never triggers a stroke redraw. Each layer has its own repaint budget.

3. **Bezier Smoothing** — `quadraticCurveTo` with midpoint anchors produces smooth curves using only the sampled points. No interpolation library, no extra memory — just the points we already collected.

4. **rAF Throttling** — Both `mousemove` and `cursor-move` emissions are gated by `requestAnimationFrame`. This caps network traffic at ~60 messages/second regardless of the browser's native event rate.

5. **UUID-Targeted Undo** — Each stroke has an immutable UUID. Undo flips an `active` flag on a specific ID rather than popping from a shared stack. This makes multi-user undo conflict-free by design.
