import { describe, it, expect } from "vitest";
import { linkData, buildAuthorIdentityMap, personSlug, COMMON_LOGIN_SUFFIXES } from "../linker.js";

const makeCommit = (author: string, email: string, date = "2024-01-01") => ({
  sha: `sha-${author}`,
  author,
  email,
  date,
  message: "",
  filesChanged: 0,
  insertions: 0,
  deletions: 0,
  fileList: [] as string[],
});

describe("linkData", () => {
  it("maps PR commits to PR numbers", () => {
    const result = linkData(
      [],
      [{ number: 42, commits: ["abc123", "def456"] }],
      [],
    );
    expect(result.commitToPR).toEqual({ abc123: 42, def456: 42 });
  });

  it("maps PR numbers to issues", () => {
    const result = linkData([], [{ number: 7, commits: [] }], []);
    expect(result.prToIssue).toEqual({ "7": 7 });
  });

  it("maps commit author emails to usernames", () => {
    const result = linkData(
      [
        { sha: "x", author: "alice", email: "alice@test.com", date: "", message: "", filesChanged: 0, insertions: 0, deletions: 0, fileList: [] },
        { sha: "y", author: "bob", email: "bob@test.com", date: "", message: "", filesChanged: 0, insertions: 0, deletions: 0, fileList: [] },
      ],
      [],
      [],
    );
    expect(result.authorToUsername).toEqual({
      "alice@test.com": "alice",
      "bob@test.com": "bob",
    });
  });

  it("does not overwrite existing email mapping", () => {
    const result = linkData(
      [
        { sha: "x", author: "alice", email: "same@test.com", date: "", message: "", filesChanged: 0, insertions: 0, deletions: 0, fileList: [] },
        { sha: "y", author: "eve", email: "same@test.com", date: "", message: "", filesChanged: 0, insertions: 0, deletions: 0, fileList: [] },
      ],
      [],
      [],
    );
    expect(result.authorToUsername["same@test.com"]).toBe("alice");
  });

  it("handles empty inputs", () => {
    const result = linkData([], [], []);
    expect(result).toEqual({
      commitToPR: {},
      prToIssue: {},
      commitToRelease: {},
      authorToUsername: {},
      authorIdentityMap: {},
    });
  });
});

describe("personSlug", () => {
  it("lowercases and strips non-alphanumeric characters", () => {
    expect(personSlug("William Almeida")).toBe("williamalmeida");
    expect(personSlug("alice-dev")).toBe("alicedev");
    expect(personSlug("Bob_2")).toBe("bob2");
  });

  it("handles empty string", () => {
    expect(personSlug("")).toBe("");
  });

  it("normalizes diacritics so accented and unaccented variants match", () => {
    expect(personSlug("Magalhães")).toBe(personSlug("Magalhaes"));
    expect(personSlug("Amanda Magalhães")).toBe(personSlug("Amanda Magalhaes"));
    expect(personSlug("João")).toBe(personSlug("Joao"));
  });
});

describe("COMMON_LOGIN_SUFFIXES", () => {
  it("contains expected suffixes", () => {
    expect(COMMON_LOGIN_SUFFIXES.has("dev")).toBe(true);
    expect(COMMON_LOGIN_SUFFIXES.has("js")).toBe(true);
    expect(COMMON_LOGIN_SUFFIXES.has("2")).toBe(true);
  });
});

describe("buildAuthorIdentityMap – Phase 3 merge", () => {
  // ── Strategy A: Slug-based merge ──────────────────────────────────────

  it("merges a decorated login into a matching git-author identity (both have commits)", () => {
    // Git author: "William Almeida", PR author: "williamalmeidadev"
    // Both have their own commits (different emails) → Phase 1 keeps them separate.
    // Phase 3 Strategy A: strip "dev" → "williamalmeida" = slug("William Almeida") → merge.
    const commits = [
      makeCommit("William Almeida", "william@example.com"),
      makeCommit("williamalmeidadev", "williamdev@example.com"),
    ];
    const prs = [{ author: "williamalmeidadev" }];

    const map = buildAuthorIdentityMap(commits, prs);

    expect(Object.keys(map)).toHaveLength(1);
    const identity = Object.values(map)[0];
    expect(identity.githubLogins).toContain("williamalmeidadev");
    // canonical username is whichever identity was kept as target
    expect(["William Almeida", "williamalmeidadev"]).toContain(identity.canonicalUsername);
  });

  it("does NOT merge when the stripped slug is ambiguous (two git-author candidates)", () => {
    // Login: "caroldev" → slug "caroldev", strip "dev" → also "carol"
    // candidateSlugs = {"caroldev", "carol"}
    // Author "Carol" → slug "carol" → matches ✓
    // Author "Carol Dev" → slug "caroldev" → matches ✓
    // Two matches → ambiguous → no merge; login-only identity survives
    const commits = [
      makeCommit("Carol", "carol@example.com"),
      makeCommit("Carol Dev", "caroldev@example.com"),
    ];
    const prs = [{ author: "caroldev" }];

    const map = buildAuthorIdentityMap(commits, prs);

    expect(Object.keys(map)).toHaveLength(3);
    const loginOnly = Object.values(map).find((id) => id.firstCommitDate === "");
    expect(loginOnly).toBeDefined();
    expect(loginOnly!.canonicalUsername).toBe("caroldev");
  });

  it("does NOT merge when the login slug matches nothing after suffix stripping", () => {
    const commits = [makeCommit("Bob Johnson", "bob@example.com")];
    const prs = [{ author: "carol123" }];

    const map = buildAuthorIdentityMap(commits, prs);

    // "carol" (after stripping "123") does not match "bobjohnson"
    expect(Object.keys(map)).toHaveLength(2);
    const loginIdentity = Object.values(map).find((id) => id.firstCommitDate === "");
    expect(loginIdentity).toBeDefined();
    expect(loginIdentity!.canonicalUsername).toBe("carol123");
  });

  it("handles exact slug match (no suffix stripping needed)", () => {
    const commits = [makeCommit("alice", "alice@example.com")];
    const prs = [{ author: "alice" }];

    // Phase 2 links via aliasToKey, Phase 3 has nothing extra to merge.
    const map = buildAuthorIdentityMap(commits, prs);
    expect(Object.keys(map)).toHaveLength(1);
    expect(Object.values(map)[0].githubLogins).toContain("alice");
  });

  it("merges login with known suffix into git-author identity", () => {
    const commits = [makeCommit("Fernanda Lima", "flima@example.com")];
    const prs = [{ author: "fernandalimaje" }];
    // "fernandalimaje" → strip nothing for "je" (not in set) → no match
    const mapNoMatch = buildAuthorIdentityMap(commits, prs);
    expect(Object.keys(mapNoMatch)).toHaveLength(2);

    // But "fernandalima" + "ts" should merge
    const commits2 = [makeCommit("Fernanda Lima", "flima@example.com")];
    const prs2 = [{ author: "fernandalimats" }];
    // "fernandalimats" → strip "ts" → "fernandalima" matches "Fernanda Lima" slug
    const mapMatch = buildAuthorIdentityMap(commits2, prs2);
    expect(Object.keys(mapMatch)).toHaveLength(1);
    expect(Object.values(mapMatch)[0].githubLogins).toContain("fernandalimats");
  });

  it("PR author with same name as git author merges via slug match when emails differ", () => {
    // "analima" commits, "Ana Lima" also commits (different emails).
    // PR author "analima" links via aliasToKey in Phase 2.
    // Phase 3: slug("analima") = "analima" = slug("Ana Lima") → merge.
    const commits = [
      makeCommit("Ana Lima", "ana1@example.com"),
      makeCommit("analima", "analima@example.com"),
    ];
    const prs = [{ author: "analima" }];

    const map = buildAuthorIdentityMap(commits, prs);

    // Phase 3 merges them because their slugs are identical.
    expect(Object.keys(map)).toHaveLength(1);
    expect(Object.values(map)[0].githubLogins).toContain("analima");
  });

  // ── Strategy B: Name expansion (short-form → full-name) ──────────────

  it("merges short-form name into full-name via name expansion", () => {
    // "Elisabete-MO" tokens: ["elisabete", "mo"] (2)
    // "Elisabete Martins de Oliveira" tokens: ["elisabete", "martins", "oliveira"] (3, "de" filtered)
    // First name "elisabete" shared, target has more tokens, "mo" ≤ 3 chars → merge.
    const commits = [
      makeCommit("Elisabete-MO", "eli-short@example.com"),
      makeCommit("Elisabete Martins de Oliveira", "eli-full@example.com"),
    ];
    const prs = [{ author: "Elisabete-MO" }];

    const map = buildAuthorIdentityMap(commits, prs);

    expect(Object.keys(map)).toHaveLength(1);
    expect(Object.values(map)[0].githubLogins).toContain("Elisabete-MO");
  });

  it("does NOT merge via name expansion when first names differ", () => {
    // Different first names → no match despite one having more tokens.
    const commits = [
      makeCommit("Maria-SR", "maria@example.com"),
      makeCommit("Ana Beatriz Silva", "ana@example.com"),
    ];
    const prs = [{ author: "Maria-SR" }];

    const map = buildAuthorIdentityMap(commits, prs);

    expect(Object.keys(map)).toHaveLength(2);
  });

  it("does NOT merge via name expansion when source has the same number of tokens as target", () => {
    // Both have 2 tokens → no expansion direction, so no merge.
    const commits = [
      makeCommit("Ana SO", "ana1@example.com"),
      makeCommit("Ana Souza", "ana2@example.com"),
    ];
    const prs = [{ author: "Ana SO" }];

    // "Ana SO" tokens: ["ana", "so"] | "Ana Souza" tokens: ["ana", "souza"]
    // Same token count → name expansion doesn't trigger.
    const map = buildAuthorIdentityMap(commits, prs);

    expect(Object.keys(map)).toHaveLength(2);
  });

  it("does NOT merge via name expansion when source has a non-short non-first token", () => {
    // "Ana Lopes" → tokens: ["ana", "lopes"] → "lopes" is 5 chars (> 3) → not abbreviation.
    // Target "Ana Lopes Silva" has more tokens, but source has a non-short non-first token
    // that doesn't appear in the target's tokens → no merge.
    const commits = [
      makeCommit("Ana Lopes", "ana1@example.com"),
      makeCommit("Ana Rodrigues Silva", "ana2@example.com"),
    ];
    const prs = [{ author: "Ana Lopes" }];

    // "Ana Lopes" tokens: ["ana", "lopes"] → "lopes" not in target tokens {"ana", "rodrigues", "silva"}
    // AND "lopes" length 5 > 3 → not an abbreviation.
    // Strategy B requires all source non-first tokens ≤ 3 chars. Fails → no merge.
    const map = buildAuthorIdentityMap(commits, prs);

    expect(Object.keys(map)).toHaveLength(2);
  });

  it("merges identities and absorbs githubLogins, aliases, emails, and date ranges", () => {
    const commits = [
      makeCommit("Alice", "alice1@example.com", "2024-06-01"),
      makeCommit("alice-dev", "alice2@example.com", "2024-03-15"),
    ];
    const prs = [{ author: "alice-dev" }];

    const map = buildAuthorIdentityMap(commits, prs);

    expect(Object.keys(map)).toHaveLength(1);
    const merged = Object.values(map)[0];
    expect(merged.githubLogins).toContain("alice-dev");
    expect(merged.emails).toContain("alice1@example.com");
    expect(merged.emails).toContain("alice2@example.com");
    expect(merged.aliases).toContain("Alice");
    expect(merged.aliases).toContain("alice-dev");
    expect(merged.firstCommitDate).toBe("2024-03-15");
    expect(merged.lastCommitDate).toBe("2024-06-01");
  });

  it("merges accented and unaccented variants of the same name (Phase 3 slug merge)", () => {
    // Simulates: "Amanda Magalhaes" commits via git (no accent in git config),
    // "Amanda Magalhães" merge commits authored by GitHub (accent in display name).
    // PR author "Amanda Magalhaes" → linked to the git identity without accent.
    // Phase 3 must unify the two git identities.
    const commits = [
      makeCommit("Amanda Magalhaes", "amanda@example.com", "2024-03-01"),
      makeCommit("Amanda Magalhães", "amanda@example.com", "2024-04-01"), // same email → Phase 1 unifies by email
    ];
    const prs = [{ author: "Amanda Magalhaes" }];

    // With same email, Phase 1 already unifies → just one identity.
    const map = buildAuthorIdentityMap(commits, prs);
    expect(Object.keys(map)).toHaveLength(1);
    const identity = Object.values(map)[0];
    expect(identity.aliases).toContain("Amanda Magalhaes");
    expect(identity.aliases).toContain("Amanda Magalhães");
  });

  it("merges accented and unaccented name variants when emails differ (Phase 3 slug fix)", () => {
    // Same scenario but different emails → Phase 1 keeps them separate.
    // Phase 3 slug-based merge must handle the diacritic difference.
    const commits = [
      makeCommit("Amanda Magalhaes", "amanda1@example.com", "2024-03-01"),
      makeCommit("Amanda Magalhães", "amanda2@example.com", "2024-04-01"),
    ];
    // PR author matches the first variant (no accent) → that identity gets the GitHub login.
    const prs = [{ author: "amandamagalhaes" }];

    const map = buildAuthorIdentityMap(commits, prs);
    expect(Object.keys(map)).toHaveLength(1);
    const identity = Object.values(map)[0];
    expect(identity.aliases).toContain("Amanda Magalhaes");
    expect(identity.aliases).toContain("Amanda Magalhães");
    expect(identity.emails).toContain("amanda1@example.com");
    expect(identity.emails).toContain("amanda2@example.com");
  });
});
