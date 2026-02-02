// websocket.js — Network Layer: maps Socket.io events to Canvas API calls.

let socket = null;
let connectedUserCount = 1;

// Throttle cursor-move emissions to one per animation frame.
let cursorMoveScheduled = false;
let lastCursorPos = null;

function initSocket({ room = 'default', color = '#e94560', username = 'Guest', isCreating = false } = {}) {
  socket = io();
  socket._userColor = color;

  // INCOMING EVENTS
  socket.on('room-error', ({ message }) => {
    document.getElementById('loginModal').style.display = 'flex';
    document.getElementById('roomChoiceStep').style.display = 'none';
    document.getElementById('joinRoomStep').style.display = 'block';
    document.getElementById('joinError').style.display = 'block';
    document.getElementById('joinError').textContent = message;
    document.getElementById('roomIdDisplay').style.display = 'none';
  });

  socket.on('room-joined', ({ roomId }) => {
    document.getElementById('loginModal').style.display = 'none';
    document.getElementById('roomIdDisplay').style.display = 'flex';
    document.getElementById('roomIdText').textContent = roomId;
    
    if (window.Canvas && window.Canvas.resize) {
      window.Canvas.resize();
    }
  });

  // Full canvas history from server on join, undo, redo, or clear.
  socket.on('sync-state', ({ strokes, undone }) => {
    window.Canvas.syncState(strokes);

    if (window.UI && window.UI.onSyncState) {
      window.UI.onSyncState({ strokes, undone });
    }
  });

  // Remote user drawing events.
  socket.on('draw-start', ({ id, color, width, x, y }) => {
    window.Canvas.startRemoteStroke(id, color, width, x, y);
  });

  socket.on('draw-step', ({ id, x, y }) => {
    window.Canvas.addPointToStroke(id, x, y);
  });

  socket.on('draw-end', ({ id }) => {
    window.Canvas.endRemoteStroke(id);
  });

  socket.on('cursor-move', ({ x, y, userId, color, username }) => {
    window.Canvas.updateRemoteCursor(userId, x, y, color, username);
  });

  socket.on('user-joined', () => {
    connectedUserCount++;
    updateUserBadge();
  });

  socket.on('user-left', ({ userId }) => {
    window.Canvas.removeRemoteCursor(userId);
    connectedUserCount = Math.max(1, connectedUserCount - 1);
    updateUserBadge();
  });

  // Join the room, which triggers a 'sync-state' or 'room-error' from the server.
  socket.emit('join-room', { room, username, isCreating });
}

function emitDrawStart(id, color, width, x, y) {
  if (!socket) return;
  socket.emit('draw-start', { id, color, width, x, y });
}

function emitDrawStep(id, x, y) {
  if (!socket) return;
  socket.emit('draw-step', { id, x, y });
}

function emitDrawEnd(id) {
  if (!socket) return;
  socket.emit('draw-end', { id });
}

function emitUndoRequest() {
  if (!socket) return;
  socket.emit('undo-request');
}

function emitRedoRequest() {
  if (!socket) return;
  socket.emit('redo-request');
}

function emitClearRequest() {
  if (!socket) return;
  socket.emit('clear-request');
}

function emitCursorMove(x, y) {
  if (!socket) return;

  lastCursorPos = { x, y };

  if (cursorMoveScheduled) return;

  cursorMoveScheduled = true;
  requestAnimationFrame(() => {
    if (lastCursorPos) {
      socket.emit('cursor-move', {
        x:     lastCursorPos.x,
        y:     lastCursorPos.y,
        color: socket._userColor
      });
    }
    cursorMoveScheduled = false;
  });
}

function updateUserBadge() {
  const badge = document.getElementById('userCount');
  if (badge) badge.textContent = `👤 ${connectedUserCount}`;
}

window.WebSocket_ = {
  initSocket,
  emitDrawStart,
  emitDrawStep,
  emitDrawEnd,
  emitUndoRequest,
  emitRedoRequest,
  emitClearRequest,
  emitCursorMove
};