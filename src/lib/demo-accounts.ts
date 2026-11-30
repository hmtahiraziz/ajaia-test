/**
 * Demo accounts for reviewers. These are intentionally public: they are shown
 * on the login page and in the README so sharing can be tested end to end.
 * Dependency-free so both the seed script and client components can import it.
 */
export const DEMO_PASSWORD = "demo1234";

export const DEMO_USERS = [
  { id: "user_alice", name: "Alice Johnson", email: "alice@example.com" },
  { id: "user_bob", name: "Bob Martinez", email: "bob@example.com" },
  { id: "user_carol", name: "Carol Nguyen", email: "carol@example.com" },
] as const;
