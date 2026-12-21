import React from "react";
import { DEFAULT_SETTINGS, type Settings } from "../shared/settings";
import { formatCommands, parseCommands } from "../shared/commands";

function parseList(value: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value.split(/[\n,]+/)) {
    const text = item.trim();
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push(text);
  }
  return out;
}

export function SettingsModal({
  settings,
  onChange,
  onClose,
  onSavePaint,
  paintStatus,
  pluginNames,
  onReloadPlugins,
}: {
  settings: Settings;
  onChange: (next: Settings) => void;
  onClose: () => void;
  onSavePaint?: (colors: string[], angle: number) => void;
  paintStatus?: string;
  pluginNames?: string[];
  onReloadPlugins?: () => void;
}) {
  function patch(part: Partial<Settings>) {
    onChange({ ...settings, ...part });
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal settings-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2>Настройки</h2>
          <button type="button" className="icon-button" onClick={onClose} title="Закрыть">
            ×
          </button>
        </div>

        <div className="settings-grid">
          <label className="setting-row">
            <span className="setting-label">Тема</span>
            <span className="setting-hint">Тёмная или светлая</span>
            <select value={settings.theme} onChange={(e) => patch({ theme: e.target.value as Settings["theme"] })}>
              <option value="dark">Тёмная</option>
              <option value="light">Светлая</option>
            </select>
          </label>

          <label className="setting-column">
            <span className="setting-label">Кастомная JSON-тема</span>
            <span className="setting-hint">
              Переопределяет CSS-переменные: --bg, --panel, --text, --muted, --line, --accent, --chat-bg.
            </span>
            <textarea
              rows={5}
              value={settings.customTheme}
              onChange={(event) => patch({ customTheme: event.target.value })}
              placeholder={'{"--bg":"#0b0d12","--panel":"#121522","--accent":"#ff7ad9"}'}
              spellCheck={false}
            />
          </label>

          <label className="setting-row">
            <span className="setting-label">Набор эмодзи</span>
            <span className="setting-hint">Картинки вместо системного шрифта</span>
            <select value={settings.emojiSet} onChange={(e) => patch({ emojiSet: e.target.value as Settings["emojiSet"] })}>
              <option value="twemoji">Twitter / Twemoji</option>
              <option value="google">Google</option>
              <option value="apple">Apple</option>
              <option value="facebook">Facebook</option>
            </select>
          </label>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Плагины</span>
              <span className="setting-hint">JS-плагины из app/data/plugins; выполняются локально</span>
            </span>
            <input
              type="checkbox"
              checked={settings.pluginsEnabled}
              onChange={(e) => patch({ pluginsEnabled: e.target.checked })}
            />
          </label>

          <div className="setting-row">
            <span>
              <span className="setting-label">Загруженные плагины</span>
              <span className="setting-hint">
                {pluginNames?.length ? pluginNames.join(", ") : "нет"} · API: api.onMessage(fn), api.log()
              </span>
            </span>
            <button type="button" className="ghost" onClick={onReloadPlugins}>
              Reload
            </button>
          </div>

          <label className="setting-column">
            <span className="setting-label">Twitch Client ID</span>
            <span className="setting-hint">
              Для входа через Twitch (PKCE). Redirect URI: http://localhost:3124/auth/callback
            </span>
            <input
              className="setting-input"
              value={settings.clientId}
              onChange={(e) => patch({ clientId: e.target.value.trim() })}
              placeholder="client_id из Twitch Developer Console"
            />
          </label>

          <label className="setting-column">
            <span className="setting-label">Community backend</span>
            <span className="setting-hint">Свой сервер paints/shared bans, например http://localhost:3125</span>
            <input
              className="setting-input"
              value={settings.communityUrl}
              onChange={(e) => patch({ communityUrl: e.target.value.trim() })}
              placeholder="http://localhost:3125"
            />
          </label>

          <div className="setting-column">
            <span className="setting-label">Мой paint</span>
            <span className="setting-hint">Градиент ника, 2–4 цвета. Нужен вход и запущенный community backend.</span>
            <div className="paint-editor">
              {[0, 1, 2, 3].map((index) => (
                <input
                  key={index}
                  type="color"
                  value={settings.paintColors[index] ?? settings.paintColors[1] ?? "#8b5cf6"}
                  onChange={(e) => {
                    const colors = [0, 1, 2, 3].map(
                      (slot) => settings.paintColors[slot] ?? settings.paintColors[1] ?? "#8b5cf6",
                    );
                    colors[index] = e.target.value;
                    patch({ paintColors: colors.slice(0, Math.max(2, index + 1)) });
                  }}
                  aria-label={`Цвет paint ${index + 1}`}
                />
              ))}
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={settings.paintAngle}
                onChange={(e) => patch({ paintAngle: Number(e.target.value) })}
                aria-label="Угол градиента"
              />
              <button type="button" className="ghost" onClick={() => onSavePaint?.(settings.paintColors, settings.paintAngle)}>
                Опубликовать
              </button>
            </div>
            {paintStatus && <span className="setting-hint">{paintStatus}</span>}
          </div>

          <label className="setting-row">
            <span className="setting-label">Размер шрифта</span>
            <span className="setting-hint">Сообщения и интерфейс чата</span>
            <span className="range-row">
              <input
                type="range"
                min={12}
                max={20}
                step={1}
                value={settings.fontSize}
                onChange={(e) => patch({ fontSize: Number(e.target.value) })}
              />
              <span className="range-value">{settings.fontSize}px</span>
            </span>
          </label>

          <label className="setting-row">
            <span className="setting-label">Размер эмоутов</span>
            <span className="setting-hint">Масштаб картинок</span>
            <span className="range-row">
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.05}
                value={settings.emoteScale}
                onChange={(e) => patch({ emoteScale: Number(e.target.value) })}
              />
              <span className="range-value">{Math.round(settings.emoteScale * 100)}%</span>
            </span>
          </label>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Время сообщений</span>
              <span className="setting-hint">Показывать отметки времени</span>
            </span>
            <input
              type="checkbox"
              checked={settings.showTimestamps}
              onChange={(e) => patch({ showTimestamps: e.target.checked })}
            />
          </label>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Бейджи</span>
              <span className="setting-hint">Показывать значки у ников</span>
            </span>
            <input
              type="checkbox"
              checked={settings.showBadges}
              onChange={(e) => patch({ showBadges: e.target.checked })}
            />
          </label>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Компактно</span>
              <span className="setting-hint">Меньше отступов между сообщениями</span>
            </span>
            <input
              type="checkbox"
              checked={settings.compact}
              onChange={(e) => patch({ compact: e.target.checked })}
            />
          </label>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Удалённые сообщения</span>
              <span className="setting-hint">Показывать зачёркнутыми, а не скрывать</span>
            </span>
            <input
              type="checkbox"
              checked={settings.showDeleted}
              onChange={(e) => patch({ showDeleted: e.target.checked })}
            />
          </label>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Уведомления об упоминаниях</span>
              <span className="setting-hint">Системное уведомление при хайлайте</span>
            </span>
            <input
              type="checkbox"
              checked={settings.notifyMentions}
              onChange={(e) => patch({ notifyMentions: e.target.checked })}
            />
          </label>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Звук хайлайта</span>
              <span className="setting-hint">Короткий сигнал при упоминании</span>
            </span>
            <input
              type="checkbox"
              checked={settings.notifySound}
              onChange={(e) => patch({ notifySound: e.target.checked })}
            />
          </label>

          <div className="setting-row setting-check">
            <span>
              <span className="setting-label">Разрешение на уведомления</span>
              <span className="setting-hint">Браузер спросит доступ один раз</span>
            </span>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                if ("Notification" in window) void Notification.requestPermission();
              }}
            >
              Запросить
            </button>
          </div>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Упоминания меня</span>
              <span className="setting-hint">Подсвечивать сообщения с моим ником</span>
            </span>
            <input
              type="checkbox"
              checked={settings.highlightOwnMentions}
              onChange={(e) => patch({ highlightOwnMentions: e.target.checked })}
            />
          </label>

          <label className="setting-column">
            <span className="setting-label">Слова для подсветки</span>
            <span className="setting-hint">По одному на строку или через запятую. Регистр не важен.</span>
            <textarea
              rows={3}
              value={settings.highlightWords.join("\n")}
              onChange={(e) => patch({ highlightWords: parseList(e.target.value) })}
              placeholder="например, розыгрыш, !drop, catJAM"
            />
          </label>

          <label className="setting-column">
            <span className="setting-label">Скрывать фразы</span>
            <span className="setting-hint">Сообщения с этими фразами не показываются.</span>
            <textarea
              rows={3}
              value={settings.hidePhrases.join("\n")}
              onChange={(e) => patch({ hidePhrases: parseList(e.target.value) })}
              placeholder="например, !commands, спам"
            />
          </label>

          <label className="setting-row setting-check">
            <span>
              <span className="setting-label">Local AutoMod</span>
              <span className="setting-hint">Задерживать сообщения с плохими словами до approve/deny</span>
            </span>
            <input
              type="checkbox"
              checked={settings.autoModEnabled}
              onChange={(e) => patch({ autoModEnabled: e.target.checked })}
            />
          </label>

          <label className="setting-column">
            <span className="setting-label">Слова AutoMod</span>
            <span className="setting-hint">По одному на строку или через запятую; регистр не важен.</span>
            <textarea
              rows={3}
              value={settings.autoModWords.join("\n")}
              onChange={(e) => patch({ autoModWords: parseList(e.target.value) })}
              placeholder="например, scam, free nitro"
            />
          </label>

          <label className="setting-column">
            <span className="setting-label">Streamlink</span>
            <span className="setting-hint">
              Путь к streamlink, качество и внешний плеер. Кнопка ▶ в хедере канала.
            </span>
            <div className="streamlink-fields">
              <input
                className="setting-input"
                value={settings.streamlinkPath}
                onChange={(e) => patch({ streamlinkPath: e.target.value })}
                placeholder="streamlink"
                aria-label="Путь к streamlink"
              />
              <input
                className="setting-input"
                value={settings.streamlinkQuality}
                onChange={(e) => patch({ streamlinkQuality: e.target.value })}
                placeholder="best"
                aria-label="Качество streamlink"
              />
              <input
                className="setting-input"
                value={settings.streamlinkPlayer}
                onChange={(e) => patch({ streamlinkPlayer: e.target.value })}
                placeholder="mpv (необязательно)"
                aria-label="Плеер streamlink"
              />
            </div>
          </label>

          <label className="setting-column">
            <span className="setting-label">Игнорировать пользователей</span>
            <span className="setting-hint">Логины через строку или запятую; без @.</span>
            <textarea
              rows={3}
              value={settings.ignoreUsers.join("\n")}
              onChange={(e) =>
                patch({ ignoreUsers: parseList(e.target.value).map((name) => name.replace(/^@/, "").toLowerCase()) })
              }
              placeholder="например, nightbot, streamelements"
            />
          </label>

          <label className="setting-column">
            <span className="setting-label">Кастомные команды</span>
            <span className="setting-hint">
              По одной на строку: триггер=текст. Плейсхолдеры: {"{channel.name}"}, {"{channel.id}"}, {"{my.name}"},
              {"{input.text}"}, {"{1}"}, {"{1+}"}.
            </span>
            <textarea
              rows={5}
              value={formatCommands(settings.commands)}
              onChange={(e) => patch({ commands: parseCommands(e.target.value) })}
              placeholder={"!hello=Привет, {channel.name}!\n!id=Канал {channel.id}, я {my.name}"}
            />
          </label>
        </div>

        <div className="settings-foot">
          <button type="button" className="ghost" onClick={() => onChange(DEFAULT_SETTINGS)}>
            Сбросить
          </button>
          <button type="button" onClick={onClose}>
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}
