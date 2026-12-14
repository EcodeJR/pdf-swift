const positive = (value, fallback) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
const capabilities = {
  free: { maxFileBytes: positive(process.env.MAX_FILE_SIZE_FREE, 10 * 1024 * 1024), maxFiles: 10,
    conversionsPerHour: positive(process.env.FREE_CONVERSIONS_PER_HOUR, 5), retentionDays: 30 },
  premium: { maxFileBytes: positive(process.env.MAX_FILE_SIZE_PREMIUM, 50 * 1024 * 1024), maxFiles: 20,
    conversionsPerHour: null, retentionDays: 30 },
  maxPages: positive(process.env.MAX_DOCUMENT_PAGES, 500),
  temporaryMinutes: 60,
};
module.exports = capabilities;
