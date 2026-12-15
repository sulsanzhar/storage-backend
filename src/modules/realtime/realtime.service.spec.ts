import type { MessageEvent } from "@nestjs/common";
import { RealtimeService } from "./realtime.service";

describe("RealtimeService", () => {
  it("completes the SSE stream and clears presence immediately when disconnectSession is called", async () => {
    const service = new RealtimeService();
    const events: MessageEvent[] = [];
    let completed = false;

    const obs = service.subscribe("user-1", "sess-1");
    // Simulate async NestJS @Sse subscription (after microtasks)
    await Promise.resolve();
    obs.subscribe({
      next: (evt) => events.push(evt),
      complete: () => {
        completed = true;
      },
    });

    expect(service.isUserOnline("user-1")).toBe(true);

    service.disconnectSession("user-1", "sess-1");

    expect(completed).toBe(true);
    expect(service.isUserOnline("user-1")).toBe(false);
    expect(events.map((e) => e.data)).toEqual([
      { type: "connected", userId: "user-1", sessionId: "sess-1" },
      { type: "session:revoked", sessionId: "sess-1" },
    ]);
  });

  it("completes all active channels on disconnectUser", async () => {
    const service = new RealtimeService();
    let c1 = false;
    let c2 = false;

    service.subscribe("user-2", "s1").subscribe({ complete: () => (c1 = true) });
    service.subscribe("user-2", "s2").subscribe({ complete: () => (c2 = true) });

    await Promise.resolve();
    expect(service.isUserOnline("user-2")).toBe(true);

    service.disconnectUser("user-2");

    expect(c1).toBe(true);
    expect(c2).toBe(true);
    expect(service.isUserOnline("user-2")).toBe(false);
  });

  it("closes all SSE channels cleanly on module destroy without emitting session:revoked", async () => {
    const service = new RealtimeService();
    const events: MessageEvent[] = [];
    let completed = false;

    const obs = service.subscribe("user-3", "s3");
    await Promise.resolve();
    obs.subscribe({
      next: (evt) => events.push(evt),
      complete: () => {
        completed = true;
      },
    });

    service.onModuleDestroy();

    expect(completed).toBe(true);
    expect(service.isUserOnline("user-3")).toBe(false);
    expect(events.map((e) => e.data)).toEqual([
      { type: "connected", userId: "user-3", sessionId: "s3" },
    ]);
  });
});
