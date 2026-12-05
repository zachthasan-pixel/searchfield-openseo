export const $ = (id) => document.getElementById(id);
export function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function say(message) {
  $("sc-state").textContent = message;
}
export function element(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
export function action(text, handle) {
  const el = element("button", text);
  el.type = "button";
  el.className = "btn plain compact";
  el.onclick = handle;
  return el;
}
