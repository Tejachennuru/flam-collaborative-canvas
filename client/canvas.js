let staticCtx, activeCtx, uiCtx;
let canvasWidth, canvasHeight;

const activeStrokes   = new Map();

let committedStrokes  = [];

const remoteCursors   = new Map();

let activeRafId = null;
let uiRafId     = null;

function init() {
  const container = document.getElementById('canvas-container');

  const staticCanvas  = document.getElementById('canvas-static');
  const activeCanvas  = document.getElementById('canvas-active');
  const uiCanvas      = document.getElementById('canvas-ui');

  staticCtx  = staticCanvas.getContext('2d');
  activeCtx  = activeCanvas.getContext('2d');
  uiCtx      = uiCanvas.getContext('2d');

  adjustCanvasPosition();
  resizeCanvases(container, staticCanvas, activeCanvas, uiCanvas);

  // Re-size on window resize (important for responsive layouts).
  window.addEventListener('resize', () => {
    adjustCanvasPosition();
    resizeCanvases(container, staticCanvas, activeCanvas, uiCanvas);
    // After resize the static layer is blank – replay committed strokes.
    replayStaticLayer();
  });

  loopActiveLayer();
  loopUILayer();
}


function adjustCanvasPosition() {
  const toolbar = document.getElementById('toolbar');
  const container = document.getElementById('canvas-container');
  if (toolbar && container) {
    const toolbarHeight = toolbar.offsetHeight;
    container.style.top = toolbarHeight + 'px';
    container.style.height = `calc(100% - ${toolbarHeight}px)`;
  }
}

function resizeCanvases(container, ...canvases) {
  canvasWidth  = container.clientWidth;
  canvasHeight = container.clientHeight;

  canvases.forEach(c => {
    c.width  = canvasWidth;
    c.height = canvasHeight;
  });
}


function getCanvasCoordinates(event) {
  const uiCanvas = document.getElementById('canvas-ui');
  const rect     = uiCanvas.getBoundingClientRect();

  const scaleX = uiCanvas.width  / rect.width;
  const scaleY = uiCanvas.height / rect.height;

  const clientX = event.touches ? event.touches[0].clientX : event.clientX;
  const clientY = event.touches ? event.touches[0].clientY : event.clientY;

  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top)  * scaleY
  };
}


function drawStroke(ctx, stroke) {
  if (!stroke || stroke.points.length < 2) return;

  const pts = stroke.points;

  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth   = stroke.width;
  ctx.lineCap     = 'round';       // round ends eliminate gaps between segments
  ctx.lineJoin    = 'round';
  ctx.beginPath();

  ctx.moveTo(pts[0].x, pts[0].y);

  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }

  // Final segment: straight line to the very last point so it isn't
  // "pulled" by a non-existent next control point.
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);

  ctx.stroke();
  ctx.restore();
}

// Local first and then storge it
function startLocalStroke(id, color, width, x, y) {
  activeStrokes.set(id, {
    id, color, width,
    points: [{ x, y }]
  });
}


function addPointToStroke(id, x, y) {
  const stroke = activeStrokes.get(id);
  if (stroke) {
    stroke.points.push({ x, y });
  }
}


function endLocalStroke(id) {
  const stroke = activeStrokes.get(id);
  if (stroke) {
    committedStrokes.push(stroke);
    activeStrokes.delete(id);
  
    drawStroke(staticCtx, stroke);
  }
}


function startRemoteStroke(id, color, width, x, y) {
  activeStrokes.set(id, {
    id, color, width,
    points: [{ x, y }]
  });
}


function endRemoteStroke(id) {
  const stroke = activeStrokes.get(id);
  if (stroke) {
    committedStrokes.push(stroke);
    activeStrokes.delete(id);
    
    drawStroke(staticCtx, stroke);
  }
}

// Prune active strokes that are now committed server-side.
function syncState(strokes) {
  committedStrokes = strokes;

  const committedIds = new Set(strokes.map(s => s.id));
  for (const id of activeStrokes.keys()) {
    if (committedIds.has(id)) {
      activeStrokes.delete(id);
    }
  }

  replayStaticLayer();
}


function replayStaticLayer() {
  staticCtx.clearRect(0, 0, canvasWidth, canvasHeight);

  committedStrokes.forEach(stroke => {
    drawStroke(staticCtx, stroke);
  });
}

function updateRemoteCursor(userId, x, y, color, username) {
  remoteCursors.set(userId, { x, y, color: color || '#aaaaaa', username });
}

function removeRemoteCursor(userId) {
  remoteCursors.delete(userId);
}


function loopActiveLayer() {
  activeCtx.clearRect(0, 0, canvasWidth, canvasHeight);

  activeStrokes.forEach(stroke => {
    drawStroke(activeCtx, stroke);
  });

  activeRafId = requestAnimationFrame(loopActiveLayer);
}


function loopUILayer() {
  uiCtx.clearRect(0, 0, canvasWidth, canvasHeight);
  
  const labels = getUniqueLabels(remoteCursors);

  remoteCursors.forEach((cursor, userId) => {
    drawCursor(uiCtx, cursor.x, cursor.y, cursor.color, labels.get(userId));
  });

  uiRafId = requestAnimationFrame(loopUILayer);
}


function getUniqueLabels(cursors) {
  const labels = new Map();
  const users = [];

  for (const [id, cursor] of cursors) {
    if (!cursor.username) {
      labels.set(id, id.slice(0, 2).toUpperCase());
    } else {
      users.push({ id, name: cursor.username });
    }
  }

  let currentLen = 1;
  let remaining = [...users];

  while (remaining.length > 0 && currentLen <= 4) {
    const batch = remaining;
    remaining = [];
    
    const counts = new Map();
    for (const u of batch) {
      const abbr = u.name.substring(0, currentLen).toUpperCase();
      counts.set(abbr, (counts.get(abbr) || 0) + 1);
    }

    for (const u of batch) {
      const abbr = u.name.substring(0, currentLen).toUpperCase();
      if (counts.get(abbr) === 1 || currentLen === 4 || currentLen >= u.name.length) {
        labels.set(u.id, abbr);
      } else {
        remaining.push(u);
      }
    }
    currentLen++;
  }
  
  remaining.forEach(u => labels.set(u.id, u.name.substring(0, 4).toUpperCase()));

  return labels;
}


function drawCursor(ctx, x, y, color, label) {
  const radius = 12; // Slightly larger to fit text

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = 'bold 10px "Segoe UI", sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  if (label) {
    ctx.fillText(label, x, y);
  }
  
  ctx.restore();
}


// Exposed on window so that sibling scripts can call them without a bundler.
window.Canvas = {
  init,
  getCanvasCoordinates,

  // Stroke lifecycle
  startLocalStroke,
  addPointToStroke,
  endLocalStroke,
  startRemoteStroke,
  endRemoteStroke,

  // Sync
  syncState,

  // Cursors
  updateRemoteCursor,
  removeRemoteCursor,

  // Utility – exposed for main.js to read current state
  getCommittedStrokes: () => committedStrokes,
  getActiveStrokes:    () => activeStrokes
};
