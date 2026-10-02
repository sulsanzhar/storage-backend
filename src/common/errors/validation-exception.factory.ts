import { HttpStatus, type ValidationError } from "@nestjs/common";
import { AppException } from "./app.exception";
import { ErrorCode } from "./error-code";

export interface FieldError {
  field: string;
  messages: string[];
}

function flatten(errors: ValidationError[], parent?: string): FieldError[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = error.constraints ? [{ field, messages: Object.values(error.constraints) }] : [];
    return [...own, ...flatten(error.children ?? [], field)];
  });
}

export function validationExceptionFactory(errors: ValidationError[]): AppException {
  return new AppException(
    HttpStatus.BAD_REQUEST,
    ErrorCode.VALIDATION_FAILED,
    "Validation failed",
    flatten(errors),
  );
}
