export interface Paint {
  login: string;
  colors: string[];
  angle: number;
  updatedAt?: number;
}

export function normalizePaint(raw: unknown): Paint | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const login = String(record.login || "").replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_]{1,25}$/.test(login)) return null;
  const colors = (Array.isArray(record.colors) ? record.colors : [])
    .map((color) => String(color))
    .filter((color) => /^#[0-9a-f]{6}$/i.test(color))
    .slice(0, 4);
  if (colors.length < 2) return null;
  const angle = Number(record.angle);
  return {
    login,
    colors,
    angle: Number.isFinite(angle) ? Math.min(360, Math.max(0, angle)) : 90,
    updatedAt: Number(record.updatedAt) || undefined,
  };
}

export function paintGradient(paint: Paint): string {
  return `linear-gradient(${paint.angle}deg, ${paint.colors.join(", ")})`;
}

export function paintStyle(paint: Paint): Record<string, string> {
  return {
    backgroundImage: paintGradient(paint),
    backgroundClip: "text",
    WebkitBackgroundClip: "text",
    color: "transparent",
    WebkitTextFillColor: "transparent",
  };
}
