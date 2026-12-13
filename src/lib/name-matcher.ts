export interface MatchCandidate {
  targetName: string;
  score: number;
}

export interface NameMatchResult {
  matchedName: string | null;
  rawCleaned: string;
  method: "alias" | "exact" | "normalized" | "unmatched";
  suggestions: MatchCandidate[];
}

const TITLE_PATTERN =
  /(?:^|[\s,])(?:S\.?\s*I\.?\s*KOM|S\.?\s*KOM|S\.?\s*SOS|S\.?\s*I\.?\s*P|S\.?\s*PD|S\.?\s*H|M\.?\s*H|S\.?\s*E|M\.?\s*M|M\.?\s*KOM|S\.?\s*T|S\.?\s*M|A\.?\s*MD|A\.?\s*P|SH|MH|SE|MM|SM|AMD|AP|SKOM|SSOS|SIP|SPD|MKOM|ST)\.?(?=$|[\s,])/gi;

/**
 * Strips Zoho Forms role/NIP suffixes such as " - STAF UMLOG", " – 19850821 200902 1 004 – Kasubbag ...".
 */
export function stripZohoRoleSuffix(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim();
  const dashIdx = s.search(/\s+[-–—]\s+|\s+[-–—]\s*$/);
  if (dashIdx > 0) {
    s = s.slice(0, dashIdx).trim();
  }
  return s;
}

/**
 * Normalizes a person's name for deterministic comparison (strips titles, commas, periods, and extra spaces).
 */
export function normalizePersonName(input: string): string {
  let s = stripZohoRoleSuffix(input).toUpperCase();
  // Remove everything after the first comma if it looks like degrees, or strip known title tokens repeatedly
  const commaIdx = s.indexOf(",");
  if (commaIdx > 0) {
    const before = s.slice(0, commaIdx).trim();
    const after = s.slice(commaIdx + 1).trim();
    // Keep if 'after' is empty? No, in Indonesian master lists, everything after comma is degree(s)
    if (after.length <= 25 || TITLE_PATTERN.test(after)) {
      s = before;
    }
  }
  // Strip any trailing/embedded degree tokens (e.g. "DAFIDH M SANJANA S.I. Kom")
  let prev = "";
  while (prev !== s) {
    prev = s;
    s = s.replace(TITLE_PATTERN, " ").trim();
  }
  return s.replace(/[^A-Z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function compactAlnum(s: string): string {
  return normalizePersonName(s).replace(/\s+/g, "");
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function similarityScore(a: string, b: string): number {
  const na = normalizePersonName(a);
  const nb = normalizePersonName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ca = na.replace(/\s+/g, "");
  const cb = nb.replace(/\s+/g, "");
  if (ca === cb) return 0.99;

  const dist = levenshtein(ca, cb);
  const maxLen = Math.max(ca.length, cb.length);
  const charSim = 1 - dist / maxLen;

  const tokensA = new Set(na.split(" "));
  const tokensB = new Set(nb.split(" "));
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const tokenSim = (2 * overlap) / (tokensA.size + tokensB.size);

  return Math.max(charSim, 0.55 * charSim + 0.45 * tokenSim);
}

export class NameMatcher {
  private exactUpperMap = new Map<string, string>();
  private normMap = new Map<string, string>();
  private compactMap = new Map<string, string>();
  private aliasMap = new Map<string, string>();
  private masterOrder: string[];

  constructor(masterOrder: string[], aliases: Record<string, string>) {
    this.masterOrder = masterOrder;
    for (const name of masterOrder) {
      this.exactUpperMap.set(name.trim().toUpperCase(), name);
      const norm = normalizePersonName(name);
      if (norm && !this.normMap.has(norm)) {
        this.normMap.set(norm, name);
      }
      const comp = compactAlnum(name);
      if (comp && !this.compactMap.has(comp)) {
        this.compactMap.set(comp, name);
      }
    }

    for (const [aliasKey, target] of Object.entries(aliases)) {
      const targetExact = this.exactUpperMap.get(target.trim().toUpperCase()) ?? target;
      this.aliasMap.set(aliasKey.trim().toUpperCase(), targetExact);
      const aliasNorm = normalizePersonName(aliasKey);
      if (aliasNorm) {
        this.aliasMap.set(aliasNorm, targetExact);
      }
      const aliasCompact = compactAlnum(aliasKey);
      if (aliasCompact) {
        this.aliasMap.set(aliasCompact, targetExact);
      }
    }
  }

  match(rawName: string): NameMatchResult {
    const cleaned = stripZohoRoleSuffix(rawName);
    const upper = cleaned.toUpperCase();
    const norm = normalizePersonName(cleaned);
    const comp = compactAlnum(cleaned);

    // 1. Direct alias lookup
    const aliasTarget =
      this.aliasMap.get(rawName.trim().toUpperCase()) ??
      this.aliasMap.get(upper) ??
      this.aliasMap.get(norm) ??
      this.aliasMap.get(comp);

    if (aliasTarget) {
      return {
        matchedName: aliasTarget,
        rawCleaned: cleaned,
        method: "alias",
        suggestions: [],
      };
    }

    // 2. Exact match
    const exactTarget = this.exactUpperMap.get(upper);
    if (exactTarget) {
      return {
        matchedName: exactTarget,
        rawCleaned: cleaned,
        method: "exact",
        suggestions: [],
      };
    }

    // 3. Normalized / compact match (ignores titles, commas, periods)
    const normTarget = this.normMap.get(norm) ?? this.compactMap.get(comp);
    if (normTarget) {
      return {
        matchedName: normTarget,
        rawCleaned: cleaned,
        method: "normalized",
        suggestions: [],
      };
    }

    // 4. Unmatched — provide ranked fuzzy suggestions
    const suggestions = this.masterOrder
      .map((targetName) => ({
        targetName,
        score: similarityScore(cleaned, targetName),
      }))
      .filter((s) => s.score >= 0.45)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    return {
      matchedName: null,
      rawCleaned: cleaned,
      method: "unmatched",
      suggestions,
    };
  }
}
