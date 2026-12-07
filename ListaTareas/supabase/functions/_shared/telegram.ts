/**
 * Mensajes del bot de Telegram (TELEGRAM_BOT_TOKEN) en modo HTML.
 * Lo usan telegram-reminders y task-reminders.
 */

export const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';

/** Escapa texto del usuario para el modo HTML de Telegram. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function sendTelegramMessage(chatId: number, text: string): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  const data = await response.json().catch(() => ({}));
  return data.ok ? { ok: true } : { ok: false, error: data.description ?? `HTTP ${response.status}` };
}
