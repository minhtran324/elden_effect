(() => {
  const formatNumber = new Intl.NumberFormat('vi-VN');

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function icon(gift) {
    const frame = element('span', 'gift-bubble-icon');
    const fallback = element('span', '', gift?.icon || '🎁');
    fallback.setAttribute('aria-hidden', 'true');
    frame.append(fallback);
    if (gift?.iconUrl && /^https?:\/\//i.test(gift.iconUrl)) {
      const image = element('img');
      image.alt = '';
      image.addEventListener('load', () => { fallback.hidden = true; image.hidden = false; });
      image.addEventListener('error', () => { image.hidden = true; fallback.hidden = false; });
      image.hidden = true;
      image.src = gift.iconUrl;
      frame.append(image);
    }
    return frame;
  }

  function signed(number) {
    if (!number) return '0';
    return `${number < 0 ? '−' : '+'}${formatNumber.format(Math.abs(number))}`;
  }

  function createView(root) {
    const cards = new Map();
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

    function applyTotals(totals, animate = false) {
      for (const [id, total] of totals) {
        const card = cards.get(id);
        if (!card) continue;
        card.counter.textContent = card.beat ? signed(total) : formatNumber.format(total);
        card.counter.dataset.negative = String(total < 0);
        if (animate && card.total !== total && !reducedMotion.matches) {
          card.pulse?.cancel();
          card.pulse = card.body.animate([
            { filter: 'brightness(1)' }, { filter: 'brightness(1.26)', offset: 0.27 }, { filter: 'brightness(1)' }
          ], { duration: 560, easing: 'ease-out' });
          card.tick?.cancel();
          card.tick = card.counter.animate([
            { scale: 1 }, { scale: 1.2, offset: 0.28 }, { scale: 1 }
          ], { duration: 370, easing: 'ease-out' });
        }
        card.total = total;
      }
    }

    function render(config, totals = new Map()) {
      root.dataset.placement = config.placement;
      root.dataset.size = config.size;
      root.hidden = !config.enabled || !config.bubbles.length;
      root.replaceChildren();
      cards.clear();
      if (root.hidden) return;

      const list = document.createDocumentFragment();
      for (const bubble of config.bubbles) {
        const beat = bubble.mode === 'beat';
        const card = element('article', `gift-bubble ${beat ? 'gift-bubble-beat' : 'gift-bubble-count'}`);
        card.style.setProperty('--gift-bubble-text', bubble.color);
        const body = element('div', 'gift-bubble-body');
        const counter = element('span', 'gift-bubble-counter');
        counter.setAttribute('aria-label', beat ? 'Tổng số beat' : 'Số quà đã nhận');
        if (beat) {
          const title = element('div', 'gift-bubble-title', bubble.text || 'Nhập yêu cầu');
          title.append(counter);
          const rules = element('div', 'gift-bubble-rules');
          for (const rule of bubble.rules) {
            const chip = element('span', 'gift-bubble-rule');
            chip.title = rule.name || 'Chọn quà';
            chip.dataset.negative = String(rule.delta < 0);
            chip.append(icon(rule), element('strong', '', signed(rule.delta || 0)));
            rules.append(chip);
          }
          body.append(title, rules);
        } else {
          const gift = bubble.rules[0];
          const slot = element('div', 'gift-bubble-gift');
          slot.title = gift?.name || 'Chọn quà';
          slot.append(icon(gift), counter);
          body.append(slot, element('div', 'gift-bubble-title', bubble.text || gift?.name || 'Chọn quà'));
        }
        card.append(body);
        list.append(card);
        cards.set(bubble.id, { beat, counter, body });
      }
      root.append(list);
      applyTotals(config.bubbles.map(bubble => [bubble.id, totals.get(bubble.id) || 0]));
    }

    return { render, applyTotals };
  }

  function createSoundQueue() {
    const player = new Audio();
    const pending = [];
    let playing = false;
    let waitingForGesture = false;
    let generation = 0;

    function next() {
      if (playing || waitingForGesture || !pending.length) return;
      playing = true;
      const sound = pending.shift();
      const attempt = ++generation;
      player.src = sound;
      player.play().catch(error => {
        if (attempt !== generation) return;
        playing = false;
        if (error.name === 'NotAllowedError') {
          waitingForGesture = true;
          pending.unshift(sound);
        } else {
          next();
        }
      });
    }

    function finish() {
      playing = false;
      next();
    }

    player.addEventListener('ended', finish);
    window.addEventListener('pointerdown', () => {
      waitingForGesture = false;
      next();
    });

    return {
      play(sounds) {
        pending.push(...sounds);
        if (pending.length > 12) pending.splice(0, pending.length - 12);
        next();
      },
      stop() {
        generation++;
        pending.length = 0;
        player.pause();
        player.removeAttribute('src');
        player.load();
        playing = false;
        waitingForGesture = false;
      }
    };
  }

  function watch(socket, snapshot, update) {
    const subscribe = () => socket.emit('gift_bubbles_watch');
    socket.on('gift_bubbles_state', snapshot);
    socket.on('gift_bubbles_update', update);
    socket.on('connect', subscribe);
    if (socket.connected) subscribe();
  }

  function mountOverlay(root, socket, preview) {
    const view = createView(root);
    const audio = preview ? null : createSoundQueue();
    let revision;
    let sessionId;
    socket.on('disconnect', () => audio?.stop());
    watch(socket, snapshot => {
      if (sessionId !== snapshot.sessionId || revision !== snapshot.revision || !snapshot.config.enabled) audio?.stop();
      sessionId = snapshot.sessionId;
      revision = snapshot.revision;
      view.render(snapshot.config, new Map(snapshot.totals));
    }, update => {
      if (revision !== update.revision) return;
      view.applyTotals(update.totals, true);
      if (update.sounds.length) audio?.play(update.sounds);
    });
  }

  window.GiftBubbles = { createView, mountOverlay, icon, watch };
})();
