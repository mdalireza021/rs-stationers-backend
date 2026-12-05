/**
 * The store's only currency: Bangladeshi taka. Prices are stored in Taka and
 * formatted synchronously everywhere, so it stays in code. Settings an
 * administrator can change live in `SettingsService`.
 */
export const STORE_CURRENCY = Object.freeze({
  Id: 6,
  Name: 'Taka',
  Symbol: 'tk',
});
