import type { CommitData } from "./git-client.js";

/** Strips non-alphanumeric characters and lowercases a name for fuzzy matching.
 *  NFKD normalization + diacritic removal ensures that accented variants
 *  ("Magalhães" vs "Magalhaes") produce identical slugs.
 */
export function personSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Common suffixes that developers append to their GitHub logins when the
 * "bare" username is already taken.  Only these suffixes are stripped during
 * Phase 3 slug-based identity merge.
 */
export const COMMON_LOGIN_SUFFIXES = new Set([
  "dev", "js", "ts", "go", "py", "io", "app", "web", "api",
  "sts", "eng", "tech", "2", "3", "123", "code", "hq",
  "sr", "jr", "pro", "labs", "x", "studio", "works",
]);

export interface AuthorIdentity {
  canonicalUsername: string;
  aliases: string[];
  emails: string[];
  githubLogins: string[];
  firstCommitDate: string;
  lastCommitDate: string;
}

export interface AuthorIdentityMap {
  [canonicalUsername: string]: AuthorIdentity;
}

export interface LinkedData {
  commitToPR: Record<string, number>;
  prToIssue: Record<string, number>;
  commitToRelease: Record<string, string>;
  authorToUsername: Record<string, string>;
  authorIdentityMap: AuthorIdentityMap;
}

function normalizeEmail(email: string | undefined): string | null {
  if (!email) return null;
  return email.toLowerCase().trim();
}

function normalizeAuthor(name: string): string {
  return name.trim();
}

export function buildAuthorIdentityMap(
  commits: CommitData[],
  prs: any[],
): AuthorIdentityMap {
  const emailToKey = new Map<string, string>();     // email -> canonicalUsername (lowered)
  const aliasToKey = new Map<string, string>();     // author_name (lowered) -> canonicalUsername
  const loginToKey = new Map<string, string>();     // github_login (lowered) -> canonicalUsername
  const identities = new Map<string, AuthorIdentity>();

  function getOrCreateIdentity(key: string): AuthorIdentity {
    let identity = identities.get(key);
    if (!identity) {
      identity = {
        canonicalUsername: key,
        aliases: [],
        emails: [],
        githubLogins: [],
        firstCommitDate: "",
        lastCommitDate: "",
      };
      identities.set(key, identity);
    }
    return identity;
  }

  // Phase 1: Process commits
  for (const c of commits) {
    const email = normalizeEmail(c.email);
    const author = normalizeAuthor(c.author);
    const authorLower = author.toLowerCase();
    const date = c.date;

    let key: string | null = null;

    // Try to find existing identity by email
    if (email && emailToKey.has(email)) {
      key = emailToKey.get(email)!;
    }

    // Try to find existing identity by author name
    if (!key && aliasToKey.has(authorLower)) {
      key = aliasToKey.get(authorLower)!;
    }

    // Create new identity
    if (!key) {
      key = authorLower;
      const identity = getOrCreateIdentity(key);
      identity.canonicalUsername = author;
    }

    const identity = getOrCreateIdentity(key);

    // Add alias
    if (!identity.aliases.includes(author)) {
      identity.aliases.push(author);
    }
    aliasToKey.set(authorLower, key);

    // Add email
    if (email && !identity.emails.includes(email)) {
      identity.emails.push(email);
      emailToKey.set(email, key);
    }

    // Track date range
    if (!identity.firstCommitDate || date < identity.firstCommitDate) {
      identity.firstCommitDate = date;
    }
    if (!identity.lastCommitDate || date > identity.lastCommitDate) {
      identity.lastCommitDate = date;
    }
  }

  // Phase 2: Link PR authors to identities via author_name matching
  // (many GitHub usernames also appear as git author names)
  for (const pr of prs ?? []) {
    const login = normalizeAuthor(String(pr.author ?? ""));
    if (!login || login === "unknown") continue;
    const loginLower = login.toLowerCase();

    if (loginToKey.has(loginLower)) {
      const key = loginToKey.get(loginLower)!;
      const identity = getOrCreateIdentity(key);
      if (!identity.githubLogins.includes(login)) {
        identity.githubLogins.push(login);
      }
      continue;
    }

    // Try to link via alias match (e.g., "alice-dev" might be an author_name too)
    if (aliasToKey.has(loginLower)) {
      const key = aliasToKey.get(loginLower)!;
      const identity = getOrCreateIdentity(key);
      if (!identity.githubLogins.includes(login)) {
        identity.githubLogins.push(login);
      }
      loginToKey.set(loginLower, key);
      continue;
    }

    // No match found — create new identity for this GitHub login
    const identity = getOrCreateIdentity(loginLower);
    identity.canonicalUsername = login;
    identity.githubLogins.push(login);
    identity.aliases.push(login);
    aliasToKey.set(loginLower, loginLower);
    loginToKey.set(loginLower, loginLower);
  }

  // Phase 3: Slug-based and name-expansion merge.
  //
  // After Phases 1–2 we may still have identities that belong to the same
  // person but were kept separate because e-mails and author names didn't
  // align (common with GitHub UI merge commits, misconfigured git user.name,
  // or short-vs-full-name variants).
  //
  // Two strategies are used.  In both strategies we only merge when:
  //   - exactly ONE candidate match is found (unambiguous)
  //   - at least one identity has githubLogins (ground-truth link to GitHub)
  //
  // Strategy A — Slug match:
  //   Strip COMMON_LOGIN_SUFFIXES from the login-bearing identity's slug
  //   and compare against the other identity's slug.  Handles decorated
  //   logins like "williamalmeidadev" whose bare name is "William Almeida".
  //
  // Strategy B — Name expansion (short-form → full-name):
  //   If identity X shares its first-name token with identity Y, the
  //   source's non-first-name tokens are all short abbreviations (≤ 3 chars)
  //   such as initials, and Y has more tokens than X, it is likely a
  //   short-form expansion (ex: "Elisabete-MO" vs "Elisabete Martins de Oliveira").
  //
  // Merge target: always the identity with commits (or the one with
  // githubLogins if both have commits).  Aliases, emails, githubLogins,
  // and date ranges are absorbed; the absorbed identity is removed.

  const PORTUGUESE_STOP_WORDS = new Set(["de", "da", "do", "dos", "das", "e"]);

  function tokenizeIdentity(name: string): string[] {
    return name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((t) => t.length >= 2 && !PORTUGUESE_STOP_WORDS.has(t));
  }

  function mergeIdentities(
    sourceKey: string,
    sourceIdentity: AuthorIdentity,
    targetKey: string,
  ): void {
    const targetIdentity = identities.get(targetKey)!;

    for (const email of sourceIdentity.emails) {
      if (!targetIdentity.emails.includes(email)) {
        targetIdentity.emails.push(email);
        emailToKey.set(email, targetKey);
      }
    }
    for (const login of sourceIdentity.githubLogins) {
      if (!targetIdentity.githubLogins.includes(login)) {
        targetIdentity.githubLogins.push(login);
        loginToKey.set(login.toLowerCase(), targetKey);
      }
    }
    for (const alias of sourceIdentity.aliases) {
      if (!targetIdentity.aliases.includes(alias)) {
        targetIdentity.aliases.push(alias);
        aliasToKey.set(alias.toLowerCase(), targetKey);
      }
    }
    if (
      sourceIdentity.firstCommitDate &&
      (!targetIdentity.firstCommitDate || sourceIdentity.firstCommitDate < targetIdentity.firstCommitDate)
    ) {
      targetIdentity.firstCommitDate = sourceIdentity.firstCommitDate;
    }
    if (
      sourceIdentity.lastCommitDate &&
      (!targetIdentity.lastCommitDate || sourceIdentity.lastCommitDate > targetIdentity.lastCommitDate)
    ) {
      targetIdentity.lastCommitDate = sourceIdentity.lastCommitDate;
    }

    identities.delete(sourceKey);
  }

  // Collect entries to process (may shrink as we merge).
  const allKeys = [...identities.keys()];
  const processed = new Set<string>();

  for (const sourceKey of allKeys) {
    if (!identities.has(sourceKey) || processed.has(sourceKey)) continue;
    const sourceIdentity = identities.get(sourceKey)!;
    if (sourceIdentity.githubLogins.length === 0) continue;
    processed.add(sourceKey);

    const sourceSlug = personSlug(sourceIdentity.canonicalUsername);
    const sourceTokens = tokenizeIdentity(sourceIdentity.canonicalUsername);
    const sourceFirstName = sourceTokens[0] ?? "";
    const sourceNonFirst = sourceTokens.slice(1);

    // Build candidate slugs (original + suffix-stripped) for Strategy A.
    const candidateSlugs = new Set<string>([sourceSlug]);
    for (const suffix of COMMON_LOGIN_SUFFIXES) {
      if (sourceSlug.endsWith(suffix) && sourceSlug.length > suffix.length) {
        candidateSlugs.add(sourceSlug.slice(0, sourceSlug.length - suffix.length));
      }
    }

    const slugMatches: string[] = [];
    const nameExpansionMatches: string[] = [];

    for (const [otherKey, otherIdentity] of identities) {
      if (otherKey === sourceKey || processed.has(otherKey)) continue;

      const otherSlug = personSlug(otherIdentity.canonicalUsername);

      // Strategy A: slug matches any candidate.
      if (candidateSlugs.has(otherSlug)) {
        slugMatches.push(otherKey);
      }

      // Strategy B: name expansion.
      const otherTokens = tokenizeIdentity(otherIdentity.canonicalUsername);
      const otherFirstName = otherTokens[0] ?? "";

      if (
        sourceFirstName.length >= 3 &&
        sourceFirstName === otherFirstName &&
        otherTokens.length > sourceTokens.length &&
        sourceNonFirst.every((t) => t.length <= 3)
      ) {
        nameExpansionMatches.push(otherKey);
      }
    }

    // Prefer slug match (more precise); fall back to name expansion.
    if (slugMatches.length === 1) {
      mergeIdentities(sourceKey, sourceIdentity, slugMatches[0]);
      processed.add(slugMatches[0]);
    } else if (slugMatches.length > 1) {
      // All candidates share the same slug as the source → they are the same
      // person under different accent/spacing conventions (e.g. "Magalhaes"
      // vs "Magalhães").  Merge all into the first candidate, then merge the
      // source into the result.  If the candidates have *different* slugs from
      // one another the ambiguity is real and we skip the merge.
      const allSameSlug = slugMatches.every(
        (k) =>
          identities.has(k) &&
          personSlug(identities.get(k)!.canonicalUsername) === sourceSlug,
      );
      if (allSameSlug) {
        const [primaryKey, ...restKeys] = slugMatches;
        for (const rk of restKeys) {
          if (identities.has(rk)) {
            mergeIdentities(rk, identities.get(rk)!, primaryKey);
            processed.add(rk);
          }
        }
        mergeIdentities(sourceKey, sourceIdentity, primaryKey);
        processed.add(primaryKey);
      }
    } else if (slugMatches.length === 0 && nameExpansionMatches.length === 1) {
      mergeIdentities(sourceKey, sourceIdentity, nameExpansionMatches[0]);
      processed.add(nameExpansionMatches[0]);
    }
  }

  // Build the result map keyed by canonicalUsername (original casing)
  const result: AuthorIdentityMap = {};
  for (const [, identity] of identities) {
    result[identity.canonicalUsername] = identity;
  }
  return result;
}

export function resolveCanonicalUsername(
  identifier: string,
  email: string | undefined,
  authorIdentityMap: AuthorIdentityMap,
): string {
  const lower = identifier.toLowerCase().trim();

  // Direct match on canonicalUsername
  for (const [, identity] of Object.entries(authorIdentityMap)) {
    if (identity.canonicalUsername.toLowerCase() === lower) return identity.canonicalUsername;
  }

  // Match on alias
  for (const [, identity] of Object.entries(authorIdentityMap)) {
    for (const alias of identity.aliases) {
      if (alias.toLowerCase() === lower) return identity.canonicalUsername;
    }
  }

  // Match on GitHub login
  for (const [, identity] of Object.entries(authorIdentityMap)) {
    for (const login of identity.githubLogins) {
      if (login.toLowerCase() === lower) return identity.canonicalUsername;
    }
  }

  // Match on email
  if (email) {
    const emailLower = email.toLowerCase().trim();
    for (const [, identity] of Object.entries(authorIdentityMap)) {
      for (const e of identity.emails) {
        if (e === emailLower) return identity.canonicalUsername;
      }
    }
  }

  // Fallback: return the identifier itself
  return identifier;
}

export function linkData(
  _commits: CommitData[],
  _prs: any[],
  _issues: any[],
): LinkedData {
  const linked: LinkedData = {
    commitToPR: {},
    prToIssue: {},
    commitToRelease: {},
    authorToUsername: {},
    authorIdentityMap: {},
  };

  // Map merge commits to PRs
  for (const pr of _prs ?? []) {
    for (const sha of pr.commits ?? []) {
      linked.commitToPR[sha] = pr.number;
    }
    // "Merge pull request #N from branch"
    const mergeMsg = `pull request #${pr.number}`;

    // Map PR to issue (they share numbers on GitHub)
    linked.prToIssue[String(pr.number)] = pr.number;
  }

  // Map authors by email
  for (const c of _commits ?? []) {
    if (c.email && !linked.authorToUsername[c.email]) {
      linked.authorToUsername[c.email] = c.author;
    }
  }

  // Build author identity map
  linked.authorIdentityMap = buildAuthorIdentityMap(_commits ?? [], _prs ?? []);

  return linked;
}
