import type {Capabilities, ConfigValidationRequest} from '../api/model';

// The request body limit of a validation: its own where the backend advertises one, else the shared one.
export const validationBodyLimit = (capabilities: Capabilities | undefined) =>
  capabilities?.resources.config_validate?.['x-honk']?.max_body_bytes ?? capabilities?.limits.max_json_body_bytes;

// Whether a full validation of `sources` fits the backend's request body limit. A module of its own, so that the store,
// which the login page loads, does not take the parsers in with it.
export const fitsBody = (sources: ConfigValidationRequest['sources'], limit: number | undefined) =>
  limit === undefined || new TextEncoder().encode(JSON.stringify({sources, mode: 'full'})).length <= limit;
