// Re-export: AlertingService now lives in @groww-trading/shared so the API and
// engine share one alert dispatch path. Kept here so existing imports resolve.
export { AlertingService, type AlertLogger, type AlertPayload } from '@groww-trading/shared';
