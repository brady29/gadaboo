/**
 * Voice and photo input (feature 15): the parts of the mic button and the message forms that don't need a browser.
 */

/** Held this long or more, letting go sends the clip; a shorter press is a tap that starts recording. */
export const HOLD_MS = 400;

/** What letting go of the mic button does after holding it for `heldMs`. */
export function releaseAction(heldMs: number): "send" | "keep" {
  return heldMs >= HOLD_MS ? "send" : "keep";
}

/** The agent question as a form: the words, the chat it goes in, and photos and PDFs or a voice clip. */
export function questionForm(message: string, attachment: { chatId?: string; files?: File[]; clip?: { blob: Blob; name: string } | null }): FormData {
  const form = new FormData();
  if (message.trim()) form.set("message", message.trim());
  if (attachment.chatId) form.set("chatId", attachment.chatId);
  if (attachment.clip) form.set("audio", attachment.clip.blob, attachment.clip.name);
  for (const file of attachment.files ?? []) form.append("file", file, file.name);
  return form;
}
