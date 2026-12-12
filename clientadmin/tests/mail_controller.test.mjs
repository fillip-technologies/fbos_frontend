import { describe, it } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import { ENTITY_LABELS, SERVICE_LABELS, abilitiesFor } from '../src/features/access/permissions.js'
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_FILES, validateAttachments } from '../src/features/communication/attachments.js'

const member = (...perms) => ({ user_type: 'employee', permissions: perms, roles: [] })
const clientAdmin = { user_type: 'client_admin', permissions: [], roles: [] }

describe('mail controller access rules and labels', () => {
  it('enforces manageMailAccounts, sendMail and allSentMail permissions', () => {
    const plain = member('identity.user.read')
    assert.equal(hasAccess(member(), ACCESS.sendMail), false)
    assert.equal(hasAccess(plain, ACCESS.sendMail), false)
    assert.equal(hasAccess(plain, ACCESS.manageMailAccounts), false)
    assert.equal(hasAccess(plain, ACCESS.allSentMail), false)

    const sender = member('communication.mail.send')
    assert.equal(hasAccess(sender, ACCESS.sendMail), true)
    assert.equal(hasAccess(sender, ACCESS.manageMailAccounts), false)
    assert.equal(hasAccess(sender, ACCESS.allSentMail), false)

    const reader = member('communication.mail_log.read')
    assert.equal(hasAccess(reader, ACCESS.allSentMail), true)
    assert.equal(hasAccess(reader, ACCESS.sendMail), false)
    assert.equal(hasAccess(reader, ACCESS.manageMailAccounts), false)

    const manager = member('communication.mail_account.manage')
    assert.equal(hasAccess(manager, ACCESS.manageMailAccounts), true)
    assert.equal(hasAccess(manager, ACCESS.allSentMail), true)
    assert.equal(hasAccess(manager, ACCESS.sendMail), false)

    assert.equal(hasAccess(clientAdmin, ACCESS.manageMailAccounts), true)
    assert.equal(hasAccess(clientAdmin, ACCESS.sendMail), true)
    assert.equal(hasAccess(clientAdmin, ACCESS.allSentMail), true)
  })

  it('guards /mail with ACCESS.sendMail and /mail-controller with ACCESS.manageMailAccounts in App.jsx', () => {
    const appPath = path.resolve(import.meta.dirname, '..', 'src', 'app', 'App.jsx')
    const appSource = fs.readFileSync(appPath, 'utf8')
    assert.match(appSource, /<Route path="\/mail" element=\{<RequireAccess rule=\{ACCESS\.sendMail\}><SendMail \/><\/RequireAccess>\} \/>/)
    assert.match(appSource, /<Route path="\/mail-controller" element=\{<RequireAccess rule=\{ACCESS\.manageMailAccounts\}><MailController \/><\/RequireAccess>\} \/>/)
  })

  it('registers human labels and everyday ability for communication mail permissions', () => {
    assert.equal(SERVICE_LABELS.communication, 'Email')
    assert.equal(ENTITY_LABELS.mail_account, 'Mail accounts (SMTP)')
    assert.equal(ENTITY_LABELS.mail, 'Email')
    assert.equal(ENTITY_LABELS.mail_log, 'Sent email log')

    const rows = abilitiesFor(['communication.mail_account.manage'], ['communication.mail_account.manage'])
    assert.equal(rows.find((r) => r.key === 'mailAccounts')?.state, 'all')
  })
})

describe('mail attachment validation helper', () => {
  it('allows up to 15 MB total and rejects 15 MB + 1 byte', () => {
    assert.equal(MAX_ATTACHMENT_BYTES, 15 * 1024 * 1024)
    assert.equal(validateAttachments([{ size: MAX_ATTACHMENT_BYTES }]), null)
    assert.equal(validateAttachments([{ size: 10 * 1024 * 1024 }, { size: 5 * 1024 * 1024 }]), null)

    const overSingle = validateAttachments([{ size: MAX_ATTACHMENT_BYTES + 1 }])
    assert.ok(overSingle && /15 MB/.test(overSingle))

    const overMulti = validateAttachments([{ size: 10 * 1024 * 1024 }, { size: 5 * 1024 * 1024 + 1 }])
    assert.ok(overMulti && /15 MB/.test(overMulti))
  })

  it('allows 20 files and rejects 21 files', () => {
    assert.equal(MAX_ATTACHMENT_FILES, 20)
    const twenty = Array.from({ length: 20 }, () => ({ size: 100 }))
    assert.equal(validateAttachments(twenty), null)

    const twentyOne = Array.from({ length: 21 }, () => ({ size: 100 }))
    const problem = validateAttachments(twentyOne)
    assert.ok(problem && /20/.test(problem))
  })
})
