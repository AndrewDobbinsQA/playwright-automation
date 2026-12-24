
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';

import schema from '../schemas/execution-evidence.v1.schema.json';

import type { ExecutionEvidence } from '../types/execution-evidence';

export interface SchemaValidationError {
  instancePath: string;
  schemaPath: string;
  keyword: string;
  message: string;
}

export type SchemaValidationResult =
  | {
      valid: true;
      evidence: ExecutionEvidence;
    }
  | {
      valid: false;
      errors: SchemaValidationError[];
    };

const ajv = new Ajv2020({
  strict: true,
  allErrors: true,
  validateFormats: true,
  coerceTypes: false,
  useDefaults: false,
  removeAdditional: false,
});

addFormats(ajv);

const validate = ajv.compile<ExecutionEvidence>(schema);

export function validateExecutionEvidence(
  input: unknown,
): SchemaValidationResult {
  if (validate(input)) {
    return {
      valid: true,
      evidence: input,
    };
  }

  return {
    valid: false,
    errors: (validate.errors ?? []).map((error) => ({
      instancePath: error.instancePath,
      schemaPath: error.schemaPath,
      keyword: error.keyword,
      message: error.message ?? 'Schema validation failed',
    })),
  };
}
