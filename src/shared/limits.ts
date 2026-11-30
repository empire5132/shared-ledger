// Shared by runtime validation, form constraints and MCP discovery.
export const limits = {
  participantName: 40, categoryName: 80, currencyName: 30,
  currencyCode: 3, decimalText: 30, memo: 500, requestId: 100,
  password: 200, defaultText: 200, body: 20000,
  shares: 1000000, cents: 1000000000000,
  decimalWhole: 12, decimalFraction: 6,
  query: 100, queryDays: 36600, entries: 2000,
  sessionDays: 30, loginAttempts: 10, loginWindowMs: 900000,
} as const;
export const decimalPattern = `^\\d{1,${limits.decimalWhole}}(\\.\\d{1,${limits.decimalFraction}})?$`;
