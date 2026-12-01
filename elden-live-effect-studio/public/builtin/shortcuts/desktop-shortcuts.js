for (const panel of document.querySelectorAll('[data-desktop-shortcuts]')) {
  const status = panel.querySelector('[role="status"]');
  panel.addEventListener('click', async event => {
    const button = event.target.closest('[data-shortcut-kind]');
    if (!button || button.disabled) return;
    button.disabled = true;
    status.dataset.error = 'false';
    status.textContent = 'Đang tạo shortcut…';
    try {
      const response = await fetch('/api/desktop-shortcuts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: button.dataset.shortcutKind })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        const message = response.status === 404 ? 'Khởi động lại Studio để nạp chức năng tạo shortcut.' : 'Studio chưa tạo được shortcut.';
        throw new Error(result?.error || message);
      }
      status.textContent = button.dataset.shortcutKind === 'studio' ?
        'Đã tạo LiveEffect Studio trên Desktop.' : 'Đã tạo EldenEffect - Am thanh trên Desktop.';
    } catch (error) {
      status.dataset.error = 'true';
      status.textContent = error.message === 'Failed to fetch' ? 'Mất kết nối với Studio.' : error.message;
    } finally {
      button.disabled = false;
    }
  });
}
