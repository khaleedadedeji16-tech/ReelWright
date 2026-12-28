import { claimHelperJob } from "@/lib/helper/api";

export async function POST(request: Request) {
  return claimHelperJob(request);
}
