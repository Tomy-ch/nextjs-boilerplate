import {
  getGetUsersMeRegistrationStatusResponseMock,
  getGetUsersMeRolesResponseMock,
} from "./api/endpoints.msw";
import type { ReferencePatches } from "./stable-responses";

const REGISTERED_TTL_MS = 86_400_000;
const MAX_RECORDED_SUBJECTS = 1_000;
const registered = new Map<string, number>();

const registrationToken = /^Bearer test-registration:(eligible|unavailable):(admin|user):([^:]+)$/;

function scenarioFor(request: Request | undefined) {
  const match = registrationToken.exec(request?.headers.get("authorization") ?? "");
  const status = match?.[1];
  const role = match?.[2];
  const subject = match?.[3];
  if ((status !== "eligible" && status !== "unavailable") || subject === undefined) {
    return null;
  }
  return { status, role, subject } as const;
}

export const registrationPatches: ReferencePatches = new Map([
  [
    "getGetUsersMeRegistrationStatusResponseMock",
    (_response, _draw, request) => {
      const scenario = scenarioFor(request);
      const current: "registered" | "eligible" | "unavailable" =
        scenario === null ||
        (registered.get(`${scenario.status}:${scenario.subject}`) ?? 0) > Date.now()
          ? "registered"
          : scenario.status;
      return getGetUsersMeRegistrationStatusResponseMock({ status: current });
    },
  ],
  [
    "getGetUsersMeRolesResponseMock",
    (response, _draw, request) => {
      const scenario = scenarioFor(request);
      if (scenario === null) return response;
      return getGetUsersMeRolesResponseMock({
        roles: scenario.role === "admin" ? [{ code: "admin", name: "管理者" }] : [],
      });
    },
  ],
  [
    "getPostUsersResponseMock",
    (response, _draw, request) => {
      const scenario = scenarioFor(request);
      if (scenario?.status === "eligible") {
        const key = `${scenario.status}:${scenario.subject}`;
        registered.delete(key);
        registered.set(key, Date.now() + REGISTERED_TTL_MS);
        if (registered.size > MAX_RECORDED_SUBJECTS) {
          const oldest = registered.keys().next().value;
          if (oldest !== undefined) registered.delete(oldest);
        }
      }
      return response;
    },
  ],
]);
