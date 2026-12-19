(() => {
  const byId = id => document.getElementById(id);
  const enabled = byId('bubbleEnabled');
  const placement = byId('bubblePlacement');
  const size = byId('bubbleSize');
  const list = byId('bubbleEditorList');
  const add = byId('bubbleAdd');
  const save = byId('bubbleSave');
  const revert = byId('bubbleRevert');
  const reset = byId('bubbleReset');
  const status = byId('bubbleStatus');
  const modal = byId('bubbleGiftPicker');
  const search = byId('bubbleGiftSearch');
  const results = byId('bubbleGiftResults');
  const more = byId('bubbleGiftMore');
  const refresh = byId('bubbleGiftRefresh');
  const view = GiftBubbles.createView(byId('giftBubblesPreview'));
  const socket = io();
  const testPlayer = new Audio();
  const testDeltas = new Map();
  let liveTotals = new Map();
  let snapshot;
  let draft;
  let editSession;
  let editRevision;
  let dirty = false;
  let busy = false;
  let catalog;
  let selection;
  let limit = 48;

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function button(text, action, className = 'btn btn-sm') {
    const control = node('button', className, text);
    control.type = 'button';
    control.addEventListener('click', action);
    return control;
  }

  function label(text, control, className = 'bubble-editor-label') {
    const group = node('label', className);
    group.append(text, control);
    return group;
  }

  function message(text, error = false) {
    status.textContent = text;
    status.dataset.error = String(error);
  }

  function syncControls() {
    const editable = Boolean(draft) && !busy;
    enabled.disabled = placement.disabled = size.disabled = !editable;
    add.disabled = !editable || draft.bubbles.length >= 12;
    save.disabled = !editable || !dirty || !socket.connected;
    reset.disabled = !editable || !socket.connected;
    revert.hidden = !dirty;
    revert.disabled = busy || !snapshot;
    list.inert = !editable;
  }

  function totalsForPreview() {
    return draft.bubbles.map(bubble => {
      const saved = snapshot.config.bubbles.find(saved => saved.id === bubble.id);
      const sameCounter = saved?.mode === bubble.mode &&
        (bubble.mode === 'beat' || saved.rules[0]?.giftId === bubble.rules[0]?.giftId);
      return [bubble.id, (sameCounter ? liveTotals.get(bubble.id) || 0 : 0) + (testDeltas.get(bubble.id) || 0)];
    });
  }

  function updatePreview() {
    view.render({ ...draft, enabled: true }, new Map(totalsForPreview()));
  }

  function changed() {
    dirty = true;
    updatePreview();
    syncControls();
    message('Có thay đổi chưa lưu.');
  }

  function useSnapshot() {
    draft = structuredClone(snapshot.config);
    editSession = snapshot.sessionId;
    editRevision = snapshot.revision;
    dirty = false;
    testDeltas.clear();
    renderEditor();
  }

  async function request(url, options) {
    const response = await fetch(url, options);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Không kết nối được với Studio.');
    return body;
  }

  function receiveSnapshot(state) {
    snapshot = state;
    liveTotals = new Map(state.totals);
    if (!dirty && (editSession !== state.sessionId || editRevision !== state.revision)) {
      useSnapshot();
      if (!busy) message(state.config.bubbles.length ? '' : 'Thêm bong bóng để chọn quà và nhập lời yêu cầu.');
    } else if (draft) {
      view.applyTotals(totalsForPreview());
    }
  }

  function normalizeSearch(text) {
    return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
  }

  function renderCatalog() {
    if (!selection || !catalog) return;
    const query = normalizeSearch(search.value);
    const gifts = catalog.filter(gift => gift.search.includes(query));
    const used = new Set(selection.bubble.mode === 'beat'
      ? selection.bubble.rules.filter(rule => rule !== selection.rule).map(rule => rule.giftId)
      : []);
    const visible = gifts.slice(0, limit).map(gift => {
      const control = button('', () => {
        const { bubble, rule, trigger } = selection;
        const ruleIndex = bubble.rules.findIndex(rule => rule.giftId === gift.id);
        if (bubble.mode === 'count' && ruleIndex > 0) {
          [bubble.rules[0], bubble.rules[ruleIndex]] = [bubble.rules[ruleIndex], bubble.rules[0]];
          bubble.rules = bubble.rules.filter(rule => rule.giftId);
        } else {
          Object.assign(rule, { giftId: gift.id, name: gift.name, iconUrl: gift.iconUrl, icon: gift.icon });
        }
        testDeltas.delete(bubble.id);
        modal.close();
        changed();
        renderEditor();
        list.querySelectorAll(`[data-bubble-id="${bubble.id}"] .bubble-gift-choice`)[trigger]?.focus();
      }, 'bubble-picker-gift');
      control.disabled = used.has(gift.id);
      control.append(GiftBubbles.icon(gift), node('span', '', gift.name), node('small', '', `${gift.coins} xu`));
      return control;
    });
    results.replaceChildren(...(visible.length ? visible : [node('p', '', 'Chưa tìm thấy món quà phù hợp.')]));
    more.hidden = gifts.length <= limit;
  }

  async function fetchCatalog(force = false) {
    if (catalog && !force) { renderCatalog(); return; }
    refresh.disabled = true;
    more.hidden = true;
    results.replaceChildren(node('p', '', 'Đang tải danh mục quà…'));
    try {
      const data = await request(force ? '/api/tiktok/refresh-gifts' : '/api/tiktok/gifts', force ? { method: 'POST' } : undefined);
      catalog = data.gifts.map(gift => {
        const id = String(gift.id);
        return { ...gift, id, search: normalizeSearch(`${gift.name} ${id}`) };
      });
      renderCatalog();
    } catch {
      if (catalog) renderCatalog();
      else results.replaceChildren(node('p', '', 'Chưa tải được danh mục. Bấm Làm mới danh mục để thử lại.'));
    } finally {
      refresh.disabled = false;
    }
  }

  function chooseGift(bubble, rule) {
    selection = { bubble, rule, trigger: bubble.rules.indexOf(rule) };
    search.value = '';
    limit = 48;
    modal.showModal();
    search.focus();
    if (!refresh.disabled) fetchCatalog();
  }

  function checkDelta(input, value) {
    const valid = Number.isInteger(value) && value !== 0 && Math.abs(value) <= 999;
    input.setCustomValidity(valid ? '' : 'Nhập số beat từ −999 đến +999 và khác 0.');
    return valid;
  }

  function previewGift(bubble, rule, deltaInput) {
    if (deltaInput && !checkDelta(deltaInput, rule.delta)) { deltaInput.reportValidity(); return; }
    const delta = bubble.mode === 'beat' ? rule.delta : 1;
    testDeltas.set(bubble.id, (testDeltas.get(bubble.id) || 0) + delta);
    view.applyTotals(totalsForPreview(), true);
    message(`Đã thử ${rule.name} trong bản xem trước.`);
    if (rule.sound) {
      testPlayer.src = rule.sound;
      testPlayer.play().catch(() => message('Chưa phát được âm thanh thử.', true));
    }
  }

  async function upload(rule, file) {
    if (!file) return;
    busy = true;
    syncControls();
    message('Đang tách âm thanh từ tệp…');
    try {
      const body = new FormData();
      body.append('media', file);
      const data = await request('/api/jar/bubbles/audio', { method: 'POST', body });
      rule.sound = data.sound;
      changed();
      message('Đã lấy âm thanh. Bấm Thử quà để nghe hoặc Lưu lên OBS.');
    } catch (error) {
      message(error.message, true);
    } finally {
      busy = false;
      renderEditor();
    }
  }

  function emptyRule() { return { giftId: '', name: '', delta: 1, sound: '' }; }

  function ruleEditor(bubble, rule) {
    const row = node('div', 'bubble-editor-rule');
    const ruleMain = node('div', 'bubble-editor-rule-main');
    const select = button('', () => chooseGift(bubble, rule), 'btn btn-sm bubble-gift-choice');
    select.append(GiftBubbles.icon(rule), node('span', 'bubble-gift-name', rule.name || 'Chọn quà TikTok'));
    ruleMain.append(select);
    let delta;
    if (bubble.mode === 'beat') {
      delta = node('input', 'bubble-editor-delta');
      delta.type = 'number';
      delta.min = -999;
      delta.max = 999;
      delta.step = 1;
      delta.value = rule.delta ?? '';
      delta.addEventListener('input', () => {
        rule.delta = Number.isFinite(delta.valueAsNumber) ? delta.valueAsNumber : null;
        checkDelta(delta, rule.delta);
        changed();
      });
      ruleMain.append(label('Beat mỗi quà', delta, 'bubble-editor-label bubble-editor-delta'));
    }
    const actions = node('div', 'bubble-editor-rule-actions');
    const file = node('input', 'bubble-audio-file');
    file.type = 'file';
    file.accept = '.mp3,.wav,.ogg,.opus,.flac,.m4a,.aac,.mp4,.mov,.m4v,.webm,.mkv';
    file.addEventListener('change', () => upload(rule, file.files[0]));
    actions.append(label(rule.sound ? 'Đổi âm thanh' : 'Thêm âm thanh hoặc video', file, 'btn btn-sm'));
    if (rule.sound) actions.append(button('Bỏ âm thanh', () => {
      rule.sound = '';
      changed();
      renderEditor();
    }));
    const test = button('Thử quà', () => previewGift(bubble, rule, delta));
    test.disabled = !rule.giftId;
    actions.append(test);
    if (bubble.mode === 'beat' && bubble.rules.length > 1) {
      actions.append(button('Bỏ quà', () => {
        bubble.rules = bubble.rules.filter(entry => entry !== rule);
        testDeltas.delete(bubble.id);
        changed();
        renderEditor();
      }));
    }
    row.append(ruleMain, actions);
    return row;
  }

  function bubbleEditor(bubble, index) {
    const card = node('fieldset', 'bubble-editor-card');
    card.dataset.bubbleId = bubble.id;
    const legend = node('legend', '', bubble.text || `Bong bóng ${index + 1}`);
    const body = node('div', 'bubble-editor-card-body');
    const mode = node('input');
    mode.type = 'checkbox';
    mode.checked = bubble.mode === 'beat';
    mode.addEventListener('change', () => {
      bubble.mode = mode.checked ? 'beat' : 'count';
      if (!mode.checked) {
        bubble.rules = bubble.rules.filter((rule, index) => index === 0 || rule.giftId);
        const previous = snapshot.config.bubbles.find(saved => saved.id === bubble.id);
        for (const rule of bubble.rules) {
          if (!Number.isInteger(rule.delta) || !rule.delta || Math.abs(rule.delta) > 999) {
            rule.delta = previous?.rules.find(saved => saved.giftId === rule.giftId)?.delta ?? 1;
          }
        }
      }
      testDeltas.delete(bubble.id);
      changed();
      renderEditor();
      list.querySelector(`[data-bubble-id="${bubble.id}"] input[type="checkbox"]`)?.focus();
    });
    body.append(label('Bật beat khi nhận quà', mode, 'bubble-editor-toggle'));
    const details = node('div', 'bubble-editor-details');
    const text = node('input');
    text.type = 'text';
    text.maxLength = 100;
    text.placeholder = 'Ví dụ: Dance 1 beat';
    text.value = bubble.text;
    text.addEventListener('input', () => {
      bubble.text = text.value;
      legend.textContent = bubble.text || `Bong bóng ${index + 1}`;
      changed();
    });
    const color = node('input');
    color.type = 'color';
    color.value = bubble.color;
    color.addEventListener('input', () => { bubble.color = color.value; changed(); });
    details.append(label('Lời yêu cầu', text), label('Màu chữ', color));
    body.append(details);
    const beat = bubble.mode === 'beat';
    const hint = beat ? 'Nhập số dương để cộng, số âm để trừ.' : 'Mỗi món nhận được cộng 1 vào bộ đếm trên ảnh quà.';
    body.append(node('p', 'bubble-editor-caption', hint));
    if (!beat && bubble.rules.length > 1) {
      body.append(node('p', 'bubble-editor-caption', 'Chế độ đếm chỉ dùng món đầu tiên. Bật beat để chỉnh các món còn lại.'));
    }
    body.append(...(beat ? bubble.rules : bubble.rules.slice(0, 1)).map(rule => ruleEditor(bubble, rule)));
    const actions = node('div', 'bubble-editor-actions');
    if (beat) {
      const addRule = button('Thêm món cộng hoặc trừ', () => {
        bubble.rules.push(emptyRule());
        changed();
        renderEditor();
        chooseGift(bubble, bubble.rules.at(-1));
      });
      addRule.disabled = bubble.rules.length >= 8;
      actions.append(addRule);
    }
    actions.append(button('Xóa bong bóng', () => {
      draft.bubbles = draft.bubbles.filter(entry => entry !== bubble);
      testDeltas.delete(bubble.id);
      changed();
      renderEditor();
    }));
    body.append(actions);
    card.append(legend, body);
    return card;
  }

  function renderEditor() {
    enabled.checked = draft.enabled;
    placement.value = draft.placement;
    size.value = draft.size;
    list.replaceChildren(...draft.bubbles.map(bubbleEditor));
    updatePreview();
    syncControls();
  }

  enabled.addEventListener('change', () => { draft.enabled = enabled.checked; changed(); });
  placement.addEventListener('change', () => { draft.placement = placement.value; changed(); });
  size.addEventListener('change', () => { draft.size = size.value; changed(); });
  add.addEventListener('click', () => {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');
    const bubble = { id, text: '', color: '#fff2f8', mode: 'count', rules: [emptyRule()] };
    draft.bubbles.push(bubble);
    changed();
    renderEditor();
    list.querySelector(`[data-bubble-id="${id}"] input[type="text"]`)?.focus();
  });
  more.addEventListener('click', () => { limit += 48; renderCatalog(); });
  refresh.addEventListener('click', () => fetchCatalog(true));
  search.addEventListener('input', () => { limit = 48; renderCatalog(); });
  revert.addEventListener('click', () => { useSnapshot(); message('Đã tải lại cấu hình đang dùng trên OBS.'); });

  save.addEventListener('click', async () => {
    for (const [index, bubble] of draft.bubbles.entries()) {
      if (bubble.mode === 'beat' && !bubble.text.trim()) return message(`Nhập lời yêu cầu cho bong bóng ${index + 1}.`, true);
      if (bubble.rules.some(rule => !rule.giftId)) return message(`Chọn quà hoặc bỏ dòng trống ở bong bóng ${index + 1}.`, true);
      if (bubble.rules.some(rule => !Number.isInteger(rule.delta) || !rule.delta || Math.abs(rule.delta) > 999)) {
        return message(`Nhập số beat từ −999 đến +999 và khác 0 ở bong bóng ${index + 1}.`, true);
      }
    }
    busy = true;
    syncControls();
    try {
      const state = await request('/api/jar/bubbles', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: draft, sessionId: editSession, revision: editRevision })
      });
      if (snapshot.sessionId === state.sessionId && snapshot.revision < state.revision) receiveSnapshot(state);
      useSnapshot();
      message('Đã lưu. Bong bóng dùng chung link OBS của hũ.');
    } catch (error) {
      message(error.message, true);
    } finally {
      busy = false;
      syncControls();
    }
  });

  reset.addEventListener('click', async () => {
    busy = true;
    syncControls();
    try {
      await request('/api/jar/bubbles/reset', { method: 'POST' });
      testDeltas.clear();
      view.applyTotals(totalsForPreview());
      message('Đã đặt lại bộ đếm bong bóng.');
    } catch (error) {
      message(error.message, true);
    } finally {
      busy = false;
      syncControls();
    }
  });

  GiftBubbles.watch(socket, receiveSnapshot, update => {
    if (!draft || snapshot.revision !== update.revision) return;
    for (const [id, total] of update.totals) liveTotals.set(id, total);
    view.applyTotals(totalsForPreview(), true);
  });
  socket.on('disconnect', () => { syncControls(); message('Mất kết nối với Studio. Đang kết nối lại…', true); });
  socket.on('connect', () => {
    syncControls();
    if (dirty) message('Có thay đổi chưa lưu.');
    else if (draft) message('');
  });

  if (new URLSearchParams(location.search).get('tab') === 'bubbles') switchSidebarTab('bubbles');
})();
