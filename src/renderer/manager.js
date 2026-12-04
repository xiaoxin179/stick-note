const totalCountEl = document.getElementById('totalCount');
const shortcutTagEl = document.getElementById('shortcutTag');
const editShortcutLink = document.getElementById('editShortcutLink');
const autoStartSwitch = document.getElementById('autoStartSwitch');
const autoStartLabel = document.getElementById('autoStartLabel');
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const filteredInfoEl = document.getElementById('filteredInfo');
const notesListEl = document.getElementById('notesList');
const emptyStateEl = document.getElementById('emptyState');
const emptyTextEl = document.getElementById('emptyText');
const messageContainer = document.getElementById('messageContainer');
const newNoteBtn = document.getElementById('newNoteBtn');
const shortcutBtn = document.getElementById('shortcutBtn');
const openDataBtn = document.getElementById('openDataBtn');

let allNotes = [];
let confirmingDeleteId = null;

function showMessage(text) {
  const notice = document.createElement('div');
  notice.className = 'ant-message-notice';

  const dot = document.createElement('span');
  dot.className = 'message-dot';

  const label = document.createElement('span');
  label.textContent = text;

  notice.appendChild(dot);
  notice.appendChild(label);
  messageContainer.appendChild(notice);

  setTimeout(() => {
    notice.style.opacity = '0';
    notice.style.transition = 'opacity 0.2s ease';
    setTimeout(() => notice.remove(), 220);
  }, 2000);
}

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function updateAutoStartUI(enabled) {
  const active = Boolean(enabled);
  autoStartSwitch.classList.toggle('is-checked', active);
  autoStartSwitch.setAttribute('aria-checked', active ? 'true' : 'false');
  autoStartLabel.textContent = active ? '已开启' : '已关闭';
}

function renderNotes() {
  const keyword = searchInput.value.trim().toLowerCase();
  clearSearchBtn.classList.toggle('is-visible', keyword.length > 0);

  const filtered = keyword
    ? allNotes.filter((n) => (n.content || '').toLowerCase().includes(keyword))
    : allNotes;

  totalCountEl.textContent = String(allNotes.length);
  filteredInfoEl.textContent = keyword ? `匹配 ${filtered.length} / ${allNotes.length} 条` : `共 ${allNotes.length} 条`;

  notesListEl.innerHTML = '';

  if (filtered.length === 0) {
    emptyStateEl.hidden = false;
    emptyTextEl.textContent = keyword ? '未找到匹配的便签内容' : '暂无保存的便签，右键便签选择“保存”即可收录到这里';
    return;
  }

  emptyStateEl.hidden = true;

  for (const note of filtered) {
    const card = document.createElement('article');
    card.className = 'note-item';
    card.title = '双击在桌面打开便签';
    card.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      window.stickNoteAPI.openNote(note.id);
    });

    const contentEl = document.createElement('p');
    contentEl.className = 'note-item-content';
    contentEl.textContent = note.content || '';

    const footer = document.createElement('div');
    footer.className = 'note-item-footer';

    const meta = document.createElement('span');
    meta.className = 'note-item-meta';
    meta.textContent = `保存于 ${formatDateTime(note.savedAt || note.createdAt)} · 双击打开`;

    const actions = document.createElement('div');
    actions.className = 'note-item-actions';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'ant-btn ant-btn-default ant-btn-sm';
    openBtn.textContent = '打开';
    openBtn.addEventListener('click', () => {
      window.stickNoteAPI.openNote(note.id);
    });
    actions.appendChild(openBtn);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ant-btn ant-btn-default ant-btn-sm';
    copyBtn.textContent = '复制';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(note.content || '');
        showMessage('已复制到剪贴板');
      } catch {
        showMessage('复制失败');
      }
    });

    actions.appendChild(copyBtn);

    if (confirmingDeleteId === note.id) {
      const confirmGroup = document.createElement('span');
      confirmGroup.className = 'confirm-group';

      const promptSpan = document.createElement('span');
      promptSpan.textContent = '确认删除？';

      const yesBtn = document.createElement('button');
      yesBtn.type = 'button';
      yesBtn.className = 'ant-btn ant-btn-primary ant-btn-sm';
      yesBtn.style.background = '#ff4d4f';
      yesBtn.style.borderColor = '#ff4d4f';
      yesBtn.textContent = '删除';
      yesBtn.addEventListener('click', async () => {
        const res = await window.stickNoteAPI.deleteNote(note.id);
        confirmingDeleteId = null;
        if (res?.ok) {
          showMessage('已删除便签');
          await loadNotes();
        }
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'ant-btn ant-btn-default ant-btn-sm';
      cancelBtn.textContent = '取消';
      cancelBtn.addEventListener('click', () => {
        confirmingDeleteId = null;
        renderNotes();
      });

      confirmGroup.appendChild(promptSpan);
      confirmGroup.appendChild(yesBtn);
      confirmGroup.appendChild(cancelBtn);
      actions.appendChild(confirmGroup);
    } else {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'ant-btn ant-btn-dangerous ant-btn-sm';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => {
        confirmingDeleteId = note.id;
        renderNotes();
      });
      actions.appendChild(delBtn);
    }

    footer.appendChild(meta);
    footer.appendChild(actions);
    card.appendChild(contentEl);
    card.appendChild(footer);
    notesListEl.appendChild(card);
  }
}

async function loadNotes() {
  allNotes = await window.stickNoteAPI.listNotes();
  renderNotes();
}

async function init() {
  const config = await window.stickNoteAPI.getConfig();
  if (config?.shortcut) {
    shortcutTagEl.textContent = config.shortcut;
  }
  updateAutoStartUI(config?.autoStart ?? true);

  await loadNotes();

  window.stickNoteAPI.onNotesUpdated(() => {
    loadNotes();
  });

  window.stickNoteAPI.onShortcutUpdated((nextShortcut) => {
    shortcutTagEl.textContent = nextShortcut;
  });

  searchInput.addEventListener('input', renderNotes);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    renderNotes();
    searchInput.focus();
  });

  autoStartSwitch.addEventListener('click', async () => {
    const next = !autoStartSwitch.classList.contains('is-checked');
    const res = await window.stickNoteAPI.setAutoStart(next);
    if (res?.ok) {
      updateAutoStartUI(res.autoStart);
      showMessage(res.autoStart ? '已开启开机自启动' : '已关闭开机自启动');
    }
  });

  newNoteBtn.addEventListener('click', () => window.stickNoteAPI.createNote());
  shortcutBtn.addEventListener('click', () => window.stickNoteAPI.openSettings());
  editShortcutLink.addEventListener('click', () => window.stickNoteAPI.openSettings());
  openDataBtn.addEventListener('click', () => window.stickNoteAPI.openDataDir());
}

init();
