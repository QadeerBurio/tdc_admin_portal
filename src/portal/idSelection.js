// Admin user lists: pick rows and copy their ids in the form feature flags take ("ids:id1,id2,...").
// Pure helpers, so the list screen stays small and the formatting has one place.

// "ids:a,b,c" from a list of ids (duplicates and empty values dropped, order kept)
export function formatIds(ids) {
  const seen = new Set();
  const out = [];
  for (const raw of ids || []) {
    const id = String(raw || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return `ids:${out.join(",")}`;
}

// the universities present in a student list, for the filter: [{ value, label, count }], by name
export const NO_UNIVERSITY = "__none__";
const normalized = (value) => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

function countedOptions(users, keyOf, labelOf, emptyKey, emptyLabel) {
  const counts = new Map();
  for (const user of users || []) {
    const value = keyOf(user);
    const entry = counts.get(value) || { value, label: value === emptyKey ? emptyLabel : labelOf(user), count: 0 };
    entry.count += 1;
    counts.set(value, entry);
  }
  return [...counts.values()].sort((a, b) => Number(a.value === emptyKey) - Number(b.value === emptyKey) || a.label.localeCompare(b.label));
}

function universityKey(user) {
  const id = user?.university?._id || user?.university?.id;
  const name = normalized(user?.universityName);
  return id ? String(id) : name ? `name:${name}` : NO_UNIVERSITY;
}

const directoryName = (value) => normalized(String(value || "").normalize("NFKD").replace(/\p{M}/gu, "")
  .replace(/&/g, " and ").replace(/[^a-zA-Z0-9]+/g, " "));

export function directoryUniversityResolver(directory) {
  const byId = new Map();
  const byName = new Map();
  for (const university of directory) {
    if (!university.id) continue;
    byId.set(String(university.id), university);
    for (const name of [university.name, ...(university.aliases || [])]) {
      const key = directoryName(name);
      if (!key) continue;
      if (!byName.has(key)) byName.set(key, university);
      else if (byName.get(key)?.id !== university.id) byName.set(key, null);
    }
  }
  return (user) => {
    const current = user.university;
    const match = byId.get(String(current?._id || current?.id || current || ""))
      || byName.get(directoryName(user.universityName || current?.name));
    return match ? { ...user, university: { _id: match.id, name: match.name } } : user;
  };
}

export function universityOptions(users, directory = []) {
  const options = countedOptions(users, universityKey, (u) => (u.university?.name || u.universityName || "unnamed university").trim(), NO_UNIVERSITY, "no university");
  if (!directory.length) return options;
  const counts = new Map(options.map((o) => [o.value, o.count]));
  return [
    ...directory.filter((u) => u.id).map((u) => ({ value: String(u.id), label: u.name, count: counts.get(String(u.id)) || 0 })),
    ...options.filter((o) => o.value === NO_UNIVERSITY || o.value.startsWith("name:")),
  ];
}

export function matchesUniversity(user, filter) {
  return !filter || filter === "all" || universityKey(user) === filter;
}

const NO_CITY = "__none__";
const cityKey = (user) => {
  const city = normalized(user?.city);
  return city ? `city:${city}` : NO_CITY;
};

export function cityOptions(users) {
  return countedOptions(users, cityKey, (u) => u.city.trim().replace(/\s+/g, " "), NO_CITY, "No city set");
}

export function matchesCity(user, filter) {
  return !filter || filter === "all" || cityKey(user) === filter;
}

// copy text; falls back to a hidden textarea where the async clipboard API isn't available
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}
