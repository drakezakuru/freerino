const DEFAULT_APP = "http://localhost:3124";
const input = document.getElementById("appUrl");
const clientInput = document.getElementById("clientId");
const dockInput = document.getElementById("dockChat");
const nativeInput = document.getElementById("nativeHost");
const status = document.getElementById("status");

chrome.storage.sync.get(
  { appUrl: DEFAULT_APP, clientId: "", dockChat: false, nativeHost: false },
  (value) => {
    input.value = String(value?.appUrl || DEFAULT_APP);
    clientInput.value = String(value?.clientId || "");
    dockInput.checked = value?.dockChat === true;
    nativeInput.checked = value?.nativeHost === true;
  },
);

document.getElementById("save").addEventListener("click", () => {
  let value = input.value.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) throw new Error("bad protocol");
    value = url.origin + url.pathname.replace(/\/+$/, "");
  } catch {
    status.textContent = "Некорректный URL";
    return;
  }
  chrome.storage.sync.set(
    {
      appUrl: value,
      clientId: clientInput.value.trim(),
      dockChat: dockInput.checked,
      nativeHost: nativeInput.checked,
    },
    () => {
      input.value = value;
      status.textContent = "Сохранено";
      setTimeout(() => { status.textContent = ""; }, 2000);
    },
  );
});
