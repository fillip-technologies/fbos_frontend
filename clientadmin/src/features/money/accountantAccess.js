// Pure rules of the accountant access page (no React, tested in tests/accountant_access.test.mjs).

export const ACCOUNTANT_ROLE_CODE = 'accountant'
export const REMOVAL_REASON = 'Accountant access removed'
export const GIVEN_REASON = 'Accountant access given'

export const accountantRole = (roles) => (roles ?? []).find((r) => r.code === ACCOUNTANT_ROLE_CODE) ?? null

// The person's accountant assignments. Those that come from their job are changed there, not here.
export function accountantAssignments(assignments, roleId) {
  const held = (assignments ?? []).filter((a) => a.role?.id === roleId)
  return { removable: held.filter((a) => a.source !== 'people'), fromJob: held.filter((a) => a.source === 'people') }
}

// An outside accountant is a contractor; someone on payroll is an employee with a joining date.
export function accountantInvite({ name, email, onPayroll }, roleId, today) {
  return {
    name: name.trim(),
    email: email.trim(),
    user_type: onPayroll ? 'employee' : 'contractor',
    ...(onPayroll ? { date_of_joining: today } : {}),
    role_assignments: [{ role_id: roleId }],
  }
}

export function accountantAssignment(userId, roleId, endsOn) {
  return {
    user_id: userId,
    role_id: roleId,
    reason: GIVEN_REASON,
    ...(endsOn ? { valid_to: new Date(`${endsOn}T23:59:00`).toISOString() } : {}),
  }
}

export const sameEmail = (users, email) =>
  (users ?? []).find((u) => u.email?.toLowerCase() === email.trim().toLowerCase()) ?? null
