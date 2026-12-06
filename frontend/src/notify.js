const KEY = "dayflow-notified";
export const supported = () => "Notification" in window;
export const permission = () => (supported() ? Notification.permission : "unsupported");
export const ask = () => (supported() ? Notification.requestPermission() : Promise.resolve("unsupported"));
export const push = (title, body) => {
  if (permission() === "granted") new Notification(title, { body });
};
export const wasNotified = (k) => {
  try { return (JSON.parse(localStorage.getItem(KEY)) || []).includes(k); } catch { return false; }
};
export const markNotified = (k) => {
  try {
    const l = JSON.parse(localStorage.getItem(KEY)) || [];
    localStorage.setItem(KEY, JSON.stringify([...l.slice(-200), k]));
  } catch { /* stockage indisponible */ }
};
