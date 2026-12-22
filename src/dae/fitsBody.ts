import type {ConfigValidationRequest} from '../api/model';

// Whether a full validation of `sources` fits the backend's request body limit. A module of its own, so that the store,
// which the login page loads, does not take the parsers in with it.
export const fitsBody = (sources: ConfigValidationRequest['sources'], limit: number | undefined) =>
  limit === undefined || new TextEncoder().encode(JSON.stringify({sources, mode: 'full'})).length <= limit;
