import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  adCampaigns,
  buildLeadRows,
  decodeBytes,
  guessRoles,
  looksLikeLeadFile,
  metaDate,
  metaLeadRows,
  metaPhone,
  readLeadSheet,
  realignSheet,
  roleProblems,
  serviceLabels,
} from '../src/features/marketing/metaLeads.js'

const HEADER = 'id,created_time,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,form_name,is_organic,platform,which_service_are_you_looking_for?,what_is_your_budget?,full_name,phone_number,whatsapp_number,email,company_name,city,lead_status,Follow up 1 ,follow up 2'
const AD = 'ag:1,Ad A,as:2,Set A,c:3,Tier 1 Cities,f:4,Enquiry Form,false'

describe('Meta lead export', () => {
  it('guesses every column of a Meta export, the form questions and the follow-up columns', () => {
    const roles = guessRoles(HEADER.split(','))
    assert.deepStrictEqual(Object.values(roles), [
      'external_id', 'created', 'ignore', 'meta_ad', 'ignore', 'meta_adset', 'ignore', 'meta_campaign', 'ignore', 'meta_form',
      'organic', 'platform', 'service', 'budget', 'full_name', 'phone', 'whatsapp', 'email', 'company', 'city', 'sheet_status',
      'follow_up', 'follow_up',
    ])
    assert.deepStrictEqual(roleProblems(roles), [])
  })

  it('turns a row into lead import values linked to the campaign', () => {
    const text = `${HEADER}\nl:111,2026-11-15T04:35:11-05:00,${AD},ig,seo|web_development,50k_-_1_lakh,Asha Rao,p:+919800000001,+919800000002,asha@example.com,Rao Traders,Pune,,call not connected,whatsapp sent\n`
    const { rows, problems } = metaLeadRows(text, { campaignRef: 'CMP-7', today: '2026-12-11' })
    assert.deepStrictEqual(problems, [])
    const v = rows[0].values
    assert.strictEqual(v.external_ref, 'meta:111')
    assert.strictEqual(v.contact_name, 'Asha Rao')
    assert.strictEqual(v.contact_phone, '+919800000001')
    assert.strictEqual(v.contact_email, 'asha@example.com')
    assert.strictEqual(v.company_name, 'Rao Traders')
    assert.strictEqual(v.campaign, 'CMP-7')
    assert.strictEqual(v.source, 'campaign')
    assert.strictEqual(v.created_on, '2026-11-15')
    assert.strictEqual(v.services_interested, 'SEO, Web development')
    assert.strictEqual(v.budget, '50k - 1 lakh')
    assert.strictEqual(v.ad_platform, 'Instagram')
    assert.strictEqual(v.ad_campaign, 'Tier 1 Cities')
    assert.strictEqual(v.follow_up_1, 'call not connected')
    assert.match(v.notes, /Looking for: SEO, Web development/)
    assert.match(v.notes, /Follow up 1: call not connected/)
  })

  it('leaves out Meta test leads', () => {
    const text = `${HEADER}\nl:1,2026-11-13T04:54:59-05:00,,,,,,,f:4,Enquiry Form,true,,<test lead: dummy data for which_service>,<test lead: dummy data for full_name>,p:<test lead>,x,test@meta.com,,,,Yes,,\n`
    const { rows, skippedTest } = metaLeadRows(text)
    assert.strictEqual(rows.length, 0)
    assert.deepStrictEqual(skippedTest, [2])
  })

  it('moves values back under their header when the rows lack a column the header has', () => {
    // The budget question is in the header but not in the rows: everything after it sits one to the left.
    const rowsText = [
      `l:111,2026-11-15T04:35:11-05:00,${AD},fb,seo,Asha Rao,p:+919800000001,+919800000001,asha@example.com,Rao Traders,Pune,,call busy,,`,
      `l:112,2026-11-16T04:35:11-05:00,${AD},ig,web_development,Vikram S,p:+919800000003,+919800000003,vik@example.com,VS Works,Delhi,,not interested,,`,
      `l:113,2026-11-17T04:35:11-05:00,${AD},ig,mobile_app_development,Meena K,p:+919800000004,+919800000004,meena@example.com,MK,Chennai,,later,,`,
    ].join('\n')
    const read = readLeadSheet(`${HEADER}\n${rowsText}\n`)
    const roles = guessRoles(read.headers)
    const { sheet, missingColumn, movedRows } = realignSheet(read, roles)
    assert.strictEqual(missingColumn, 'what_is_your_budget?')
    assert.strictEqual(movedRows, 3)
    const { rows } = buildLeadRows(sheet, roles, {})
    assert.strictEqual(rows[0].values.contact_name, 'Asha Rao')
    assert.strictEqual(rows[0].values.contact_email, 'asha@example.com')
    assert.strictEqual(rows[0].values.city, 'Pune')
    assert.strictEqual(rows[0].values.follow_up_1, 'call busy')
    assert.strictEqual(rows[0].values.services_interested, 'SEO')
    assert.strictEqual(rows[0].values.budget, undefined)
  })

  it('moves a row whose remarks run past the last column, keeping the extra remark', () => {
    const rowsText = [
      `l:111,2026-11-15T04:35:11-05:00,${AD},fb,seo,Asha Rao,p:+919800000001,+919800000001,asha@example.com,Rao Traders,Pune,,call busy,,`,
      `l:112,2026-11-16T04:35:11-05:00,${AD},ig,web_development,Vikram S,p:+919800000003,+919800000003,vik@example.com,VS Works,Delhi,,not interested,,`,
      `l:113,2026-11-17T04:35:11-05:00,${AD},fb,mobile_app_development,Mujtaba A,p:+919800000005,+919800000005,muj@example.com,AIS,Hyderabad,,no answer,call tomorrow,CNR`,
    ].join('\n')
    const read = readLeadSheet(`${HEADER}\n${rowsText}\n`)
    const roles = guessRoles(read.headers)
    const { sheet, movedRows } = realignSheet(read, roles)
    assert.strictEqual(movedRows, 3)
    const v = buildLeadRows(sheet, roles, {}).rows[2].values
    assert.strictEqual(v.contact_email, 'muj@example.com')
    assert.strictEqual(v.company_name, 'AIS')
    assert.strictEqual(v.follow_up_1, 'no answer')
    assert.strictEqual(v.follow_up_2, 'call tomorrow | CNR')
  })

  it('uses the phone as the lead id when the row has no Meta id', () => {
    const { rows } = metaLeadRows('full_name,phone_number,email\nA,+91 98000 00001,a@x.in\nB,,b@x.in\n')
    assert.strictEqual(rows[0].values.external_ref, 'phone:+919800000001')
    assert.strictEqual(rows[1].values.external_ref, 'email:b@x.in')
  })

  it('leaves aligned files alone', () => {
    const text = `${HEADER}\nl:111,2026-11-15T04:35:11-05:00,${AD},ig,seo,1-2 lakh,Asha Rao,p:+919800000001,,asha@example.com,Rao,Pune,,a,b\n`
    const read = readLeadSheet(text)
    assert.strictEqual(realignSheet(read, guessRoles(read.headers)).missingColumn, null)
  })

  it('reads a UTF-16, tab separated download with first and last name columns', () => {
    const text = '﻿id\tcreated_time\tform_id\tplatform\tfirst_name\tlast_name\temail\tphone_number\tWhat do you need?\nl:9\t2026-12-01T10:00:00+0000\tf:1\tfb\tRavi\tKumar\travi@example.com\tp:+919811111111\tA new website\n'
    const bytes = new Uint8Array(2 + text.length * 2)
    bytes.set([0xff, 0xfe])
    for (let i = 0; i < text.length; i++) bytes[2 + i * 2] = text.charCodeAt(i)
    const decoded = decodeBytes(bytes.buffer)
    const { rows, problems } = metaLeadRows(decoded.replace(/^﻿/, ''), { campaignRef: 'CMP-1' })
    assert.deepStrictEqual(problems, [])
    const v = rows[0].values
    assert.strictEqual(v.contact_name, 'Ravi Kumar')
    assert.strictEqual(v.created_on, '2026-12-01')
    assert.strictEqual(v.what_do_you_need, 'A new website')
    assert.match(v.notes, /What do you need: A new website/)
  })

  it('names a lead without a name after its phone, or fails it when asked not to', () => {
    const text = 'full_name,phone_number,city\n,7200000000,Chennai\n'
    assert.strictEqual(metaLeadRows(text).rows[0].values.contact_name, 'Lead 7200000000')
    const read = readLeadSheet(text)
    const { rows } = buildLeadRows(read, guessRoles(read.headers), { nameFromContact: false })
    assert.strictEqual(rows[0].values.contact_name, undefined)
  })

  it('keeps only the ad campaigns ticked', () => {
    const text = 'id,campaign_name,full_name,email\nl:1,Tier 1,A,a@x.in\nl:2,Tier 2,B,b@x.in\nl:3,Tier 1,C,c@x.in\n'
    const read = readLeadSheet(text)
    const roles = guessRoles(read.headers)
    assert.deepStrictEqual(adCampaigns(read, roles), [{ name: 'Tier 1', rows: 2 }, { name: 'Tier 2', rows: 1 }])
    const { rows, skippedOther } = buildLeadRows(read, roles, { onlyAdCampaigns: ['Tier 1'] })
    assert.deepStrictEqual(rows.map((r) => r.row_no), [2, 4])
    assert.deepStrictEqual(skippedOther, [3])
  })

  it('asks for a name and a phone or email column', () => {
    assert.deepStrictEqual(roleProblems({ 0: 'city' }).length, 2)
  })
})

describe('telling a leads file from a results report', () => {
  it('knows a Meta leads export from an Ads Manager report', () => {
    assert.strictEqual(looksLikeLeadFile(`${HEADER}\nl:1,2026-11-15T04:35:11-05:00,${AD},fb,seo,,A,p:+919800000001,,a@x.in,,,,,\n`), true)
    assert.strictEqual(looksLikeLeadFile('Reporting starts,Campaign name,Amount spent (INR),Impressions,Results\n2026-12-01,X,100,1000,3\n'), false)
    assert.strictEqual(looksLikeLeadFile('Day,Cost (INR),Clicks\n2026-12-01,100,3\n'), false)
  })
})

describe('Meta values', () => {
  it('reads phones, dates and choice answers', () => {
    assert.strictEqual(metaPhone('p:+919535100223'), '+919535100223')
    assert.strictEqual(metaPhone('<test lead>'), '')
    assert.strictEqual(metaPhone('00919811111111'), '+919811111111')
    assert.strictEqual(metaDate('2026-11-15T23:40:09-05:00'), '2026-11-16')
    assert.strictEqual(metaDate('2026-12-01T10:00:00+0000'), '2026-12-01')
    assert.strictEqual(metaDate('15/11/2026'), '2026-11-15')
    assert.strictEqual(metaDate('15 Nov 2026'), '2026-11-15')
    assert.strictEqual(metaDate('Nov 15, 2026'), '2026-11-15')
    assert.strictEqual(metaDate('46341'), '2026-11-15')
    assert.strictEqual(metaDate('soon'), '')
    assert.strictEqual(serviceLabels('google_&_meta_ads|digital_marketing'), 'Google & Meta ads, Digital marketing')
    assert.strictEqual(serviceLabels('A new website'), 'A new website')
  })
})
