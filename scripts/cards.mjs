// Draws the activity card in the README, once for light and once for dark mode.
// The card is a plain SVG kept in this repo, so it doesn't depend on another website.
// Run: GITHUB_TOKEN=... node scripts/cards.mjs
import { mkdir, writeFile } from "node:fs/promises";

const USER = "himelpaul";
// Notebooks store their output, so their size says little about the code in them.
const SKIP = new Set(["Jupyter Notebook"]);

const query = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes { languages(first: 20) { edges { size node { name color } } } }
    }
  }
}`;

async function load() {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${process.env.GITHUB_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(JSON.stringify(body.errors ?? body));
  return body.data.user;
}

export function summarise(user) {
  const calendar = user.contributionsCollection.contributionCalendar;
  const days = calendar.weeks.flatMap((w) => w.contributionDays);

  let longest = 0;
  let run = 0;
  for (const d of days) {
    run = d.contributionCount > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  // Today still counts as open until it is over.
  const past = days.at(-1)?.contributionCount === 0 ? days.slice(0, -1) : days;
  let current = 0;
  for (let i = past.length - 1; i >= 0 && past[i].contributionCount > 0; i--) current++;

  const sizes = new Map();
  for (const repo of user.repositories.nodes)
    for (const { size, node } of repo.languages.edges) {
      if (SKIP.has(node.name)) continue;
      const lang = sizes.get(node.name) ?? { name: node.name, color: node.color ?? "#8b949e", size: 0 };
      lang.size += size;
      sizes.set(node.name, lang);
    }
  const all = [...sizes.values()].sort((a, b) => b.size - a.size);
  const total = all.reduce((sum, l) => sum + l.size, 0) || 1;
  const languages = all.slice(0, 6).map((l) => ({ ...l, share: l.size / total }));

  return {
    stats: [
      [calendar.totalContributions, "contributions this past year"],
      [current, current === 1 ? "day current streak" : "days current streak"],
      [longest, longest === 1 ? "day longest streak" : "days longest streak"],
      [user.repositories.totalCount, "public projects"],
    ],
    languages,
  };
}

const themes = {
  light: { bg: "#ffffff", line: "#d1d9e0", text: "#1f2328", soft: "#59636e", track: "#eff2f5" },
  dark: { bg: "#0d1117", line: "#3d444d", text: "#f0f6fc", soft: "#9198a1", track: "#212830" },
};
const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function draw({ stats, languages }, t) {
  const W = 800, H = 210, P = 32, inner = W - P * 2;
  const col = inner / stats.length;
  const numbers = stats.map(([n, label], i) => `
  <text x="${P + col * i}" y="66" font-size="32" font-weight="600" fill="${t.text}">${esc(n)}</text>
  <text x="${P + col * i}" y="90" font-size="13" fill="${t.soft}">${esc(label)}</text>`).join("");

  let x = P;
  const bar = languages.map((l) => {
    const w = l.share * inner;
    const part = `<rect x="${x.toFixed(1)}" y="122" width="${w.toFixed(1)}" height="10" fill="${esc(l.color)}"/>`;
    x += w;
    return part;
  }).join("");
  const step = inner / 6;
  const legend = languages.map((l, i) => `
  <circle cx="${P + step * i + 5}" cy="160" r="5" fill="${esc(l.color)}"/>
  <text x="${P + step * i + 16}" y="164.5" font-size="13" font-weight="600" fill="${t.text}">${esc(l.name)}</text>
  <text x="${P + step * i + 16}" y="182" font-size="12" fill="${t.soft}">${(l.share * 100).toFixed(1)}%</text>`).join("");

  const label = `Himel Paul on GitHub: ${stats.map((s) => s.join(" ")).join(", ")}. Most used languages: ${languages.map((l) => l.name).join(", ")}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" font-family="${FONT}">
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="${t.bg}" stroke="${t.line}"/>${numbers}
  <clipPath id="b"><rect x="${P}" y="122" width="${inner}" height="10" rx="5"/></clipPath>
  <g clip-path="url(#b)"><rect x="${P}" y="122" width="${inner}" height="10" fill="${t.track}"/>${bar}</g>${legend}
</svg>
`;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const data = summarise(await load());
  await mkdir("cards", { recursive: true });
  for (const [name, theme] of Object.entries(themes))
    await writeFile(`cards/activity-${name}.svg`, draw(data, theme));
  console.log(JSON.stringify(data));
}
export { themes };
