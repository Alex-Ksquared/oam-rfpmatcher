import type { Role } from "./types";

const P = {
  "bank.upload": ["contributor", "reviewer", "compliance", "admin"],
  "bank.commit": ["contributor", "reviewer", "compliance", "admin"],
  "bank.edit": ["contributor", "reviewer", "compliance", "admin"],
  /** Marking a bank pair Approved. */
  "bank.approve": ["reviewer", "compliance", "admin"],
  "bank.merge": ["reviewer", "compliance", "admin"],
  "rfp.create": ["contributor", "reviewer", "compliance", "admin"],
  "rfp.edit": ["contributor", "reviewer", "compliance", "admin"],
  "answer.approve": ["reviewer", "compliance", "admin"],
  "export.create": ["contributor", "reviewer", "compliance", "admin"],
  /** Overriding blocked items on a client-ready export. Compliance only, by design. */
  "export.override": ["compliance"],
  "facts.edit": ["compliance", "admin"],
  "boilerplate.edit": ["compliance", "admin"],
  "settings.edit": ["admin"],
  "admin.access": ["admin"],
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof P;
export const can = (role: Role, permission: Permission): boolean => (P[permission] as Role[]).includes(role);
