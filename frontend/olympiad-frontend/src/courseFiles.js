import axios from "axios";
const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const headers = () => ({ Authorization: "Bearer " + localStorage.getItem("token") });
const FILES = API + "/core/courses/files";

export const megabytes = (bytes) => Math.round(bytes / (1024 * 1024));
/** A size such as "420 KB" or "3,2 MB". */
export function fileSize(bytes, lang) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const size = (bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "");
  return `${lang === "sq" ? size.replace(".", ",") : size} MB`;
}

export const uploadLimits = () => axios.get(FILES + "/limits", { headers: headers() }).then((r) => r.data);

export function uploadFile(file, onProgress) {
  const form = new FormData();
  form.append("file", file);
  return axios
    .post(FILES, form, { headers: headers(), onUploadProgress: (e) => e.total && onProgress(Math.round((e.loaded / e.total) * 100)) })
    .then((r) => r.data);
}

/** Forget an uploaded file that was never saved with a material. The server also cleans up by itself. */
export const discardFile = (id) => axios.delete(`${FILES}/${id}`, { headers: headers() }).catch(() => {});

/** Browsers can show these by themselves. */
export const canPreview = (file) => file.type === "application/pdf" || file.type.startsWith("image/");

export async function openFile(file, preview) {
  // The tab must open during the click itself, otherwise the browser blocks it.
  const tab = preview ? window.open("", "_blank") : null;
  try {
    const { data } = await axios.get(file.submission ? API + "/core/courses/submissions/" + file.id + "/document" : `${FILES}/${file.id}`, { headers: headers(), responseType: "blob" });
    const url = URL.createObjectURL(data);
    if (tab) {
      tab.location.replace(url);
    } else {
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      document.body.append(link);
      link.click();
      link.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    tab?.close();
    throw error;
  }
}

/** Items of one kind arranged as subject, then topic. Items without a topic come last. */
export function groupItems(items, label) {
  const collator = new Intl.Collator("sq", { numeric: true, sensitivity: "base" });
  const subjects = new Map();
  for (const item of items) {
    if (!subjects.has(item.subject)) subjects.set(item.subject, new Map());
    const topics = subjects.get(item.subject);
    const key = (item.topic || "").toLocaleLowerCase();
    if (!topics.has(key)) topics.set(key, { topic: item.topic || "", items: [] });
    topics.get(key).items.push(item);
  }
  return [...subjects]
    .map(([subject, topics]) => ({
      subject,
      count: [...topics.values()].reduce((sum, t) => sum + t.items.length, 0),
      topics: [...topics.values()].sort((a, b) => !a.topic - !b.topic || collator.compare(a.topic, b.topic)),
    }))
    .sort((a, b) => collator.compare(label(a.subject), label(b.subject)));
}
