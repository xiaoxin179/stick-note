const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_CONFIG = {
  shortcut: 'Alt+N',
  autoStart: true,
};

/**
 * Ensures a directory exists before reading or writing files inside it.
 * @param {string} dirPath
 */
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Safely reads and parses a JSON file, returning fallback if missing or invalid.
 * @template T
 * @param {string} filePath
 * @param {T} fallback
 * @returns {T}
 */
function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) {
      return fallback;
    }
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Writes JSON data atomically via a temporary file rename.
 * @param {string} filePath
 * @param {unknown} data
 */
function writeJsonAtomic(filePath, data) {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * Creates a storage instance bound to a specific data directory.
 * @param {string} dataDir
 */
function createStorage(dataDir) {
  const notesFile = path.join(dataDir, 'notes.json');
  const configFile = path.join(dataDir, 'config.json');

  return {
    dataDir,
    notesFile,
    configFile,

    /**
     * Loads all saved notes from notes.json.
     * @returns {Array<{id: string, content: string, createdAt: string, savedAt: string}>}
     */
    getNotes() {
      const notes = readJsonSafe(notesFile, []);
      return Array.isArray(notes) ? notes : [];
    },

    /**
     * Finds a single saved note by id.
     * @param {string} id
     */
    getNoteById(id) {
      if (!id) return null;
      return this.getNotes().find((item) => item.id === id) || null;
    },

    /**
     * Saves a note to notes.json: updates in-place if id matches an existing note,
     * otherwise appends a new record. Never drops unrelated records.
     * @param {{ id?: string | null, content: string, createdAt?: string }} payload
     */
    saveNote({ id, content, createdAt }) {
      const notes = this.getNotes();
      const now = new Date().toISOString();
      const text = String(content ?? '');

      if (id) {
        const idx = notes.findIndex((item) => item.id === id);
        if (idx !== -1) {
          const updated = {
            ...notes[idx],
            content: text,
            savedAt: now,
          };
          notes[idx] = updated;
          writeJsonAtomic(notesFile, notes);
          return updated;
        }
      }

      const record = {
        id: crypto.randomUUID(),
        content: text,
        createdAt: createdAt || now,
        savedAt: now,
      };
      notes.push(record);
      writeJsonAtomic(notesFile, notes);
      return record;
    },

    /**
     * Deletes a saved note by id from notes.json.
     * @param {string} id
     * @returns {boolean}
     */
    deleteNote(id) {
      const notes = this.getNotes();
      const next = notes.filter((item) => item.id !== id);
      if (next.length === notes.length) {
        return false;
      }
      writeJsonAtomic(notesFile, next);
      return true;
    },

    /**
     * Loads app configuration, merging with defaults.
     * @returns {{ shortcut: string }}
     */
    getConfig() {
      const loaded = readJsonSafe(configFile, {});
      return {
        ...DEFAULT_CONFIG,
        ...(loaded && typeof loaded === 'object' ? loaded : {}),
      };
    },

    /**
     * Updates and persists app configuration.
     * @param {Partial<{ shortcut: string }>} patch
     */
    updateConfig(patch) {
      const next = {
        ...this.getConfig(),
        ...patch,
      };
      writeJsonAtomic(configFile, next);
      return next;
    },
  };
}

module.exports = {
  DEFAULT_CONFIG,
  createStorage,
};
