// Off unless VAT_REGISTERED is set. Unset means the prices shown are the amount charged.
const vatRegistered = () => ['1', 'true', 'yes'].includes(String(process.env.VAT_REGISTERED || '').trim().toLowerCase());

module.exports = { vatRegistered };
