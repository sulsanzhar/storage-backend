export enum ChatKind {
  LISTING = "LISTING",
  SUPPORT = "SUPPORT",
}

export enum ParticipantRole {
  RENTER = "RENTER",
  OWNER = "OWNER",
  SUPPORT = "SUPPORT",
  MODERATOR = "MODERATOR",
}

export enum MessageSenderType {
  USER = "USER",
  SYSTEM = "SYSTEM",
}

export enum SystemMessageKind {
  INFO = "INFO",
  OK = "OK",
  PAY = "PAY",
  DATE = "DATE",
}

export enum ChatReportStatus {
  OPEN = "OPEN",
  REVIEWED = "REVIEWED",
  CLOSED = "CLOSED",
}
