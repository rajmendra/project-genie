import { randomUUID } from 'node:crypto';
import MemberAccess from '../models/MemberAccess.js';
import { fail } from './memberships.js';

export async function issueMemberAccess(member, actor) {
  if (member.status === 'blocked') fail('Unblock this member before issuing access.', 409);
  const password = randomUUID();
  let access = await MemberAccess.findOne({ member: member._id });
  if (!access) access = new MemberAccess({ member: member._id, password, issuedBy: actor._id });
  else {
    access.password = password;
    access.tokenVersion += 1;
    access.mustChangePassword = true;
    access.issuedBy = actor._id;
    access.failedAttempts = 0;
    access.lockedUntil = null;
  }
  await access.save();
  return { loginCode: member.memberCode, password, loginPath: '/member/login', mustChangePassword: true };
}
