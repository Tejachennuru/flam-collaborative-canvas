// main.js — Application Entry Point & UI Orchestrator.

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let currentStrokeId = null;
let isDrawing       = false;

let currentColor    = '#000000';
let currentWidth    = 4;
let isEraser        = false;

let localHistoryStack = [];
let undoneStack       = [];

// rAF throttle state for mousemove
let moveScheduled = false;
let pendingPoint  = null;

let currentRoomId = null;

document.addEventListener('DOMContentLoaded', () => {
  window.Canvas.init();

  const modal = document.getElementById('loginModal');
  
  const roomChoiceStep = document.getElementById('roomChoiceStep');
  const createRoomStep = document.getElementById('createRoomStep');
  const joinRoomStep = document.getElementById('joinRoomStep');
  
  const createRoomBtn = document.getElementById('createRoomBtn');
  const joinRoomBtn = document.getElementById('joinRoomBtn');
  const backFromCreate = document.getElementById('backFromCreate');
  const backFromJoin = document.getElementById('backFromJoin');
  
  const createRoomForm = document.getElementById('createRoomForm');
  const joinRoomForm = document.getElementById('joinRoomForm');
  
  createRoomBtn.addEventListener('click', () => {
    roomChoiceStep.style.display = 'none';
    createRoomStep.style.display = 'block';
    document.getElementById('createUsernameInput').focus();
  });
  
  joinRoomBtn.addEventListener('click', () => {
    roomChoiceStep.style.display = 'none';
    joinRoomStep.style.display = 'block';
    document.getElementById('roomIdInput').focus();
  });
  
  backFromCreate.addEventListener('click', () => {
    createRoomStep.style.display = 'none';
    roomChoiceStep.style.display = 'block';
  });
  
  backFromJoin.addEventListener('click', () => {
    joinRoomStep.style.display = 'none';
    roomChoiceStep.style.display = 'block';
    document.getElementById('joinError').style.display = 'none';
  });
  
  createRoomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const username = document.getElementById('createUsernameInput').value.trim();
    if (username) {
      const roomId = generateRoomId();
      modal.style.display = 'none';
      startApp(username, roomId, true);
    }
  });
  
  joinRoomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const roomId = document.getElementById('roomIdInput').value.trim();
    const username = document.getElementById('joinUsernameInput').value.trim();
    
    if (roomId && username && roomId.length === 6) {
      modal.style.display = 'none';
      startApp(username, roomId, false);
    }
  });
  
  document.getElementById('copyRoomIdBtn').addEventListener('click', () => {
    const roomId = document.getElementById('roomIdText').textContent;
    navigator.clipboard.writeText(roomId).then(() => {
      const btn = document.getElementById('copyRoomIdBtn');
      btn.textContent = '✓';
      setTimeout(() => { btn.textContent = '📋'; }, 1500);
    });
  });
});

function generateRoomId() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function startApp(username, roomId, isCreating) {
  currentRoomId = roomId;
  
  const hue       = Math.floor(Math.random() * 360);
  const userColor = `hsl(${hue}, 80%, 55%)`;

  currentColor = userColor;
  document.getElementById('colorPicker').value = hslToHex(userColor);

  window.WebSocket_.initSocket({ 
    room: roomId, 
    color: userColor, 
    username,
    isCreating
  });

  bindToolbar();
  bindPointerEvents();

  window.dispatchEvent(new Event('resize'));
}

function bindToolbar() {
  document.getElementById('colorPicker').addEventListener('input', (e) => {
    currentColor = e.target.value;
    isEraser     = false;
    document.getElementById('penBtn').dataset.active = 'true';
    document.getElementById('eraserBtn').dataset.active = 'false';
  });

  const brushSlider = document.getElementById('brushSize');
  const sizeDisplay = document.getElementById('brushSizeValue');
  brushSlider.addEventListener('input', (e) => {
    currentWidth  = parseInt(e.target.value, 10);
    sizeDisplay.textContent = currentWidth;
  });

  document.getElementById('penBtn').addEventListener('click', () => {
    isEraser = false;
    document.getElementById('penBtn').dataset.active = 'true';
    document.getElementById('eraserBtn').dataset.active = 'false';
  });

  document.getElementById('eraserBtn').addEventListener('click', () => {
    isEraser = true;
    document.getElementById('penBtn').dataset.active = 'false';
    document.getElementById('eraserBtn').dataset.active = 'true';
  });

  document.getElementById('undoBtn').addEventListener('click', handleUndo);
  document.getElementById('redoBtn').addEventListener('click', handleRedo);
  document.getElementById('clearBtn').addEventListener('click', handleClear);

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); }
      if (e.key === 'z' &&  e.shiftKey) { e.preventDefault(); handleRedo(); }
      if (e.key === 'Z')                { e.preventDefault(); handleRedo(); }
    }
  });

  document.getElementById('downloadLogsBtn').addEventListener('click', () => {
    window.location.href = '/api/logs';
  });

  document.getElementById('saveCanvasBtn').addEventListener('click', saveCanvas);
}

// Simple PNG download of the canvas.
function saveCanvas() {
  try {
    const staticCanvas = document.getElementById('canvas-static');
    const activeCanvas = document.getElementById('canvas-active');
    
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = staticCanvas.width;
    exportCanvas.height = staticCanvas.height;
    const ctx = exportCanvas.getContext('2d');
    
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    
    ctx.drawImage(staticCanvas, 0, 0);
    ctx.drawImage(activeCanvas, 0, 0);
    
    const a = document.createElement('a');
    a.href = exportCanvas.toDataURL('image/png');
    a.download = 'canvas-drawing.png';
    document.body.appendChild(a);
a.click();
    setTimeout(() => document.body.removeChild(a), 100);
  } catch (err) {
    console.error('Save failed:', err);
    alert('Failed to save canvas. Please try again.');
  }
}

// GLOBAL UNDO: Asks the server to undo the most recent stroke.
function handleUndo() {
  window.WebSocket_.emitUndoRequest();
}

// GLOBAL REDO: Asks the server to redo the most recently undone stroke.
function handleRedo() {
  window.WebSocket_.emitRedoRequest();
}

// Clears ALL strokes globally for everyone.
function handleClear() {
  window.WebSocket_.emitClearRequest();
}

function bindPointerEvents() {
  const uiCanvas = document.getElementById('canvas-ui');

  uiCanvas.addEventListener('mousedown',  onPointerDown);
  uiCanvas.addEventListener('mousemove',  onPointerMove);
  uiCanvas.addEventListener('mouseup',    onPointerUp);
  uiCanvas.addEventListener('mouseleave', onPointerUp);

  uiCanvas.addEventListener('touchstart', onPointerDown,  { passive: false });
  uiCanvas.addEventListener('touchmove',  onPointerMove,  { passive: false });
  uiCanvas.addEventListener('touchend',   onPointerUp,    { passive: false });
}

// Begins a new stroke.
function onPointerDown(event) {
  event.preventDefault();
  isDrawing = true;

  const { x, y } = window.Canvas.getCanvasCoordinates(event);
  currentStrokeId = generateUUID();

  const color = isEraser ? '#ffffff' : currentColor;

  window.Canvas.startLocalStroke(currentStrokeId, color, currentWidth, x, y);
  window.WebSocket_.emitDrawStart(currentStrokeId, color, currentWidth, x, y);
}

// Throttled via requestAnimationFrame to flush once per frame (~60Hz).
function onPointerMove(event) {
  event.preventDefault();
  if (!isDrawing) {
    const { x, y } = window.Canvas.getCanvasCoordinates(event);
    window.WebSocket_.emitCursorMove(x, y);
    return;
  }

  const { x, y } = window.Canvas.getCanvasCoordinates(event);
  pendingPoint = { x, y };

  if (moveScheduled) return;

  moveScheduled = true;
  requestAnimationFrame(() => {
    if (pendingPoint && isDrawing) {
      window.Canvas.addPointToStroke(currentStrokeId, pendingPoint.x, pendingPoint.y);
      window.WebSocket_.emitDrawStep(currentStrokeId, pendingPoint.x, pendingPoint.y);
      window.WebSocket_.emitCursorMove(pendingPoint.x, pendingPoint.y);
    }
    moveScheduled = false;
    pendingPoint  = null;
  });
}

// Commits the current stroke.
function onPointerUp(event) {
  event.preventDefault();
  if (!isDrawing) return;

  isDrawing = false;

  window.Canvas.endLocalStroke(currentStrokeId);
  window.WebSocket_.emitDrawEnd(currentStrokeId);

  currentStrokeId = null;
  
  document.getElementById('undoBtn').disabled = false;
  document.getElementById('redoBtn').disabled = true;
}

// Called by websocket.js on sync-state event to update undo/redo buttons.
window.UI = {
  onSyncState({ strokes, undone }) {
    document.getElementById('undoBtn').disabled = strokes.length === 0;
    document.getElementById('redoBtn').disabled = undone.length === 0;
  }
};

// Converts an HSL string to a hex color.
function hslToHex(hsl) {
  const canvas  = document.createElement('canvas');
  canvas.width  = 1;
  canvas.height = 1;
  const ctx     = canvas.getContext('2d');
  ctx.fillStyle = hsl;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}
