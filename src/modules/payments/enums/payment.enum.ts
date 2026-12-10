export enum PaymentMethod {
  CARD_3DS = "CARD_3DS",
  KASPI_QR = "KASPI_QR",
  HALYK_QR = "HALYK_QR",
  KASPI_RED = "KASPI_RED",
}

export enum PaymentStatus {
  PENDING = "PENDING",
  REQUIRES_3DS = "REQUIRES_3DS",
  PAID = "PAID",
  FAILED = "FAILED",
  CANCELLED = "CANCELLED",
  EXPIRED = "EXPIRED",
}

export enum PaymentAction {
  INIT = "init",
  CONFIRM = "confirm",
  RETRY = "retry",
  CANCEL = "cancel",
  SWITCH_METHOD = "switch_method",
}
