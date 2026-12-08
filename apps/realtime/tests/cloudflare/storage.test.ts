import { env } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { describeStorage } from "@/tests/core/storage.contract";
import { DurableObjStorage } from "@/src/adapters/cloudflare/durableObj-storage";

describeStorage("DurableObjStorage", (test) => {
  const stub = env.ROOMS.get(env.ROOMS.idFromName(crypto.randomUUID()));
  return runInDurableObject(stub, (_room, state) => test(new DurableObjStorage(state.storage)));
});
