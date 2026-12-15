import { Injectable, type MessageEvent } from "@nestjs/common";
import { Observable, Subject, finalize, interval, map, merge, takeUntil } from "rxjs";
import type { RealtimePayload } from "./realtime.types";

interface ClientChannel {
  sessionId?: string;
  subject: Subject<MessageEvent>;
  stop$: Subject<void>;
}

@Injectable()
export class RealtimeService {
  private readonly userChannels = new Map<string, Set<ClientChannel>>();

  subscribe(userId: string, sessionId?: string): Observable<MessageEvent> {
    const subject = new Subject<MessageEvent>();
    const stop$ = new Subject<void>();
    const channel: ClientChannel = { sessionId, subject, stop$ };

    let set = this.userChannels.get(userId);
    if (!set) {
      set = new Set<ClientChannel>();
      this.userChannels.set(userId, set);
    }
    set.add(channel);

    // Emit initial connected event asynchronously so subscriber receives it immediately
    queueMicrotask(() => {
      if (!stop$.closed) {
        subject.next({ data: { type: "connected", userId, sessionId: sessionId ?? null } });
      }
    });

    const heartbeat$ = interval(25_000).pipe(
      map((): MessageEvent => ({ type: "ping", data: { ts: Date.now() } })),
    );

    return merge(subject.asObservable(), heartbeat$).pipe(
      takeUntil(stop$),
      finalize(() => {
        const current = this.userChannels.get(userId);
        if (current) {
          current.delete(channel);
          if (current.size === 0) {
            this.userChannels.delete(userId);
          }
        }
        if (!stop$.closed) stop$.complete();
        if (!subject.closed) subject.complete();
      }),
    );
  }

  isUserOnline(userId: string): boolean {
    const set = this.userChannels.get(userId);
    return Boolean(set && set.size > 0);
  }

  emitToUser(userId: string, payload: RealtimePayload): void {
    const set = this.userChannels.get(userId);
    if (!set || set.size === 0) return;
    for (const ch of set) {
      ch.subject.next({ data: payload });
    }
  }

  emitToUsers(userIds: Iterable<string>, payload: RealtimePayload): void {
    const unique = new Set(userIds);
    for (const userId of unique) {
      this.emitToUser(userId, payload);
    }
  }

  disconnectSession(userId: string, sessionId: string): void {
    const set = this.userChannels.get(userId);
    if (!set) return;
    for (const ch of Array.from(set)) {
      if (ch.sessionId === sessionId) {
        ch.subject.next({ data: { type: "session:revoked", sessionId } });
        ch.stop$.next();
        ch.stop$.complete();
        ch.subject.complete();
        set.delete(ch);
      }
    }
    if (set.size === 0) {
      this.userChannels.delete(userId);
    }
  }

  disconnectUser(userId: string): void {
    const set = this.userChannels.get(userId);
    if (!set) return;
    for (const ch of Array.from(set)) {
      ch.subject.next({ data: { type: "session:revoked" } });
      ch.stop$.next();
      ch.stop$.complete();
      ch.subject.complete();
    }
    this.userChannels.delete(userId);
  }
}
