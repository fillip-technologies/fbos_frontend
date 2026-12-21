import { ApiError } from '@/shared/api/http.js'

// Human-friendly copy keyed by backend error `code`. Mirrors the Identity
// service's error catalog (exceptions.py) plus gateway/network codes. Anything
// not listed falls back to the backend's own message.
// One message for anything on our side that didn't answer, whichever part of FBOS it was.
const BUSY = 'FBOS is busy right now and couldn\'t do that. Please try again in a moment.'

const FRIENDLY = {
  // ---- Auth / login (identity) ----
  INVALID_CREDENTIALS: 'Invalid email or password.',
  ACCOUNT_LOCKED: 'Too many failed sign-ins. This account is locked for a few minutes — please try again later.',
  ACCOUNT_NOT_ACTIVE: 'This account is invited, suspended, or deactivated. Contact an administrator.',
  ORGANIZATION_AMBIGUOUS: 'This email exists in more than one company. Enter your company code and try again.',
  MFA_CODE_INVALID: 'That verification code is wrong or has already been used.',
  MFA_TOKEN_EXPIRED: 'Your sign-in session expired. Please start again.',
  RESET_TOKEN_INVALID: 'This reset link is invalid or has expired.',
  INVITATION_INVALID: 'This invitation is invalid or has expired.',
  PASSWORD_TOO_WEAK: 'Password must be at least 12 characters and not previously breached.',

  // ---- Access control ----
  PLATFORM_ADMIN_REQUIRED: 'This action is for system administrators only.',
  CLIENT_ADMIN_REQUIRED: 'Only a client administrator can do this.',
  DELETE_BLOCKED: (err) => {
    const first = err.details?.detail?.meta?.blockers?.[0]?.message
    return first || err.message || 'This record cannot be deleted because linked records must be kept.'
  },
  DELETE_INCOMPLETE: 'Some linked records could not be removed. Nothing was deleted — please try again.',

  // ---- Session / token ----
  UNAUTHORIZED: 'Please sign in to continue.',
  TOKEN_EXPIRED: 'Your session expired. Please sign in again.',
  INVALID_TOKEN: 'Your session is invalid. Please sign in again.',
  REFRESH_TOKEN_INVALID: 'Your session expired. Please sign in again.',
  REFRESH_TOKEN_REUSED: 'Your session was revoked for security reasons. Please sign in again.',
  SESSION_REVOKED: 'This browser was signed out. Please sign in again.',
  SESSION_NOT_FOUND: 'That session has already ended.',

  // ---- Subscription / quotas ----
  CLIENT_ORGANIZATION_LIMIT_REACHED: 'Your company limit has been reached. Contact an administrator to raise it.',
  ORGANIZATION_USER_LIMIT_REACHED: 'This company has reached its user limit. Contact an administrator to raise it.',
  ORGANIZATION_CODE_EXISTS: 'A company with this code already exists. Choose a different code.',
  ORGANIZATION_NOT_FOUND: 'This company no longer exists.',
  EMAIL_ALREADY_EXISTS: 'A user with this email already exists.',
  ORGANIZATION_NOT_ACTIVE: 'This company is not active, so users can\'t be invited into it.',

  // ---- Users & access ----
  PERMISSION_DENIED: 'You don\'t have permission to do this.',
  VALIDATION_FAILED: 'Some fields are invalid. Check the highlighted items.',
  USER_NOT_INVITED: 'This user has already activated (or was deactivated), so there is no invitation to resend.',
  USER_DEACTIVATED: 'This user is deactivated and can\'t be changed.',
  SELF_MODIFICATION_FORBIDDEN: 'You can\'t change your own account or access here.',
  PRECONDITION_FAILED: 'Someone else changed this in the meantime. Reload the page and try again.',
  ROLE_IS_SYSTEM: 'Built-in roles can\'t be edited. Create a custom role instead.',

  // ---- People: posts, approvals, access from the job ----
  POST_LIMIT_REACHED: 'This person already holds the most posts allowed at once.',
  POST_DUPLICATE: 'The person already holds a post with that title in that department.',
  POST_LAST: 'The last post cannot be ended. Starting an exit does that.',
  POST_PRIMARY_REQUIRED: 'A person needs exactly one primary post. Make another post primary first.',
  POST_NOT_CONCURRENT: 'Only a concurrent post can become the primary post.',
  POST_NOT_FOUND: 'That post is no longer there. Reload and try again.',
  JOB_PROFILE_NOT_FOUND: 'That designation no longer exists.',
  PHOTO_NOT_FOUND: 'No photograph is on this employee file yet. HR adds it under Documents.',
  JOB_DESCRIPTION_NOT_FOUND: 'There is no job description for this yet.',
  JOB_DESCRIPTION_DRAFT_EXISTS: 'This designation already has a draft. Open it instead of starting another.',
  JOB_DESCRIPTION_PUBLISHED: 'A published job description cannot be changed. Start a new draft from it.',
  JOB_PROFILE_RETIRED: 'This designation is retired. Bring it back first.',
  JOB_DESCRIPTIONS_OFF: 'Your company has not switched job descriptions on yet.',
  JOB_DESCRIPTION_NOT_PUBLISHED: 'Only the published job description can be accepted. Reload the page.',
  JOB_DESCRIPTION_TEMPLATE_NOT_FOUND: 'That template no longer exists. Someone may have deleted it.',
  NOT_AN_APPROVER: 'This change is waiting on someone else\'s approval, not yours.',
  // The backend says which kind (a role change, leave, a bonus, bank details...); fall back to the general rule.
  SELF_APPROVAL_FORBIDDEN: (err) => err.message || 'Someone else has to decide this: you can\'t approve your own request or one about yourself.',
  // ---- Finance: operating expenses and investments ----
  SELF_APPROVAL_NOT_ALLOWED: 'Someone else has to approve what you asked for or recorded.',
  NO_APPROVAL_POLICY: 'Nobody has been set to approve this yet. An approval rule has to be created first: ask your administrator.',
  DELEGATION_OVERLAP: 'You already have an approval delegation covering those dates.',
  INVALID_CONDITION: 'That approval rule condition uses an unsupported operator.',
  VERSION_CONFLICT: 'Someone else updated this record in the meantime. Reload and try again.',
  QUOTATION_CANNOT_SEND_BACK: 'Only quotations waiting for discount approval can be sent back to their author.',
  EXPENSE_NOT_PENDING: 'This expense isn\'t waiting for approval any more. Reload to see where it stands.',
  EXPENSE_NOT_FOUND: 'That expense is no longer there. Reload and try again.',
  EXPENSE_CATEGORY_NOT_FOUND: 'That expense category is no longer there. Reload and pick another.',
  EXPENSE_CATEGORY_INACTIVE: 'That expense category is switched off. Pick another one.',
  EXPENSE_CATEGORY_CODE_TAKEN: 'An expense category with this code already exists.',
  INVESTMENT_NOT_FOUND: 'That investment is no longer there. Reload and try again.',
  LEDGER_ACCOUNT_NOT_FOUND: 'That account is no longer there. Reload and pick another.',
  LEDGER_ACCOUNT_CODE_TAKEN: 'Another account already has this code. Pick a different one.',
  SYSTEM_ACCOUNT_LOCKED: 'This account is used by automatic entries, so only its name and description can change.',
  ENTRY_NOT_BALANCED: 'Debits and credits must add up to the same amount.',
  PERIOD_CLOSED: 'The books for that month are closed, so nothing dated in it can be recorded or changed. An accountant can reopen the month.',
  PERIOD_STATE: 'That month has already changed. Reload to see where it stands.',
  ENTRY_NOT_REVERSIBLE: 'This entry follows the record that made it. Change or delete that record instead.',
  JOURNAL_ENTRY_NOT_FOUND: 'That journal entry is no longer there. Reload and try again.',
  ACCOUNTING_PERIOD_NOT_FOUND: 'That month is no longer there. Reload and try again.',
  INVESTMENT_HAS_INCOME: 'This investment has income recorded against it. Close it instead, or delete its income first.',
  INCOME_ENTRY_NOT_FOUND: 'That income entry is no longer there. Reload and try again.',
  // ---- Banking & reconciliation ----
  MONEY_ACCOUNT_NOT_FOUND: 'That money account is no longer there. Reload and try again.',
  MONEY_ACCOUNT_IN_USE: (err) => err.message || 'This account is still in use and cannot be switched off.',
  MONEY_TRANSFER_NOT_FOUND: 'That transfer is no longer there. Reload and try again.',
  BANK_IMPORT_NOT_FOUND: 'That statement import is no longer there. Start a new import.',
  BANK_IMPORT_STATE: (err) => err.message || 'This statement import cannot do that right now. Reload and try again.',
  BANK_IMPORT_HAS_ERRORS: 'Some rows in the statement have errors. Fix them or choose to skip errors.',
  BANK_TRANSACTION_NOT_FOUND: 'That statement line is no longer there. Reload and try again.',
  BANK_RULE_NOT_FOUND: 'That banking rule is no longer there. Reload and try again.',
  RECONCILED_LINE: 'This line is in a finished reconciliation; undo that reconciliation first.',
  LINE_ALREADY_MATCHED: 'Unmatch this line first.',
  RECONCILIATION_NOT_FOUND: 'That reconciliation is no longer there. Reload and try again.',
  RECONCILIATION_STATE: (err) => err.message || 'This reconciliation cannot do that right now. Reload and try again.',
  ROLE_CHANGE_OPEN: 'This person already has a role change waiting. Decide or cancel it first.',
  ROLE_CHANGE_ALREADY_APPROVED: 'You already approved an earlier step of this change. Another person decides this one.',
  BONUS_STATE: 'This bonus has already been decided. Reload to see it.',
  BANK_ACCOUNT_UNVERIFIED: 'Verify this bank account before making it the one salary is paid into.',
  USER_ALREADY_LINKED: 'This user already has an employee record.',
  SEPARATION_REQUIRED: 'To mark someone as exited, start an exit for them (clearances and settlement).',
  SEPARATION_STATE: 'This exit can no longer be changed at its current stage.',
  LEAVE_OVERLAP: 'These dates overlap a leave request that is already pending or approved.',
  MFA_ALREADY_ENABLED: 'Two-factor sign-in is already on for this account.',
  MFA_NOT_ENABLED: 'Two-factor sign-in is not on for this user.',
  EXTRA_ACCESS_NEEDS_END_DATE: (err) => err.message || 'This person\'s roles come from their job in People. Access given here needs an end date.',
  DELEGATION_OVERLAP: 'You already have a delegation in that period.',
  ACCESS_APPROVER_MISSING: 'This gives a role you could not grant yourself. Name the access approver under Approvals first.',
  ROLE_MANAGED_BY_PEOPLE: 'This role comes from the person’s post in People. Change it with a role change there.',
  USER_MANAGED_BY_PEOPLE: 'Change this on the employee’s record.',

  // ---- Org units ----
  ORG_UNIT_HIERARCHY_INVALID: 'That can\'t sit there. Branches sit directly under the company; departments go under a branch or another department; teams under a department.',
  ORG_UNIT_CYCLE: 'Nothing can be moved under itself or under something that sits inside it.',
  USER_NOT_FOUND: 'That person isn\'t in this company.',

  // ---- Clients ----
  SUBSCRIPTION_EXPIRED: 'Your account\'s subscription is not active. Please contact support to renew.',
  INVALID_SUBSCRIPTION_WINDOW: 'Service end must be on or after service start.',
  // Identity's tenant and revenue's customer share this code; in this console it is a customer.
  CLIENT_NOT_FOUND: 'This customer no longer exists.',
  CLIENT_CODE_EXISTS: 'A client with this code already exists. Choose a different code.',
  DUPLICATE_CODE: 'That code is already in use. Choose a different one.',

  // ---- Customers & client services (revenue) ----
  DUPLICATE_CLIENT: 'A customer with the same GSTIN already exists.',
  CONTACT_NOT_FOUND: 'This contact no longer exists.',
  SERVICE_CATEGORY_NOT_FOUND: 'That category no longer exists.',
  SERVICE_PROVIDER_NOT_FOUND: 'That supplier no longer exists.',
  CLIENT_SERVICE_NOT_FOUND: 'This subscription no longer exists.',
  DUPLICATE_NAME: 'That name is already in use. Choose a different one.',
  INVALID_DATE_RANGE: 'The end date must be on or after the start date.',
  CURRENCY_MISMATCH: 'Our cost and the amount we charge must be in the same currency.',
  PROVIDER_IN_USE: 'This supplier is used by client subscriptions, so it can\'t be deleted.',
  VERSION_CONFLICT: 'Someone else changed this in the meantime. Reload the page and try again.',
  PRECONDITION_REQUIRED: 'This change needs the latest version. Reload the page and try again.',
  LEAD_NOT_FOUND: 'This lead no longer exists.',
  LEAD_IMPORT_NOT_FOUND: 'This import no longer exists. Start the import again.',
  LEAD_IMPORT_CLOSED: 'This import has already run. Start a new import to bring the file in again.',
  LEAD_IMPORT_TOO_MANY_ROWS: 'The file has more rows than when this import started. Start the import again with the whole file.',
  LEAD_IMPORT_NOT_CHECKED: 'Some rows aren’t checked yet. Check the whole file before importing it.',
  LEAD_IMPORT_HAS_ERRORS: 'Some rows have errors. Fix them in the file and check it again, or import with those rows skipped.',
  LEAD_IMPORT_FAILED: 'The import failed and nothing was imported. Try again; if it fails again, tell your administrator.',
  ORG_UNIT_IMPORT_NOT_FOUND: 'This import no longer exists. Start the import again.',
  ORG_UNIT_IMPORT_CLOSED: 'This import has already finished. Start a new import to bring the file in again.',
  ORG_UNIT_IMPORT_TOO_MANY_ROWS: 'The file has more rows than when this import started. Start the import again with the whole file.',
  ORG_UNIT_IMPORT_NOT_CHECKED: 'Some rows aren’t checked yet. Check the whole file before importing it.',
  ORG_UNIT_IMPORT_HAS_ERRORS: 'Some rows have errors. Fix them in the file and check it again, or import with those rows skipped.',
  ORG_UNIT_IMPORT_FAILED: 'The import failed and nothing was imported. Try again; if it fails again, tell your administrator.',
  CLIENT_IMPORT_NOT_FOUND: 'This import no longer exists. Start the import again.',
  CLIENT_IMPORT_CLOSED: 'This import has already finished. Start a new import to bring the file in again.',
  CLIENT_IMPORT_TOO_MANY_ROWS: 'The file has more rows than when this import started. Start the import again with the whole file.',
  CLIENT_IMPORT_NOT_CHECKED: 'Some rows aren’t checked yet. Check the whole file before importing it.',
  CLIENT_IMPORT_HAS_ERRORS: 'Some rows have errors. Fix them in the file and check it again, or import with those rows skipped.',
  CLIENT_IMPORT_FAILED: 'The import failed and nothing was imported. Try again; if it fails again, tell your administrator.',
  PROJECT_IMPORT_NOT_FOUND: 'This import no longer exists. Start the import again.',
  PROJECT_IMPORT_CLOSED: 'This import has already finished. Start a new import to bring the file in again.',
  PROJECT_IMPORT_TOO_MANY_ROWS: 'The file has more rows than when this import started. Start the import again with the whole file.',
  PROJECT_IMPORT_NOT_CHECKED: 'Some rows aren’t checked yet. Check the whole file before importing it.',
  PROJECT_IMPORT_HAS_ERRORS: 'Some rows have errors. Fix them in the file and check it again, or import with those rows skipped.',
  PROJECT_IMPORT_FAILED: 'The import failed and nothing was imported. Try again; if it fails again, tell your administrator.',
  WORKER_IMPORT_NOT_FOUND: 'This import no longer exists. Start the import again.',
  WORKER_IMPORT_CLOSED: 'This import has already finished. Start a new import to bring the file in again.',
  WORKER_IMPORT_TOO_MANY_ROWS: 'The file has more rows than when this import started. Start the import again with the whole file.',
  WORKER_IMPORT_NOT_CHECKED: 'Some rows aren’t checked yet. Check the whole file before importing it.',
  WORKER_IMPORT_HAS_ERRORS: 'Some rows have errors. Fix them in the file and check it again, or import with those rows skipped.',
  WORKER_IMPORT_FAILED: 'The import failed and nothing was imported. Try again; if it fails again, tell your administrator.',
  LEAD_ALREADY_CLAIMED: 'Someone else claimed this lead first.',
  PROPOSAL_ALREADY_OPEN: 'This opportunity already has a proposal being worked on. Revise that one instead.',
  PROPOSAL_FROZEN: 'A sent proposal can’t be changed. Revise it to make a new version.',
  PROPOSAL_NOT_EMAILABLE: 'This proposal can’t be emailed any more.',
  PROPOSAL_FILE_REQUIRED: 'Upload the proposal file before sending it.',
  PROPOSAL_FILE_TYPE_NOT_ALLOWED: 'The proposal file must be a PDF or a Word document.',
  PROPOSAL_NOT_UPLOADED: 'This proposal is written in FBOS. Switch it to an uploaded file first.',
  PROPOSAL_SERVICES_REQUIRED: 'Add the services and their prices before sending the proposal. They give the opportunity’s value and the quotation’s lines.',
  PROPOSAL_EMPTY: 'Add the scope of work or at least one service before sending the proposal.',
  PROPOSAL_REQUIRED: 'This deal came from a lead: the customer accepts a proposal first, and the quotation is made from it.',
  PROPOSAL_ALREADY_QUOTED: 'A quotation was already made from this proposal.',
  PROPOSAL_HAS_NO_SERVICES: 'The proposal lists no services to copy. Add a quotation with its lines on the opportunity instead.',
  FEE_ALREADY_BILLED: 'That month is already invoiced at the old fee. Change the fee from a later date, or credit that invoice first.',
  FEE_CHANGE_DATE_INVALID: 'The new fee must start after the current fee started, and before it ends.',
  FEE_CHANGE_INVALID: 'Give the new fee: an amount for a fixed fee, or a percentage or minimum for a fee on ad spend.',
  NOT_A_RETAINER: 'This contract has no monthly fee to change or end.',
  END_DATE_REQUIRED: 'This recurring contract was sold without a notice period, so choose the day it ends.',
  END_DATE_INVALID: 'Choose an end date from yesterday onwards, and not after the contract already ends.',
  NO_SPEND_TO_BILL: 'No ad spend we paid was recorded for this period, so there is nothing to bill back. Record the spend on the campaign first.',
  SPEND_LOOKUP_UNAVAILABLE: 'This fee is worked out from ad spend, which can’t be counted right now. Try again in a minute.',
  SPEND_PERIOD_NOT_OVER: 'This fee is worked out from the period’s ad spend: bill it once the period is over.',
  QUOTATION_APPROVAL_REQUIRED: 'The discount is over 20%, so the quotation needs approval first. Send it for approval.',
  STORAGE_UNAVAILABLE: 'The PDF couldn’t be saved right now. Try again in a moment.',
  LEAD_NOT_CLAIMED: 'Claim this lead first: nobody is handling it yet.',
  NOT_LEAD_OWNER: 'Only the person handling this lead, or a sales manager, can do this.',
  LEADS_NOT_ASSIGNABLE: (err) => {
    const leads = err.details?.detail?.meta?.leads ?? []
    const codes = leads.map((l) => l.code).filter(Boolean)
    return `${leads.length === 1 ? 'One selected lead' : `${leads.length || 'Some'} selected leads`} can no longer be assigned: taken by someone, closed or removed${codes.length ? ` (${codes.join(', ')})` : ''}. Nothing was changed; untick them and try again.`
  },
  LEAD_ASSIGNEE_NOT_ALLOWED: 'That person can’t take leads: they need to be active and allowed to work leads.',
  LEAD_CALL_REQUIRED: 'Log a call with this lead before qualifying it.',
  OPPORTUNITY_NOT_FOUND: 'This opportunity no longer exists.',
  QUOTATION_NOT_FOUND: 'This quotation no longer exists.',
  QUOTATION_NOT_EMAILABLE: 'Only an open or accepted quotation can be emailed to the customer.',
  CONTRACT_NOT_EMAILABLE: 'A terminated or expired contract can\'t be emailed to the customer.',
  DOCUMENT_NOT_ATTACHED: 'One of the chosen files isn\'t attached here any more. Reload and choose again.',
  ATTACHMENTS_TOO_LARGE: 'The chosen files are too large for one email. Untick some and try again.',
  MAIL_SERVICE_UNAVAILABLE: 'Email can\'t be sent right now. Nothing was sent; please try again shortly.',
  MAIL_NOT_CONFIGURED: 'Email sending isn\'t set up on this server yet. Nothing was sent.',
  ENCRYPTION_UNAVAILABLE: 'Mail account passwords can\'t be saved or used right now. Ask an administrator to set up field encryption; nothing was sent.',
  PEOPLE_DIRECTORY_UNAVAILABLE: 'The list of people couldn\'t be loaded right now. Try again shortly.',
  MAIL_ACCOUNT_NOT_FOUND: 'This mail account no longer exists.',
  MAIL_NOT_FOUND: 'This email record no longer exists.',
  MAIL_ACCOUNT_NAME_TAKEN: 'A mail account with this name already exists in this company. Choose a different name.',
  MAIL_ACCOUNT_PAUSED: 'This mail account is paused. Resume it or choose another account; nothing was sent.',
  MAIL_ACCOUNT_NOT_ASSIGNED: 'You don\'t have access to send from this mail account. Nothing was sent.',
  LETTERHEAD_IMAGE_INVALID: 'That image can\'t be used for the letterhead. Upload a PNG or JPEG image under 2 MB.',
  LETTERHEAD_IMAGE_NOT_FOUND: 'No image is set there yet.',
  MAIL_ACCOUNT_REQUIRED: 'No mail account is set up for this company yet. Ask an administrator to add one in Mail accounts and make it the default. Nothing was sent.',
  MAIL_HOST_NOT_ALLOWED: 'Use a public mail server host name or address (local or private network addresses aren\'t allowed).',
  MAIL_SEND_FAILED: (err) => {
    const reason = err.details?.detail?.meta?.reason
    return `The mail server didn't accept the email, so nothing was sent.${reason ? ` It said: ${reason}` : ' Check the addresses and try again.'}`
  },
  CONTRACT_NOT_FOUND: 'This contract no longer exists.',
  OFFERING_NOT_FOUND: 'That offering no longer exists.',
  INVALID_STATE_TRANSITION: 'That step isn\'t possible from the current status. Reload the page to see the latest.',
  DUPLICATE_KPI_CODE: 'Another KPI already has that code. Choose a different one.',
  KPI_NOT_FOUND: 'That KPI no longer exists. Reload the page.',
  KPI_DEFINITION_NOT_FOUND: 'That KPI no longer exists. Reload the page.',
  KPI_FORMULA_INVALID: (err) => err.message || 'The way this KPI is worked out is not complete.',
  KPI_NOT_MANUAL: 'This KPI is worked out from other numbers, so values cannot be entered for it by hand.',
  KPI_NOT_AGGREGABLE: (err) => err.message || 'This KPI cannot be worked out for a period that short.',
  DUPLICATE_OPEN_TARGET: 'This KPI already has a draft or waiting target for that period and for the same company, unit or person.',
  KPI_TARGET_NOT_FOUND: 'That target no longer exists. Reload the page.',
  PERIOD_CLOSED: 'That period is closed: its numbers are frozen and cannot change.',
  MEASUREMENT_NOT_FOUND: 'That value no longer exists. Reload the page.',
  QUOTATION_FROZEN: 'Only a draft quotation\'s lines can be changed. Revise it to make changes.',
  QUOTATION_NOT_ACCEPTED: 'A contract can only be made from an accepted quotation.',
  VALIDITY_IN_PAST: 'Valid until must be today or later.',
  CHANGE_NOTE_REQUIRED: 'Write down what the customer asked to change.',
  INVOICE_NOT_FOUND: 'This invoice no longer exists.',
  PAYMENT_NOT_FOUND: 'This payment no longer exists.',
  COLLECTION_CASE_NOT_FOUND: 'This collection case no longer exists.',
  INVOICE_ALREADY_ISSUED: 'This invoice has already been issued.',
  INVOICE_NOT_ISSUED: 'Only an issued invoice with money owed can take this. Issue the draft first.',
  INVOICE_PDF_NOT_AVAILABLE: 'Invoice PDFs aren\'t generated yet.',
  ALLOCATION_EXCEEDS_BALANCE: 'That is more than the invoice still owes.',
  ALLOCATION_EXCEEDS_PAYMENT: 'That is more than the payment has left to allocate.',
  ALLOCATION_CLIENT_MISMATCH: 'A payment can only settle invoices of the customer who paid it.',
  IDEMPOTENCY_KEY_REQUIRED: 'This request was missing its safety key. Please try again.',
  AUTH_SERVICE_UNAVAILABLE: 'Sign-in couldn\'t be checked right now. Please try again shortly.',
  SIGNED_COPY_REQUIRED: 'Attach the signed copy of the contract before activating it.',
  DOCUMENT_NOT_LINKED: 'That file isn\'t attached to this contract. Upload it here first.',
  DOCUMENTS_SERVICE_UNAVAILABLE: 'Documents couldn\'t be reached right now. Please try again shortly.',

  // ---- Tax and billing (revenue) ----
  SUPPLIER_REGISTRATION_REQUIRED: 'Add your company\'s GSTIN under Tax setup → Registrations before billing.',
  TAX_REGISTRATION_CHOICE_REQUIRED: 'The company has several GST registrations and none is the default. Choose one, or make one the default under Tax setup.',
  TAX_REGISTRATION_NOT_FOUND: 'That tax registration no longer exists.',
  TAX_REGISTRATION_INACTIVE: 'That tax registration isn\'t active on this date.',
  TAX_REGISTRATION_EXISTS: 'That registration is already set up.',
  REGISTRATION_NUMBER_INVALID: 'That registration number isn\'t valid. Check it for typos.',
  REGISTRATION_JURISDICTION_MISMATCH: 'The registration number belongs to a different state than the one chosen.',
  TAX_RULE_NOT_FOUND: 'No tax rule covers this line. Add one under Tax setup → Rates & rules, or choose another tax category.',
  TAX_RULE_AMBIGUOUS: 'Two tax rules apply to this line equally. Change one rule\'s priority under Tax setup.',
  TAX_CONFIG_NOT_EFFECTIVE: 'A tax setting this needs isn\'t in effect on that date (a category or rate may have been retired). Check Tax setup.',
  TAX_CATEGORY_REQUIRED: 'Choose a tax category for every line.',
  TAX_CATEGORY_FOR_RATE_NOT_FOUND: 'No tax category charges that GST rate on that date. Choose a tax category instead.',
  TAX_CATEGORY_RATE_MISSING: 'That tax category has no rate set.',
  TAX_CATEGORY_WRONG_REGIME: 'That tax category belongs to another tax system.',
  PROFORMA_NOT_ISSUABLE: 'A proforma isn\'t issued. Convert it into a tax invoice and issue that instead.',
  PROFORMA_ALREADY_CONVERTED: 'This proforma has already been turned into a tax invoice.',
  PROFORMA_NOT_CONVERTIBLE: 'A cancelled proforma can\'t be turned into a tax invoice.',
  NOT_A_PROFORMA: 'Only a proforma can be sent, cancelled or converted this way.',
  PLACE_OF_SUPPLY_UNKNOWN: 'The place of supply couldn\'t be worked out. Give the customer a billing state or a tax profile.',
  JURISDICTION_UNKNOWN: 'That state isn\'t known to the tax system.',
  SUPPLIER_JURISDICTION_UNKNOWN: 'Your tax registration has no state set.',
  WITHHOLDING_SECTION_NOT_EFFECTIVE: 'That TDS section isn\'t in effect. Choose another one.',
  TAX_PROVIDER_UNAVAILABLE: 'The tax system is set to use an outside tax provider that isn\'t connected.',
  TAX_INCLUSIVE_COMPOUND_UNSUPPORTED: 'Tax-inclusive prices can\'t be used with compound taxes.',
  TAX_CONFIG_INVALID: 'Some details of that entry are invalid. See the list below.',
  TAX_CONFIG_INVALID_PERIOD: 'Check the dates: an entry must end after it starts.',
  TAX_CONFIG_OVERLAP: 'Two entries with the same code would be in effect on the same day. Replace the existing one from a date instead.',
  TAX_CONFIG_BROKEN_REFERENCE: 'This would leave other tax settings pointing at something that isn\'t in effect. See the list below.',
  TAX_CONFIG_ENTRY_IN_EFFECT: 'This entry is already in effect, so documents may rely on it. Close it, or replace it from a date.',
  TAX_CONFIG_ENTRY_EXISTS: 'An entry with this code already starts on that date.',
  TAX_CONFIG_ENTRY_NOT_FOUND: 'That tax setting no longer exists.',
  TAX_CONFIG_SUPERSEDE_MISMATCH: 'An entry can only replace one of the same kind and code.',
  TAX_CONFIG_KIND_UNKNOWN: 'That kind of tax setting doesn\'t exist.',
  TAX_PACK_NOT_FOUND: 'That pack version doesn\'t exist.',
  REGISTRATION_TYPE_UNKNOWN: 'That customer type isn\'t known to the tax system.',
  DEDUCTEE_TYPE_UNKNOWN: 'That TDS deductee type isn\'t known to the tax system.',
  SERIES_TEMPLATE_MISSING: 'No number format is set for this kind of document. Add one under Tax setup → Rates & rules → Number formats.',
  DOCUMENT_NUMBER_TOO_LONG: 'The number format makes numbers longer than GST allows (16 characters). Shorten it under Tax setup.',
  DOCUMENT_NUMBER_INVALID: 'The number format uses characters GST doesn\'t allow in invoice numbers.',
  CREDIT_NOTE_DEADLINE_PASSED: (err) => {
    const meta = err.details?.detail?.meta
    const when = meta?.due_on ? ` (${meta.due_on})` : ''
    return meta?.override_allowed
      ? `The legal deadline for a credit note on this invoice has passed${when}. Give a reason to raise it anyway.`
      : `The legal deadline for a credit note on this invoice has passed${when}.`
  },
  CREDIT_EXCEEDS_INVOICE: 'Credit notes can\'t add up to more than the invoice they correct.',
  INVOICE_PARTLY_CREDITED: 'This invoice already has a credit note. Credit the rest line by line.',
  WRITE_OFF_EXCEEDS_BALANCE: 'Only what the invoice still owes can be written off.',
  INVOICE_REQUIRES_SCHEDULE_LINE: 'This contract is billed from its billing schedule. Bill one of its lines instead.',
  SCHEDULE_LINE_NOT_BILLABLE: 'That schedule line has already been billed or was cancelled.',
  BILLING_SCHEDULE_NOT_FOUND: 'That billing schedule no longer exists.',
  BILLING_SCHEDULE_LINE_NOT_FOUND: 'That schedule line no longer exists.',
  SCHEDULE_NEEDS_END_DATE: 'Monthly billing needs the contract to have an end date.',
  SCHEDULE_TRIGGER_UNKNOWN: 'A payment term uses a kind of billing the system doesn\'t know.',
  PAYMENT_TERM_AMOUNT_MISSING: 'A payment term has neither an amount nor a percentage.',
  TDS_RECEIVABLE_NOT_FOUND: 'That TDS entry no longer exists.',
  PERIOD_INVALID: 'Choose a month.',

  // ---- Documents ----
  FILE_TOO_LARGE: 'That file is larger than this category allows.',
  MIME_TYPE_NOT_ALLOWED: 'This category doesn\'t accept that type of file.',
  CATEGORY_UNKNOWN: 'That document category isn\'t set up for this company.',
  CATEGORY_CODE_EXISTS: 'A category with this code already exists.',
  SUBJECT_LOCKED: 'This record is closed and no longer takes new files.',
  SUBJECT_NOT_FOUND: 'The record these files belong to wasn\'t found, or you can\'t see it.',
  SUBJECT_SERVICE_UNAVAILABLE: 'Access to this record couldn\'t be checked right now. Please try again shortly.',
  DATABASE_UNAVAILABLE: 'The files couldn\'t be loaded just now. Please try again.',
  UPLOAD_EXPIRED: 'The upload took too long and expired. Please try again.',
  CHECKSUM_MISMATCH: 'The file didn\'t arrive intact. Please upload it again.',
  DOCUMENT_SCAN_PENDING: 'This file is still being scanned. Try again in a moment.',
  DOCUMENT_INFECTED: 'This file failed the virus scan and can\'t be downloaded.',
  STORAGE_UPLOAD_FAILED: 'The file couldn\'t be sent to storage. Please try again.',

  // ---- Inventory (the Fixly backend): devices, stock, service ----
  ORGANIZATION_NOT_SERVED: 'This company has no inventory. Switch to the company that runs the hardware business.',
  AUTH_SERVICE_UNAVAILABLE: 'Sign-in couldn\'t be checked right now. Please try again shortly.',
  DEVICE_NOT_FOUND: 'This device doesn\'t exist, or it belongs to a site you can\'t see.',
  CUSTOMER_NOT_FOUND: 'This customer doesn\'t exist, or you can\'t see it.',
  SITE_NOT_FOUND: 'This site doesn\'t exist, or you can\'t see it.',
  STOCK_LOCATION_NOT_FOUND: 'This store doesn\'t exist, or you can\'t see it.',
  VERSION_MISMATCH: 'Someone else changed this record. Reload it and try again.',
  INVALID_LIFECYCLE_TRANSITION: (err) => {
    const meta = err?.details?.detail?.meta ?? {}
    return meta.from && meta.to ? `A device can't go from ${meta.from.replace(/_/g, ' ')} to ${meta.to.replace(/_/g, ' ')}.` : 'The device can\'t make that move from where it is now.'
  },
  INVALID_DEVICE_PLACEMENT: 'A device is either in a zone or in a store, never both.',
  DEVICE_RETIRED: 'This device is retired and can\'t be used again.',

  // ---- Delivery: projects, tasks, time, handovers, workflows ----
  WORK_UNIT_NOT_FOUND: 'This project no longer exists.',
  WORK_UNIT_TYPE_NOT_FOUND: 'That project type no longer exists.',
  TEMPLATE_NOT_FOUND: 'That template no longer exists.',
  TEMPLATE_NOT_PUBLISHED: 'That template has no published version yet. Publish one first.',
  TEMPLATE_RETIRED: 'That template is retired. Make it active again under Project templates to start projects from it.',
  TEMPLATE_VERSION_NOT_FOUND: 'That template version no longer exists.',
  VERSION_NOT_DRAFT: 'Only a draft version can be changed. Create a new version instead.',
  CLIENT_REQUIRED: 'This kind of project is for a customer. Choose the customer.',
  WORK_UNIT_HAS_OPEN_ITEMS: 'The project still has open tasks, risks, change requests or unfinished milestones.',
  BASELINE_CHANGE_REQUIRES_CR: 'The plan is fixed once work has started. Raise a change request to move it.',
  MILESTONE_NOT_FOUND: 'This milestone no longer exists.',
  PHASE_NOT_FOUND: 'That phase isn\'t part of this project.',
  RISK_NOT_FOUND: 'This risk no longer exists.',
  CHANGE_REQUEST_NOT_FOUND: 'This change request no longer exists.',
  BUILT_IN_READ_ONLY: 'Built-in types can\'t be changed. Create your own type instead.',
  TASK_NOT_FOUND: 'This task no longer exists.',
  TASK_TYPE_NOT_FOUND: 'That task type no longer exists.',
  TASK_TEMPLATE_NOT_FOUND: 'That task template no longer exists.',
  TASK_TYPE_ARCHIVED: 'That task type is archived and takes no new tasks. Choose another one.',
  TASK_ATTRIBUTES_INVALID: 'Some of the task\'s fields are missing or invalid.',
  TASK_ALREADY_CLAIMED: 'Someone already took this task. Pick another one from the queue.',
  WORKFLOW_GOVERNS_STATUS: 'This task follows its workflow. Move it on with the workflow’s steps.',
  REVIEW_TASK_CLOSES_ITSELF: 'This review closes by itself. Open the task it checks and pass it or send it back.',
  TASK_HAS_NO_WORKFLOW: 'This task doesn’t follow a workflow.',
  TASK_TYPE_HAS_OUTCOMES: 'Tasks of this type record an outcome when they’re done, which a workflow doesn’t ask for yet.',
  NOT_REQUESTABLE: 'No team takes requests for this kind of work. Choose another kind, or ask the team directly.',
  DUPLICATE_ROUTING_RULE: 'A rule already sends this kind of work somewhere. Change that rule instead.',
  ROUTING_RULE_NOT_FOUND: 'This routing rule no longer exists.',
  ASSIGNEE_NOT_IN_UNIT: 'Only someone in the task’s team can be given it. Choose a person from that team, or hand the task over to the other team.',
  TEAM_MEMBERS_UNAVAILABLE: 'Who belongs to the team couldn’t be checked right now. Please try again shortly.',
  CHECKLIST_ITEM_NOT_FOUND: 'That checklist item no longer exists.',
  NOT_ASSIGNEE: 'Only the person the task is assigned to can do this.',
  BOARD_NOT_FOUND: 'This board no longer exists, or you can’t see it.',
  BOARD_COLUMN_NOT_FOUND: 'That column was removed. Reload the board to see the latest.',
  BOARD_MODULE_NOT_FOUND: 'That module was removed. Reload the board to see the latest.',
  TASK_NOT_IN_PROJECT: 'Only this project’s tasks can be linked to its modules.',
  LAST_BOARD_COLUMN: 'A board needs at least one column.',
  PERSONAL_TASK_OWN_ONLY: 'A task with no team is your own: it can’t go to someone else. Choose a team to give it to someone.',
  REVIEWER_REQUIRED: 'This kind of task goes for review: choose who will review it.',
  REVIEWER_NOT_ALLOWED: 'Choose someone else to check it: not the person doing it, and someone active in the company.',
  MAKER_CHECKER_REQUIRED: 'You did work on this task, so someone else must check it.',
  TASK_NOT_ABOUT_RECORD: 'That task is about another record. Pick one of your tasks about this lead.',
  TASK_NEEDS_REVIEW: 'That task goes for review, so a call can’t finish it. Hand it in from the task itself.',
  DELIVERY_SERVICE_UNAVAILABLE: 'Tasks couldn’t be reached, so the call wasn’t saved. Try again shortly, or log it with “No task”.',
  NOT_REVIEWER: 'Only the task\'s reviewer, or someone allowed to review tasks, can review it.',
  DEPENDENCIES_OPEN: 'This task waits for other tasks that aren\'t finished yet.',
  DEPENDENCY_CYCLE: 'That would make the tasks wait for each other in a circle.',
  TASK_CHECKLIST_INCOMPLETE: 'Tick every required checklist item first.',
  FIELD_NOT_EDITABLE_IN_STATUS: 'That can\'t be changed once the task is finished.',
  FEEDBACK_REQUIRED: 'Say what needs fixing when sending a task back.',
  DAILY_MINUTES_EXCEEDED: 'That would log more than 24 hours on one day.',
  TIME_ENTRY_NOT_FOUND: 'This time entry no longer exists.',
  NOT_TIME_ENTRY_OWNER: 'You can only remove time you logged yourself.',
  HANDOVER_NOT_FOUND: 'This handover no longer exists.',
  HANDOVER_ALREADY_OPEN: 'This work already has a handover waiting for an answer, or another team’s part of it whose result isn’t checked yet.',
  NOT_HANDOVER_SENDER: 'Only the person who handed it over decides on the other team’s result.',
  SAME_UNIT: 'Choose a different team to hand over to.',
  SUBJECT_NOT_FOUND: 'The project or task this is about no longer exists.',
  WORKFLOW_DEFINITION_NOT_FOUND: 'That workflow no longer exists.',
  WORKFLOW_VERSION_NOT_FOUND: 'That workflow has no published version yet.',
  WORKFLOW_VERSION_INVALID: 'The workflow has problems to fix before it can be saved or published.',
  WORKFLOW_INSTANCE_NOT_FOUND: 'This workflow run no longer exists.',
  INSTANCE_ALREADY_RUNNING: 'This workflow is already running for it.',
  INSTANCE_NOT_RUNNING: 'The workflow is paused, waiting or finished, so it can\'t move now.',
  TRANSITION_NOT_AVAILABLE: 'That step isn\'t available from the current stage.',
  // Delivery says what is missing (open required items, a document to attach, ...): show that.
  TRANSITION_CONDITION_FAILED: (err) => err.message || 'The conditions for that step aren\'t met yet.',
  SUBJECT_TYPE_MISMATCH: 'That workflow is for a different kind of record.',
  TEMPLATE_ALREADY_INSTALLED: 'This project is already set up from a template. Change its plan on the project instead.',
  NOT_TEAM_HEAD: 'Only the head of the project’s team, or the project’s manager, sets up its plan.',
  PROJECT_WORKFLOWS_REMOVED: 'Projects don’t run workflows any more: a project’s milestones, stages and tasks come from its template.',
  RRULE_INVALID: 'That repeat pattern isn\'t valid.',

  DOCUMENT_RESTRICTED: 'Restricted documents cannot be shared externally.',
  SHARE_EXPIRED: 'This share link has expired, been revoked, or reached its download limit.',
  SHARE_PASSWORD_REQUIRED: 'Enter the correct password to access this shared document.',
  WEBHOOK_SUBSCRIPTION_NOT_FOUND: 'This webhook subscription no longer exists.',
  TENDER_NOT_FOUND: 'This tender no longer exists.',
  POLICY_NOT_FOUND: 'This policy no longer exists.',
  CREATE_A_NEW_VERSION: 'Published text, steps, and dates are locked. Create a new version to change them.',
  NOT_IN_AUDIENCE: 'This policy or SOP is for other teams, so you cannot acknowledge it.',
  PEOPLE_UNAVAILABLE: 'The team directory could not be checked right now. Try again shortly.',
  SUPPORT_TICKET_NOT_FOUND: 'This support ticket no longer exists.',
  KB_CATEGORY_NOT_FOUND: 'This knowledge base category no longer exists.',
  KB_CATEGORY_EXISTS: 'A category with this name already exists in the knowledge base.',
  KB_ARTICLE_NOT_FOUND: 'This knowledge base article no longer exists, or you cannot view it.',
  RISK_NOT_FOUND: 'This risk register entry no longer exists.',
  IT_TICKET_NOT_FOUND: 'This IT helpdesk ticket no longer exists.',

  // ---- Meetings & minutes ----
  MEETING_NOT_FOUND: 'This meeting no longer exists, or you don’t have access to it.',
  MEETING_SERIES_NOT_FOUND: 'This recurring meeting series no longer exists, or you don’t have access to it.',
  MEETING_MINUTES_NOT_FOUND: 'That approved minutes version was not found.',
  MEETING_CANCELLED: 'This meeting was cancelled and cannot be changed.',
  MEETING_ALREADY_LOGGED: "This meeting is already on this record's history.",
  AGENDA_ITEM_HAS_MINUTES: 'Cannot remove an agenda item that already has proceedings, decisions, or action items.',
  MINUTES_LOCKED: 'These minutes are submitted or approved and cannot be edited.',
  NOT_MINUTE_TAKER: 'Only the meeting’s minute-taker or chair may record minutes.',
  NOT_CHAIR: 'Only the meeting’s chair may approve, send back, or reopen minutes.',
  MINUTES_INCOMPLETE: 'Mark at least one attendee Present and fill all agenda proceedings (or confirm empty) before submitting.',
  EMAIL_NOT_CONFIGURED: 'Email sending is not set up for your company yet. Configure an active mail account first.',
  PEOPLE_DIRECTORY_UNAVAILABLE: 'Could not look up participant names right now. Try again in a minute.',

  // ---- Secrets Vault ----
  VAULT_UNAVAILABLE: 'Secrets vault is temporarily unavailable.',
  VAULT_INTEGRITY_ERROR: 'Could not verify this stored secret. Contact your administrator.',
  VAULT_LOOKUP_UNAVAILABLE: 'Could not verify the customer or project right now. Try again shortly.',
  VAULT_REVEAL_LIMIT: 'Too many secret reveals in a short time. Wait a few minutes and try again.',
  VAULT_REASON_REQUIRED: 'Enter a reason (at least 10 characters) to view this secret.',
  VAULT_LAST_MANAGER: 'At least one active manager must keep access to this secret.',
  VAULT_INVALID_SCOPE: 'Choose whether this belongs to the company, a customer, or a project.',
  VAULT_CLIENT_NOT_FOUND: 'That customer was not found.',
  VAULT_PROJECT_NOT_FOUND: 'That project was not found.',
  VAULT_GRANT_EXISTS: 'This person, unit, or project team already has access.',
  VAULT_SELF_GRANT: 'You cannot grant yourself access without already managing this secret.',
  VAULT_SECRET_NOT_FOUND: 'This secret was not found or you no longer have access to it.',

  // ---- Validation / rate limiting ----
  VALIDATION_ERROR: 'Please fix the highlighted fields and try again.',
  RATE_LIMIT_EXCEEDED: 'Too many requests. Please wait a moment and try again.',

  // ---- Sale → project → billing (link a project, milestones, correct or cancel a contract, leads) ----
  WORKSTREAM_FOLLOWS_PROJECT: 'A workstream follows its project: link the project to the contract instead.',
  PROJECT_ALREADY_HAS_CONTRACT: 'This project is already linked to a contract. Reload the page to see it.',
  CONTRACT_CUSTOMER_MISMATCH: 'That contract is another customer’s. Choose one of this project’s customer’s contracts.',
  CONTRACT_NOT_LINKABLE: 'Only a contract waiting for signature or running can be linked to a project.',
  CONTRACT_ALREADY_HAS_PROJECT: (err) => {
    const code = err.details?.detail?.meta?.code
    return `That contract already has a project${code ? ` (${code})` : ''}. Choose another contract.`
  },
  SCHEDULE_LINE_NOT_PLANNED: 'Only a payment that is still planned can change its milestone. Reload the page to see the latest.',
  SCHEDULE_LINE_NOT_MILESTONE: 'Only a milestone payment can be matched to a project milestone.',
  CONTRACT_ALREADY_BILLED: 'This contract has been invoiced, so its dates and payments can’t change any more. Cancel the invoice first, or raise a credit note.',
  CONTRACT_DATES_INVALID: 'The end date must be on or after the start date.',
  CONTRACT_PAYMENT_READY: 'A payment of this contract is ready to bill. Bill it, or put it back to planned on the billing schedule, before changing the dates or payments.',
  CONTRACT_HAS_PROJECT: 'A project is linked to this contract, so it can’t be cancelled.',
  QUOTATION_HAS_CONTRACT: (err) => {
    const no = err.details?.detail?.meta?.contract_no
    return `This quotation already has a contract${no ? ` (${no})` : ''}. Open it, or cancel it first to make a new one.`
  },
  LEAD_DETAILS_FROZEN: 'This lead has been qualified, so its details are kept as they were. Change them on the customer or the opportunity instead.',

  // ---- AMC (Annual Maintenance Contracts) ----
  AMC_SETTINGS_INVALID: 'Check the AMC options list: each key must be lowercase letters, numbers or underscores, with a unique name.',
  AMC_SETTING_IN_USE: (err) => {
    const keys = err.details?.detail?.meta?.keys
    const list = Array.isArray(keys) && keys.length ? ` (${keys.join(', ')})` : ''
    return `These options are used by an existing AMC plan and can’t be removed${list}. Switch them off instead.`
  },
  AMC_PLAN_NOT_FOUND: 'That AMC plan could not be found.',
  AMC_PLAN_OFFERING_INVALID: 'Choose an active offering with product line AMC to bill this plan under.',
  AMC_PLAN_TERMS_INVALID: 'Some AMC plan terms are invalid. Check the highlighted fields.',
  AMC_OPTIONS_INVALID: 'These AMC options cannot be saved on this offering.',
  AMC_CHOICE_MISSING: 'Choose an AMC plan or mark "No AMC" for every covered line before continuing.',
  AMC_CHOICE_INVALID: 'That AMC choice is not valid for this quotation line.',
  AMC_REQUIRED: 'An AMC plan is required for this offering.',
  AMC_PLAN_NOT_OFFERED: 'That AMC plan is not offered on this line.',
  AMC_ALREADY_EXISTS: 'This quotation line already has an AMC on the contract.',
  AMC_NOT_FOUND: 'That AMC could not be found.',
  AMC_ALREADY_BILLED: 'This AMC has already been billed, so its start date and price can’t change now.',
  AMC_DEVICE_ALREADY_COVERED: 'That device is already covered by another active AMC.',
  AMC_CLIENT_MISMATCH: 'That AMC belongs to a different customer.',
  AMC_USAGE_NOT_FOUND: 'That usage entry could not be found.',
  AMC_NOT_ACTIVE: 'Usage can only be recorded while the AMC is active or expiring.',
  AMC_CONTRACT_MANAGED_ON_AMC: 'Change it on the AMC page.',

  // ---- Appraisals ----
  APPRAISAL_NOT_FOUND: 'That appraisal could not be found, or it is not one you take part in.',
  APPRAISAL_CYCLE_NOT_FOUND: 'That appraisal cycle could not be found.',
  APPRAISAL_CYCLE_EMPTY: 'Nobody is in this cycle: no active person works in the units chosen.',
  APPRAISAL_LINES_UNRATED: (err) => err.message || 'Rate every line first.',
  NOT_YOUR_APPRAISAL_STEP: 'This appraisal is waiting for someone else’s step. Reload to see where it is.',
  APPRAISAL_PAY_LINKED: (err) => err.message || 'This appraisal already has one waiting or in effect.',

  // ---- Training ----
  COURSE_NOT_FOUND: 'That course could not be found.',
  COURSE_CODE_EXISTS: 'Another course already uses that code.',
  COURSE_RETIRED: 'That course is retired. Unretire it or pick an active course.',
  UNKNOWN_SKILL: (err) => err.message || 'One or more chosen skills are not in the skills catalogue.',
  TRAINING_SESSION_NOT_FOUND: 'That training session could not be found.',
  UNITS_UNAVAILABLE: 'The departments could not be read right now, so the units under this one cannot be counted. Try again shortly.',
  SESSION_NOT_OPEN: 'This session is not open for new registrations.',
  SESSION_FULL: 'This training session is already full.',
  SESSION_ALREADY_STARTED: 'This session has already started, so registrations can no longer be changed.',
  SESSION_NOT_STARTED: 'Attendance can only be marked once the session has started.',
  CAPACITY_BELOW_ENROLLED: 'Capacity cannot be less than the number of people already enrolled.',
  UNIT_NOT_ALLOWED: 'This session is open to other units.',
  ENROLLMENT_NOT_FOUND: 'That training enrolment could not be found.',
  ALREADY_ENROLLED: 'This person is already enrolled in this session.',
  FEEDBACK_ALREADY_GIVEN: 'Feedback has already been submitted for this session.',
  CERTIFICATE_FILE_NOT_FOUND: 'No certificate file has been uploaded for this record.',
  TRAINING_NEED_NOT_FOUND: 'That training need could not be found.',
  WORKER_EXITED: 'An exited employee cannot be enrolled in a training session.',
  SKILL_NOT_FOUND: 'That skill could not be found in the catalogue.',
  DUPLICATE_SKILL_CODE: 'Another skill already uses that code.',

  // ---- Committees, key accounts, market segments, stakeholders & lessons ----
  COMMITTEE_NOT_FOUND: 'That committee could not be found.',
  COMMITTEE_MEMBER_NOT_FOUND: 'That committee member could not be found.',
  COMMITTEE_CODE_TAKEN: 'Another committee already uses that code.',
  COMMITTEE_DISSOLVED: 'This committee is dissolved and cannot be changed.',
  COMMITTEE_MEMBER_CONFLICT: (err) => err.message || 'This membership conflicts with another role or date range.',
  MEMBERSHIP_ALREADY_STARTED: 'This membership has already started; set an end date instead.',
  KEY_ACCOUNT_MANAGE_REQUIRED: 'You need permission to manage key accounts before changing key account settings.',
  NOT_KEY_ACCOUNT: 'Mark this customer as a key account before creating an account plan.',
  ACCOUNT_PLAN_NOT_FOUND: 'That account plan could not be found.',
  DUPLICATE_ACCOUNT_PLAN: 'An account plan for that period already exists on this customer.',
  MARKET_SEGMENT_NOT_FOUND: 'That market segment could not be found.',
  MARKET_SEGMENT_CODE_TAKEN: 'Another market segment already uses that code.',
  INVALID_MARKET_SEGMENT: 'That market segment is archived or does not belong to this company.',
  STAKEHOLDER_NOT_FOUND: 'That stakeholder could not be found.',
  LESSON_NOT_FOUND: 'That lesson could not be found.',

  // ---- Gateway / transport ----
  SERVICE_UNAVAILABLE: BUSY,
  GATEWAY_TIMEOUT: 'The server took too long to respond. Please try again.',
  BAD_REQUEST: 'The server could not process this request.',
  // People see one product; only a developer's own build names the services to start.
  NETWORK_ERROR: import.meta.env?.DEV
    ? 'Unable to reach the server. Make sure the backend is running (identity on :8001, revenue on :8002 and documents on :8005, or the gateway on :8000).'
    : 'FBOS can\'t be reached. Check your internet connection and try again.',
}

// Best human message for any thrown error: friendly copy by code, else the
// backend/exception message, else a generic fallback.
export function friendlyMessage(err) {
  if (err instanceof ApiError) {
    const friendly = err.code ? FRIENDLY[err.code] : undefined
    // An entry may be a function of the error, to use the facts the backend sent with it.
    if (friendly) return typeof friendly === 'function' ? friendly(err) : friendly
    // A part of the system that didn't answer: one plain message, never which part it was.
    if (err.code?.endsWith('_UNAVAILABLE') || [502, 503, 504].includes(err.status)) return BUSY
    if (err.message && err.message !== 'Unable to reach the server.') return err.message
    return `Something went wrong${err.status ? ` (${err.status})` : ''}.`
  }
  return err?.message || 'Something went wrong.'
}

// Maps backend field-level issues to a { fieldName: issue } object so forms can
// show inline errors. Field names follow the request schema (name, code, ...).
export function getFieldErrors(err) {
  const map = {}
  if (err instanceof ApiError && Array.isArray(err.fieldErrors)) {
    for (const fe of err.fieldErrors) {
      if (fe.field) map[fe.field] = fe.issue
    }
  }
  return map
}

// Whether the UI should offer a "Retry" affordance.
export function isRetryable(err) {
  return err instanceof ApiError && err.retryable
}
