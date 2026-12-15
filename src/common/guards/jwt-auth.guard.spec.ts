import { Reflector } from "@nestjs/core";
import { AppException } from "../errors/app.exception";
import { ErrorCode } from "../errors/error-code";
import { JwtAuthGuard } from "./jwt-auth.guard";

describe("JwtAuthGuard", () => {
  const guard = new JwtAuthGuard(new Reflector());

  it("preserves AppException thrown by JwtStrategy (e.g. AUTH_SESSION_REVOKED)", () => {
    const revokedErr = AppException.unauthorized(
      ErrorCode.AUTH_SESSION_REVOKED,
      "Session has been revoked",
    );

    try {
      guard.handleRequest(revokedErr, false);
      fail("Expected error to be thrown");
    } catch (err) {
      expect(err).toBe(revokedErr);
    }
  });

  it("throws generic UNAUTHORIZED when user is missing without AppException", () => {
    expect(() => guard.handleRequest(null, false)).toThrow(AppException);
  });
});
