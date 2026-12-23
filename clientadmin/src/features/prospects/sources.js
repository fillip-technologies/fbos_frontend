// Where a prospect, and the lead made from it, came from. Kept apart from rules.js and sales/utils.js so the
// menu (which loads rules.js on every page) doesn't pull the whole sales vocabulary into the first download.
export const PROSPECT_SOURCES = {
  apollo: 'Apollo',
  opencorporates: 'OpenCorporates',
  companies_house: 'Companies House (UK)',
  colorado: 'Colorado register',
  domain_feed: 'New websites',
  manual: 'Added by hand',
}
