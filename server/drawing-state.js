class DrawingState {
  constructor() {
    this.strokes = new Map();
    this.undoStack = [];
    this.redoStack = [];
  }

  startStroke({ id, color, width, x, y, userId }) {
    this.strokes.set(id, {
      id,
      color,
      width,
      userId,
      points:    [{ x, y }],
      active:    true,
      committed: false
    });

    this.redoStack = [];
  }

  addPoint(strokeId, point) {
    const stroke = this.strokes.get(strokeId);
    if (stroke) {
      stroke.points.push(point);
    }
  }

  endStroke(strokeId) {
    const stroke = this.strokes.get(strokeId);
    if (stroke) {
      stroke.committed = true;
    }
  }

  clearAll() {
    for (const stroke of this.strokes.values()) {
      if (stroke.active && stroke.committed) {
        stroke.active = false;
        this.undoStack.push(stroke.id);
        this.redoStack.push(stroke.id);
      }
    }
  }

  undoLast() {
    let lastStroke = null;
    for (const stroke of this.strokes.values()) {
      if (stroke.active && stroke.committed) {
        lastStroke = stroke;
      }
    }

    if (!lastStroke) return null;

    lastStroke.active = false;
    this.undoStack.push(lastStroke.id);
    this.redoStack.push(lastStroke.id);
    return lastStroke.id;
  }

  redoLast() {
    if (this.redoStack.length === 0) return null;

    const strokeId = this.redoStack.pop();
    const stroke = this.strokes.get(strokeId);

    if (!stroke) return null;

    if (stroke.active) {
      return this.redoLast();
    }

    stroke.active = true;
    return strokeId;
  }

  undo(strokeId) {
    const stroke = this.strokes.get(strokeId);

    if (!stroke || !stroke.active || !stroke.committed) {
      return false;
    }

    stroke.active = false;
    this.undoStack.push(strokeId);
    this.redoStack.push(strokeId);
    return true;
  }

  redo(strokeId) {
    const stroke = this.strokes.get(strokeId);

    if (!stroke || stroke.active) {
      return false;
    }

    const redoIndex = this.redoStack.indexOf(strokeId);
    if (redoIndex === -1) return false;

    stroke.active = true;
    this.redoStack.splice(redoIndex, 1);
    return true;
  }

  getHistory() {
    const result = [];
    for (const stroke of this.strokes.values()) {
      if (stroke.active && stroke.committed) {
        result.push(stroke);
      }
    }
    return result;
  }

  getUndoneIds() {
    return [...this.redoStack];
  }
}

module.exports = DrawingState;
