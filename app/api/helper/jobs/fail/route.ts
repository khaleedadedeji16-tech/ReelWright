import { failHelperJob } from "@/lib/helper/api";

export async function POST(request: Request) {
  return failHelperJob(request);
}
