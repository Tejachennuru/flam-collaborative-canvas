# ARCHITECTURE.md — Collaborative Canvas

## 1. High-Level Overview

The application is a **real-time collaborative drawing tool** where multiple users share a single canvas. The fundamental design principle is **server as sequencer**: the Node.js backend is the single source of truth for canvas state, and clients are "dumb renderers" that replay whatever the server tells them.

This separation eliminates an entire class of conflict bugs. If two users draw simultaneously, both see each other's strokes live (via the active layer), but neither client ever *decides* what the final canvas looks like — only the server does.

---

## 2. Data Flow Diagram

```
  User A (mousedown → mousemove → mouseup)
       │
       ▼
  ┌─────────────┐   draw-start / draw-step / draw-end
  │   main.js   │ ─────────────────────────────────────────► ┌────────────────┐
  │  (input +   │                                             │   server.js    │
  │  orchestr.) │ ◄─────────────────────────────────────────  │ (Socket.io +   │
  └──────┬──────┘   sync-state / draw-start / draw-step /     │  sequencer)    │
         │          draw-end (broadcast to others)            └───────┬────────┘
         ▼                                                           │
  ┌─────────────┐                                                    │ reads/writes
  │  canvas.js  │                                                    ▼
  │ (renderer)  │                                           ┌─────────────────┐
  └─────────────┘                                           │ drawing-state.js│
                                                            │ (MasterHistory) │
                                                            └─────────────────┘
```

### Per-Stroke Sequence

1. **mousedown** → `main.js` generates a UUID, calls `Canvas.startLocalStroke()` for instant local feedback, then calls `WebSocket_.emitDrawStart()`.
2. **mousemove** (throttled to ~16 ms via `requestAnimationFrame`) → appends point locally and emits `draw-step`.
3. **mouseup** → calls `Canvas.endLocalStroke()` (moves stroke from active → committed cache), emits `draw-end`. The server marks the stroke as committed in `MasterHistory`.
4. **Server broadcast** → every OTHER client in the room receives `draw-start`, `draw-step`, and `draw-end` events and mirrors the stroke on their active layer, then commits it locally on `draw-end`.

---

## 3. Triple-Layer Canvas Architecture

```
  ┌─────────────────────────────────────────┐
  │  Layer 2 – #canvas-ui  (z-index: 3)     │  Ghost cursors only.
  │  pointer-events: auto                   │  Receives ALL input.
  ├─────────────────────────────────────────┤     Redraws: every frame.
  │  Layer 1 – #canvas-active (z-index: 2)  │
  │  pointer-events: none                   │  Live strokes (local + remote).
  ├─────────────────────────────────────────┤     Redraws: every frame (cheap —
  │  Layer 0 – #canvas-static (z-index: 1)  │       only a few active strokes).
  │  pointer-events: none                   │
  └─────────────────────────────────────────┘  Completed strokes.
                                                  Redraws: only on sync-state
                                                  (undo / redo / join).
```

### Why Three Layers?

| Concern | Layer | Redraw Frequency | Why |
|---|---|---|---|
| Completed strokes | Static | Rare (sync events only) | Replaying 500 strokes every frame would be expensive. Bake them once. |
| Live strokes | Active | Every frame | Points arrive in real-time; Bezier smoothing needs the full point list, so we clear + redraw. But there are only 1–5 active strokes at any time, so it's cheap. |
| Cursors | UI | Every frame | Cursor positions change constantly. Separating them means a cursor movement never triggers a stroke redraw. |

---

## 4. Smoothing: Quadratic Bezier Midpoint Algorithm

Raw `lineTo()` between sampled points produces jagged edges, especially at high brush speeds. We smooth using **quadratic Bezier curves with midpoint anchors**:

```
Points:  P0 ──── P1 ──── P2 ──── P3
                  │        │
                  ▼        ▼
Curve:   moveTo(P0)
         quadraticCurveTo(P1, mid(P1,P2))
         quadraticCurveTo(P2, mid(P2,P3))
         lineTo(P3)
```

- **Control point** = the actual sampled point `P[i]`.
- **End point** = the midpoint between `P[i]` and `P[i+1]`.
- The curve passes *through* each midpoint, so it closely follows the intended path.
- The final segment uses `lineTo()` to end exactly at the last point.

This is O(n) and requires zero extra data — just the points we already collected.

---

## 5. Undo / Redo — Command-ID Tracking

### The Problem

A naive "pop the last stroke" approach breaks in multi-user scenarios:

- User A draws stroke 1, User B draws stroke 2, User A draws stroke 3.
- User A hits Undo → should remove stroke 3, NOT stroke 2.
- If we use a shared stack and pop, we might remove the wrong stroke.

### The Solution: Active-Flag + UUID Targeting

Every stroke has an immutable UUID generated at creation. Undo/Redo don't remove entries from the history array — they flip an `active` boolean:

```
MasterHistory (server):
  [ { id: "aaa", active: true  },   ← stroke 1 (User A)
    { id: "bbb", active: true  },   ← stroke 2 (User B)
    { id: "ccc", active: false } ]  ← stroke 3 (User A) — UNDONE
```

- `getHistory()` returns only `active === true` strokes → clients replay exactly this list.
- Undo targets a specific ID → no index shifting, no conflict with other users' strokes.
- Redo re-sets `active = true` for that ID.

### Conflict Resolution

The server processes events sequentially (Node.js single-threaded event loop). If two users undo at the same millisecond, Socket.io delivers them one after the other. Each undo mutates a *different* stroke ID, so there is no data race. After each mutation, the server broadcasts `sync-state` with the full active history, ensuring all clients converge to the same state (**eventual consistency**).

---

## 6. Network Efficiency

| Technique | Where | Effect |
|---|---|---|
| **rAF throttling** | `main.js` mousemove handler | Caps emissions at ~60 Hz regardless of native event rate (up to 250 Hz on high-refresh monitors). |
| **Cursor rAF throttle** | `websocket.js` emitCursorMove | Same technique for cursor positions — lightweight but still needs throttling at scale. |
| **Minimal payloads** | `draw-step` event | Only `{ id, x, y }` — 3 fields. The color and width are already known from `draw-start`. |
| **Stroke-level undo** | `undo-request` event | Sends one ID instead of recalculating and transmitting the entire canvas. The server handles the logic. |

---

