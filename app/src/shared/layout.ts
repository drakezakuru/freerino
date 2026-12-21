const KEY = "freerino.layout.v1";

export interface SavedLayout {
  order: string[];
  sizes: Record<string, number>;
}

export function loadLayout(): SavedLayout | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SavedLayout>;
    if (!Array.isArray(data.order)) return null;
    const order = data.order
      .map((login) => String(login).toLowerCase())
      .filter((login) => /^[a-z0-9_]{1,25}$/.test(login))
      .slice(0, 20);
    if (order.length === 0) return null;
    const sizes: Record<string, number> = {};
    for (const login of order) {
      const value = Number((data.sizes as Record<string, unknown> | undefined)?.[login]);
      sizes[login] = Number.isFinite(value) && value > 0 ? value : 100 / order.length;
    }
    return { order, sizes };
  } catch {
    return null;
  }
}

export function saveLayout(layout: SavedLayout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout));
  } catch {
    // storage disabled; layout stays in memory
  }
}

export function clearLayout(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
