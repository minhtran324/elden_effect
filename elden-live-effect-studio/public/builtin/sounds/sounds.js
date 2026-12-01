(() => {
  const panel = document.querySelector('[data-soundboard]');
  if (!panel) return;
  const upload = panel.querySelector('[data-sound-upload]');
  const list = panel.querySelector('[data-sound-list]');
  const empty = panel.querySelector('[data-sound-empty]');
  const status = panel.querySelector('[data-sound-status]');
  const stop = panel.querySelector('[data-sound-stop]');
  const audioCache = new Map();
  const editorRows = new Map();
  let sounds = [];
  let playing;
  let fetchSequence = 0;
  let loaded = false;
  let loadFailed = false;

  function feedback(message, error = false) {
    status.dataset.error = String(error);
    status.textContent = message;
  }

  async function request(url = '/api/sounds', options = {}) {
    const response = await fetch(url, { cache: 'no-store', ...options });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      const hint = response.status === 404 && url === '/api/sounds' ? 'Khởi động lại Studio để nạp bảng âm thanh.' : 'Studio chưa xử lý được yêu cầu.';
      throw new Error(data?.error || hint);
    }
    return data;
  }

  function paintPlayback() {
    stop.disabled = !playing;
    for (const pad of list.querySelectorAll('[data-sound-id]')) {
      pad.dataset.playing = String(pad.dataset.soundId === playing?.id);
    }
  }

  function stopSound() {
    if (!playing) return;
    const audio = playing.audio;
    playing = null;
    audio.pause();
    audio.currentTime = 0;
    paintPlayback();
  }

  function getAudio(id, preload = 'none') {
    if (audioCache.has(id)) return audioCache.get(id);
    const audio = new Audio();
    audio.preload = preload;
    audio.src = '/uploads/audio/' + encodeURIComponent(id) + '.mp3';
    audio.addEventListener('ended', () => {
      if (playing?.audio !== audio) return;
      stopSound();
      if (!upload) feedback('');
    });
    audioCache.set(id, audio);
    return audio;
  }

  async function playSound(sound) {
    stopSound();
    const audio = getAudio(sound.id);
    audio.volume = sound.volume;
    const playback = { audio, id: sound.id };
    playing = playback;
    paintPlayback();
    feedback('Đang phát ' + sound.name);
    try {
      await audio.play();
    } catch (error) {
      if (playing !== playback) return;
      stopSound();
      feedback('Không phát được ' + sound.name + '. Hãy thử lại.', true);
    }
  }

  function renderPads() {
    const focused = document.activeElement?.dataset.soundId;
    const buttons = sounds.map((sound, index) => {
      const pad = document.createElement('button');
      pad.className = 'sound-pad';
      pad.type = 'button';
      pad.dataset.soundId = sound.id;
      pad.setAttribute('aria-label', 'Phát ' + sound.name);
      pad.textContent = sound.name;
      if (index < 9) {
        const key = document.createElement('kbd');
        key.textContent = index + 1;
        key.setAttribute('aria-hidden', 'true');
        pad.setAttribute('aria-keyshortcuts', String(index + 1));
        pad.append(key);
        getAudio(sound.id, 'auto');
      }
      pad.addEventListener('click', () => playSound(sound));
      return pad;
    });
    list.replaceChildren(...buttons);
    if (focused) buttons.find(button => button.dataset.soundId === focused)?.focus({ preventScroll: true });
  }

  async function changeSound(button, action, message) {
    button.disabled = true;
    try {
      await action();
      await refresh();
      feedback(message);
    } catch (error) {
      feedback(error.message, true);
    } finally {
      button.disabled = false;
    }
  }

  function createEditor(sound) {
    const form = document.createElement('form');
    form.className = 'sound-editor';
    form.innerHTML = '<label>Tên nút<input name="label" type="text" maxlength="80" required></label>' +
      '<label><span>Âm lượng <output></output></span><input name="volume" type="range" min="0" max="100" step="1"></label>' +
      '<div class="sound-editor-actions"><button class="sound-button" type="button" data-preview>Nghe thử</button> ' +
      '<button class="sound-button" type="submit">Lưu</button> ' +
      '<button class="sound-button" type="button" data-danger>Xóa</button></div>';
    const name = form.elements.namedItem('label');
    const volume = form.elements.namedItem('volume');
    const output = form.querySelector('output');
    const preview = form.querySelector('[data-preview]');
    const remove = form.querySelector('[data-danger]');
    let saved;
    const update = next => {
      if (!saved || name.value === saved.name) name.value = next.name;
      if (!saved || volume.valueAsNumber === Math.round(saved.volume * 100)) volume.value = Math.round(next.volume * 100);
      output.value = volume.value + '%';
      preview.setAttribute('aria-label', 'Nghe thử ' + next.name);
      remove.setAttribute('aria-label', 'Xóa ' + next.name);
      saved = next;
    };
    volume.addEventListener('input', () => { output.value = volume.value + '%'; });
    preview.addEventListener('click', () => playSound({ id: saved.id, name: name.value || saved.name, volume: volume.valueAsNumber / 100 }));
    const url = '/api/sounds/' + encodeURIComponent(sound.id);
    form.addEventListener('submit', event => {
      event.preventDefault();
      changeSound(form.querySelector('[type=submit]'), async () => {
        const { sound: changed } = await request(url, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.value, volume: volume.valueAsNumber / 100 })
        });
        name.value = changed.name;
        volume.value = Math.round(changed.volume * 100);
        update(changed);
      }, 'Đã lưu hiệu ứng.');
    });
    remove.addEventListener('click', () => {
      if (confirm('Xóa hiệu ứng “' + saved.name + '”?')) changeSound(remove, () => request(url, { method: 'DELETE' }), 'Đã xóa hiệu ứng.');
    });
    update(sound);
    return { form, update };
  }

  function renderEditors(ids) {
    for (const [id, entry] of editorRows) {
      if (ids.has(id)) continue;
      entry.form.remove();
      editorRows.delete(id);
    }
    for (const sound of sounds) {
      const existing = editorRows.get(sound.id);
      if (existing) existing.update(sound);
      else {
        const entry = createEditor(sound);
        editorRows.set(sound.id, entry);
        list.append(entry.form);
      }
    }
  }

  async function refresh() {
    const sequence = ++fetchSequence;
    try {
      const { sounds: next } = await request();
      if (sequence !== fetchSequence) return;
      sounds = next;
      const ids = new Set(sounds.map(sound => sound.id));
      if (playing && !ids.has(playing.id)) stopSound();
      for (const id of audioCache.keys()) if (!ids.has(id)) audioCache.delete(id);
      if (upload) renderEditors(ids);
      else renderPads();
      empty.hidden = sounds.length > 0;
      paintPlayback();
      if ((!loaded || loadFailed) && !playing) feedback('');
      loaded = true;
      loadFailed = false;
    } catch (error) {
      if (sequence !== fetchSequence) return;
      feedback(error.message === 'Failed to fetch' ? 'Mất kết nối với Studio.' : error.message, true);
      loadFailed = true;
    }
  }

  stop.addEventListener('click', () => { stopSound(); feedback(''); });
  if (upload) {
    upload.addEventListener('submit', event => {
      event.preventDefault();
      const data = new FormData(upload);
      const file = data.get('audio');
      if (!file?.size) return feedback('Hãy chọn một tệp âm thanh.', true);
      if (file.size > 25 * 1024 * 1024) return feedback('Tệp âm thanh vượt quá 25 MB.', true);
      if (!String(data.get('name')).trim()) data.set('name', file.name.replace(/\.[^.]+$/, '').slice(0, 80));
      feedback('Đang tải và xử lý âm thanh…');
      changeSound(upload.querySelector('button'), async () => {
        await request('/api/sounds', { method: 'POST', body: data });
        upload.reset();
      }, 'Đã thêm hiệu ứng lên bảng phát.');
    });
  } else {
    document.addEventListener('keydown', event => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === 'Escape') { stopSound(); feedback(''); }
      if (/^[1-9]$/.test(event.key) && sounds[Number(event.key) - 1]) {
        event.preventDefault();
        playSound(sounds[Number(event.key) - 1]);
      }
    });
  }

  const feed = upload ? socket : io();
  feed.on('sounds_updated', refresh);
  feed.on('connect', refresh);
  window.addEventListener('focus', refresh);
  refresh();
})();
