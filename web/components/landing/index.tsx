"use client";

import { useSmoothScroll } from "@/lib/scroll";
import { Accounts } from "./accounts";
import { Finish } from "./finish";
import { Hero } from "./hero";
import { Memory } from "./memory";
import { Ribbons } from "./ribbons";
import { StrangerTest } from "./stranger";
import { Team } from "./team";

export function Landing() {
  useSmoothScroll();
  return <main className="overflow-x-clip"><Hero /><StrangerTest /><Team /><Ribbons /><Memory /><Accounts /><Finish /></main>;
}
