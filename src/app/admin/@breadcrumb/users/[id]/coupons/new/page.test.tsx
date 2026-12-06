// @vitest-environment jsdom

import { Suspense } from "react";
import { describe, expect, it } from "vitest";

import { AdminUserCouponNewBreadcrumbContent } from "@/features/admin/users/coupon-new/breadcrumb-content";
import { toUserId } from "@/model/user/user";

import AdminUserCouponNewBreadcrumb from "./page";

const ID = "a95a2dd3-2b37-4def-8041-23d2138faccc";

describe("AdminUserCouponNewBreadcrumb", () => {
  it("URL の id を Suspense 内で解き、受給者の階層へ渡す", async () => {
    const params = Promise.resolve({ id: ID });
    const element = AdminUserCouponNewBreadcrumb({ params });

    expect(element.type).toBe(Suspense);
    expect(element.props.fallback).toBeNull();

    const data = element.props.children;
    expect(data.props.params).toBe(params);

    const content = await data.type(data.props);
    expect(content.type).toBe(AdminUserCouponNewBreadcrumbContent);
    expect(content.props).toEqual({ id: toUserId(ID) });
  });
});
