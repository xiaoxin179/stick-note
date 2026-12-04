const recorder = document.getElementById('recorder');
const shortcutText = document.getElementById('shortcutText');
const recorderHint = document.getElementById('recorderHint');
const feedback = document.getElementById('feedback');
const resetBtn = document.getElementById('resetBtn');
const saveBtn = document.getElementById('saveBtn');
const closeBtn = document.getElementById('closeBtn');

let pendingShortcut = 'Alt+N';
let isRecording = false;

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta']);

function normalizeKey(e) {
  if (e.code === 'Space') return 'Space';
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3);
  if (/^Digit[0-9]$/.test(e.code)) return e.code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(e.key)) return e.key;

  const map = {
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Enter: 'Return',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
  };

  return map[e.code] || (e.key.length === 1 ? e.key.toUpperCase() : null);
}

function setFeedback(message, type = '') {
  feedback.textContent = message;
  feedback.className = type ? `feedback ${type}` : 'feedback';
}

function setRecordingState(active) {
  isRecording = active;
  recorder.classList.toggle('is-recording', active);
  recorderHint.textContent = active ? '请按下组合键…' : '点击录制';
}

async function init() {
  const config = await window.stickNoteAPI.getConfig();
  if (config?.shortcut) {
    pendingShortcut = config.shortcut;
    shortcutText.textContent = pendingShortcut;
  }

  recorder.addEventListener('click', () => {
    setRecordingState(true);
    setFeedback('');
    recorder.focus();
  });

  recorder.addEventListener('blur', () => {
    setRecordingState(false);
  });

  recorder.addEventListener('keydown', (e) => {
    if (!isRecording) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.key === 'Escape') {
      setRecordingState(false);
      return;
    }

    if (MODIFIER_KEYS.has(e.key)) {
      return;
    }

    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('CommandOrControl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');

    const key = normalizeKey(e);
    if (!key) {
      setFeedback('不支持该按键，请换一个组合键', 'is-error');
      return;
    }

    const isFunctionKey = /^F([1-9]|1[0-2])$/.test(key);
    if (parts.length === 0 && !isFunctionKey) {
      setFeedback('请至少包含 Ctrl / Alt / Shift 之一（或使用 F1-F12）', 'is-error');
      return;
    }

    parts.push(key);
    pendingShortcut = parts.join('+');
    shortcutText.textContent = pendingShortcut;
    setRecordingState(false);
    setFeedback('已录制，点击“保存生效”即可启用', '');
  });

  resetBtn.addEventListener('click', () => {
    pendingShortcut = 'Alt+N';
    shortcutText.textContent = pendingShortcut;
    setFeedback('已恢复默认快捷键，点击“保存生效”', '');
  });

  saveBtn.addEventListener('click', async () => {
    const res = await window.stickNoteAPI.setShortcut(pendingShortcut);
    if (res && res.ok) {
      setFeedback(`已生效：${res.shortcut}`, 'is-success');
      setTimeout(() => window.stickNoteAPI.closeWindow(), 550);
    } else {
      setFeedback(res?.error || '快捷键设置失败', 'is-error');
    }
  });

  closeBtn.addEventListener('click', () => {
    window.stickNoteAPI.closeWindow();
  });
}

init();
