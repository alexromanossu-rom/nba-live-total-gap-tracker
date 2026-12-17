const teams = {
  "Atlanta Hawks": ["atlanta hawks", "hawks"],
  "Boston Celtics": ["boston celtics", "celtics"],
  "Brooklyn Nets": ["brooklyn nets", "nets"],
  "Charlotte Hornets": ["charlotte hornets", "hornets"],
  "Chicago Bulls": ["chicago bulls", "bulls"],
  "Cleveland Cavaliers": ["cleveland cavaliers", "cavaliers", "cavs"],
  "Dallas Mavericks": ["dallas mavericks", "mavericks", "mavs"],
  "Denver Nuggets": ["denver nuggets", "nuggets"],
  "Detroit Pistons": ["detroit pistons", "pistons"],
  "Golden State Warriors": ["golden state warriors", "warriors"],
  "Houston Rockets": ["houston rockets", "rockets"],
  "Indiana Pacers": ["indiana pacers", "pacers"],
  "Los Angeles Clippers": ["los angeles clippers", "la clippers", "clippers"],
  "Los Angeles Lakers": ["los angeles lakers", "la lakers", "lakers"],
  "Memphis Grizzlies": ["memphis grizzlies", "grizzlies"],
  "Miami Heat": ["miami heat", "heat"],
  "Milwaukee Bucks": ["milwaukee bucks", "bucks"],
  "Minnesota Timberwolves": ["minnesota timberwolves", "timberwolves", "wolves"],
  "New Orleans Pelicans": ["new orleans pelicans", "pelicans"],
  "New York Knicks": ["new york knicks", "knicks"],
  "Oklahoma City Thunder": ["oklahoma city thunder", "thunder"],
  "Orlando Magic": ["orlando magic", "magic"],
  "Philadelphia 76ers": ["philadelphia 76ers", "76ers", "sixers"],
  "Phoenix Suns": ["phoenix suns", "suns"],
  "Portland Trail Blazers": ["portland trail blazers", "trail blazers", "blazers"],
  "Sacramento Kings": ["sacramento kings", "kings"],
  "San Antonio Spurs": ["san antonio spurs", "spurs"],
  "Toronto Raptors": ["toronto raptors", "raptors"],
  "Utah Jazz": ["utah jazz", "jazz"],
  "Washington Wizards": ["washington wizards", "wizards"]
};

const aliases = Object.entries(teams).flatMap(([name, values]) =>
  values.map((value) => [value, name])
).sort((a, b) => b[0].length - a[0].length);

export function extractTeams(text) {
  const normalized = String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ");
  const found = new Set();
  for (const [alias, name] of aliases) {
    if (new RegExp(`\\b${escapeRegExp(alias)}\\b`, "i").test(normalized)) {
      found.add(name);
    }
  }
  return found.size === 2 ? [...found].sort() : null;
}

export function gameKey(text) {
  const teamsFound = extractTeams(text);
  return teamsFound ? teamsFound.join("|") : null;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
