const express  = require('express');
const path     = require('path');
const http     = require('http');
const { Server } = require('socket.io');
const { roomExists, createRoom, getRoom, deleteRoom } = require('./rooms');

const PORT        = process.env.PORT || 3000;
const CLIENT_DIR  = path.join(__dirname, '..', 'client');

const serverLogs = [];
const MAX_LOGS = 1000;

function log(category, message, data = {}) {
  const timestamp = new Date().toISOString();
  const entry = { timestamp, category, message, data };
  serverLogs.push(entry);
  
  if (serverLogs.length > MAX_LOGS) {
    serverLogs.shift();
  }
}

const app    = express();
const server = http.createServer(app);

app.use(express.static(CLIENT_DIR));

app.get('/api/logs', (req, res) => {
  const logText = serverLogs.map(entry => {
    const dataStr = Object.keys(entry.data).length > 0 
      ? ' | ' + JSON.stringify(entry.data) 
      : '';
    return `[${entry.timestamp}] [${entry.category}] ${entry.message}${dataStr}`;
  }).join('\n');
  
  res.setHeader('Content-Type', 'text/plain');
  res.setHeader('Content-Disposition', 'attachment; filename="canvas-logs.txt"');
  res.send(logText || 'No logs available yet.');
});

const io = new Server(server, {
  cors: { origin: '*' }
});

io.on('connection', (socket) => {
  let currentRoom = null;

  socket.on('join-room', (data) => {
    const roomId = (data && data.room) || null;
    const username = (data && data.username) || 'Guest';
    const isCreating = data && data.isCreating;

    if (!roomId) {
      socket.emit('room-error', { message: 'Room ID is required' });
      return;
    }

    socket.username = username;

    let state;
    if (isCreating) {
      state = createRoom(roomId);
      log('ROOM', 'Room created', { roomId, username });
    } else {
      if (!roomExists(roomId)) {
        socket.emit('room-error', { message: 'Room not found. Please check the ID.' });
        log('ROOM', 'Join failed - room not found', { roomId, username });
        return;
      }
      state = getRoom(roomId);
    }

    if (currentRoom) {
      socket.leave(currentRoom);
    }
    currentRoom = roomId;
    socket.join(currentRoom);

    socket.emit('sync-state', {
      strokes: state.getHistory(),
      undone:  state.getUndoneIds()
    });

    socket.emit('room-joined', { roomId: currentRoom });

    socket.broadcast.to(currentRoom).emit('user-joined', {
      userId: socket.id,
      username: username
    });

    log('JOIN', 'User joined room', { odId: socket.id, username, room: currentRoom });
  });

  socket.on('draw-start', (data) => {
    if (!socket.rooms.has(currentRoom)) { 
      socket.join(currentRoom); 
    }
    
    const state = getRoom(currentRoom);
    if (!state) return;

    state.startStroke(data);

    socket.broadcast.to(currentRoom).emit('draw-start', data);
  });

  socket.on('draw-step', (data) => {
    const state = getRoom(currentRoom);
    if (!state) return;

    state.addPoint(data.id, { x: data.x, y: data.y });

    socket.broadcast.to(currentRoom).emit('draw-step', data);
  });

  socket.on('draw-end', (data) => {
    const state = getRoom(currentRoom);
    if (!state) return;
    state.endStroke(data.id);
    log('DRAW-END', 'Stroke committed', { strokeId: data.id, totalCommitted: state.getHistory().length, room: currentRoom });

    socket.broadcast.to(currentRoom).emit('draw-end', data);
  });

  socket.on('undo-request', () => {
    const state = getRoom(currentRoom);
    if (!state) return;
    const strokesBefore = state.getHistory().length;
    const undoneId = state.undoLast();
    const strokesAfter = state.getHistory().length;
    
    log('UNDO', undoneId ? 'Stroke undone' : 'Nothing to undo', {
      undoneId,
      strokesBefore,
      strokesAfter,
      room: currentRoom
    });

    if (undoneId) {
      io.to(currentRoom).emit('sync-state', {
        strokes: state.getHistory(),
        undone:  state.getUndoneIds()
      });
    }
  });

  socket.on('redo-request', () => {
    const state = getRoom(currentRoom);
    if (!state) return;
    const redoneId = state.redoLast();

    log('REDO', redoneId ? 'Stroke redone' : 'Nothing to redo', {
      redoneId,
      activeStrokes: state.getHistory().length,
      room: currentRoom
    });

    if (redoneId) {
      io.to(currentRoom).emit('sync-state', {
        strokes: state.getHistory(),
        undone:  state.getUndoneIds()
      });
    }
  });

  socket.on('clear-request', () => {
    const state = getRoom(currentRoom);
    if (!state) return;
    const clearedCount = state.getHistory().length;
    state.clearAll();

    log('CLEAR', 'Canvas cleared', { clearedCount, room: currentRoom });

    io.to(currentRoom).emit('sync-state', {
      strokes: state.getHistory(),
      undone:  state.getUndoneIds()
    });
  });

  socket.on('cursor-move', (data) => {
    socket.broadcast.to(currentRoom).emit('cursor-move', {
      ...data,
      userId: socket.id,
      username: socket.username
    });
  });

  socket.on('disconnect', () => {
    if (currentRoom) {
      io.to(currentRoom).emit('user-left', { userId: socket.id });
    }

    log('DISCONNECT', 'User disconnected', { odId: socket.id, room: currentRoom });

    if (currentRoom && getRoom(currentRoom)) {
      const roomClients = io.sockets.adapter.rooms.get(currentRoom);
      if (!roomClients || roomClients.size === 0) {
        deleteRoom(currentRoom);
        log('ROOM', 'Room destroyed (empty)', { room: currentRoom });
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`\n🎨 Flam Collaborative Canvas server running at http://localhost:${PORT}\n`);
});
