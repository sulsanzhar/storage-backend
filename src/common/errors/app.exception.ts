import { HttpException, HttpStatus } from "@nestjs/common";
import { ErrorCode } from "./error-code";

export interface AppExceptionBody {
  code: ErrorCode;
  message: string;
  details?: unknown;
}

/**
 * Throw this from services instead of plain Nest exceptions so the client always gets an `ErrorCode`.
 */
export class AppException extends HttpException {
  constructor(status: HttpStatus, code: ErrorCode, message: string, details?: unknown) {
    super({ code, message, details } satisfies AppExceptionBody, status);
  }

  static notFound(code: ErrorCode, message: string): AppException {
    return new AppException(HttpStatus.NOT_FOUND, code, message);
  }

  static conflict(code: ErrorCode, message: string): AppException {
    return new AppException(HttpStatus.CONFLICT, code, message);
  }

  static unauthorized(code: ErrorCode, message: string): AppException {
    return new AppException(HttpStatus.UNAUTHORIZED, code, message);
  }

  static forbidden(code: ErrorCode, message: string): AppException {
    return new AppException(HttpStatus.FORBIDDEN, code, message);
  }
}
