const DrawingState = require('./drawing-state');

const roomStates = new Map();

function roomExists(roomId) {
  return roomStates.has(roomId);
}

function createRoom(roomId) {
  const state = new DrawingState();
  roomStates.set(roomId, state);
  return state;
}

function getRoom(roomId) {
  return roomStates.get(roomId) || null;
}

function deleteRoom(roomId) {
  return roomStates.delete(roomId);
}

function getRoomCount() {
  return roomStates.size;
}

function getAllRoomIds() {
  return Array.from(roomStates.keys());
}

module.exports = {
  roomExists,
  createRoom,
  getRoom,
  deleteRoom,
  getRoomCount,
  getAllRoomIds
};
