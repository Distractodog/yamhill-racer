// Share one in-flight import between entry points. A fast import stays invisible.
export function lazy(init) {
  let pending;
  return () => pending ??= (async () => {
    let notice;
    const timer = setTimeout(() => {
      notice = document.createElement('div');
      notice.setAttribute('role', 'status');
      notice.className = 'notice';
      notice.textContent = 'Loading…';
      document.body.append(notice);
    }, 300);
    try { return await init(); }
    catch (error) {
      pending = null;
      console.error(error);
      if (notice) {
        const message = notice;
        message.textContent = 'Could not load. Try again online.';
        setTimeout(() => message.remove(), 3000);
        notice = null;
      }
      throw error;
    } finally { clearTimeout(timer); notice?.remove(); }
  })();
}

export const ignoreLoadError = () => {}; // already reported by lazy()
