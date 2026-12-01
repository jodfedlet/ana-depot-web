import { forwardApiRequest } from "@/lib/api/proxy";

export const dynamic = "force-dynamic";

export const GET = (request: Request) => forwardApiRequest(request);
export const POST = (request: Request) => forwardApiRequest(request);
export const PUT = (request: Request) => forwardApiRequest(request);
export const PATCH = (request: Request) => forwardApiRequest(request);
export const DELETE = (request: Request) => forwardApiRequest(request);
