import { completeHelperJob } from "@/lib/helper/api";

export async function POST(request: Request) {
  return completeHelperJob(request);
}
