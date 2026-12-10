export type RealtimeEventType =
  | "connected"
  | "presence"
  | "chat:message"
  | "chat:read"
  | "chat:typing"
  | "notification:new"
  | "notification:read"
  | "notification:read_all"
  | "session:revoked";

export interface RealtimePayload {
  type: RealtimeEventType;
  [key: string]: unknown;
}
