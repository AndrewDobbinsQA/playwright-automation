import type { Options } from 'k6/options';

export const API_BASE_URL =
  __ENV.API_BASE_URL || 'http://localhost:8091';

export const THINK_TIME_SECONDS = 1;

export const sharedPerformanceOptions: Options = {
  summaryTrendStats: [
    'avg',
    'min',
    'med',
    'max',
    'p(90)',
    'p(95)',
    'p(99)',
    'count',
  ],
};
