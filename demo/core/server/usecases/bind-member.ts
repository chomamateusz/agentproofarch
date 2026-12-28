import type { Member } from '#core/domain/index.js';

import type { Clock, MemberRepository } from '../ports.js';

export interface BindMemberDeps {
  members: MemberRepository;
  clock: Clock;
}

export interface BindMemberInput {
  tenantId: string;
  userId: string;
  email: string;
  emailVerified: boolean;
}

/** Claiming a provisioned membership requires a verified session email.
 * Existing bindings are resolved separately by account ID, never by email.
 */
export const bindMemberOnSignIn = async (
  input: BindMemberInput,
  deps: BindMemberDeps,
): Promise<Member | null> => {
  if (!input.emailVerified) return null;
  return deps.members.claimUnbound(input.tenantId, input.email, input.userId, deps.clock.nowIso());
};
