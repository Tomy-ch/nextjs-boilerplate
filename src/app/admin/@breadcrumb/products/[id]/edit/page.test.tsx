// @vitest-environment jsdom

import { Suspense } from "react";
import { describe, expect, it } from "vitest";

import { AdminProductEditBreadcrumbContent } from "@/features/admin/products/edit/breadcrumb-content";
import { toProductId } from "@/model/product/product";

import AdminProductEditBreadcrumb from "./page";

const ID = "0195f0c2-0000-7000-8000-000000000001";

describe("AdminProductEditBreadcrumb", () => {
  it("URL の id を Suspense 内で解き、商品の階層へ渡す", async () => {
    const params = Promise.resolve({ id: ID });
    const element = AdminProductEditBreadcrumb({ params });

    expect(element.type).toBe(Suspense);
    expect(element.props.fallback).toBeNull();

    const data = element.props.children;
    expect(data.props.params).toBe(params);

    const content = await data.type(data.props);
    expect(content.type).toBe(AdminProductEditBreadcrumbContent);
    expect(content.props).toEqual({ id: toProductId(ID) });
  });
});
