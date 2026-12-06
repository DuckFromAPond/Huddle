import { describeStorage } from "@/tests/core/storage.contract";
import { MemoryStorage } from "@/tests/core/fakes-helper";

describeStorage("MemoryStorage", (test) => test(new MemoryStorage()));
