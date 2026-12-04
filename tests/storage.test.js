const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStorage, DEFAULT_CONFIG } = require('../src/main/storage');

test('storage persists notes and config in JSON files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stick-note-test-'));
  try {
    const storage = createStorage(tmpDir);

    assert.deepEqual(storage.getNotes(), []);
    assert.deepEqual(storage.getConfig(), DEFAULT_CONFIG);

    const saved = storage.saveNote({
      content: '测试 AI 问题：如何优化 Electron 透明窗口性能？',
      createdAt: '2026-12-03T01:50:00.000Z',
    });

    assert.ok(saved.id);
    assert.equal(saved.content, '测试 AI 问题：如何优化 Electron 透明窗口性能？');
    assert.equal(saved.createdAt, '2026-12-03T01:50:00.000Z');
    assert.ok(saved.savedAt);

    const notes = storage.getNotes();
    assert.equal(notes.length, 1);
    assert.equal(notes[0].id, saved.id);
    assert.equal(storage.getNoteById(saved.id)?.content, saved.content);

    // Updating an existing saved note by id updates in-place without duplicating or dropping data
    const second = storage.saveNote({ content: '第二条便签' });
    const edited = storage.saveNote({
      id: saved.id,
      content: '更新后的内容',
      createdAt: saved.createdAt,
    });
    assert.equal(edited.id, saved.id);
    assert.equal(edited.createdAt, saved.createdAt);
    assert.equal(storage.getNotes().length, 2);
    assert.equal(storage.getNoteById(saved.id)?.content, '更新后的内容');
    assert.equal(storage.getNoteById(second.id)?.content, '第二条便签');

    const updatedConfig = storage.updateConfig({
      shortcut: 'CommandOrControl+Shift+N',
      autoStart: false,
    });
    assert.equal(updatedConfig.shortcut, 'CommandOrControl+Shift+N');
    assert.equal(updatedConfig.autoStart, false);
    assert.equal(storage.getConfig().shortcut, 'CommandOrControl+Shift+N');
    assert.equal(storage.getConfig().autoStart, false);

    assert.equal(storage.deleteNote(saved.id), true);
    assert.equal(storage.deleteNote('non-existent'), false);
    assert.equal(storage.getNotes().length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
