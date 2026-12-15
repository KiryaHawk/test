// One atomic snapshot per tab. Keep the actual calculations: running the optimiser
// again at startup would replace the imported plan and change its calculation ID.
const key = 'ritm:workspace:v1';
export function clearSession() {
  sessionStorage.removeItem(key);
}
export function restoreSession() {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return {};
    const saved = JSON.parse(raw);
    if (
      !saved.x?.departments?.some((d) => d.id === saved.dep) ||
      !saved.original?.data ||
      !Array.isArray(saved.warnings) ||
      typeof saved.date !== 'string' ||
      typeof saved.source !== 'string' ||
      (!saved.dirty && saved.result && saved.result.inputRevision !== saved.x.inputRevision)
    )
      throw Error('Invalid workspace');
    return saved;
  } catch {
    return { error: 'Не удалось прочитать данные вкладки. Откройте исходный файл или сохранённый JSON.' };
  }
}
export function saveSession(snapshot) {
  try {
    sessionStorage.setItem(key, JSON.stringify(snapshot));
    return true;
  } catch {
    // Never resurrect an older file or calculation after a failed write.
    try {
      clearSession();
    } catch {}
    return false;
  }
}
