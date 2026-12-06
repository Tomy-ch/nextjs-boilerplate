// @vitest-environment jsdom

import { Suspense } from "react";
import { describe, expect, it } from "vitest";

import { AdminProductStockBreadcrumbContent } from "@/features/admin/products/stock/breadcrumb-content";
import { toProductId } from "@/model/product/product";

import AdminProductStockBreadcrumb from "./page";

const ID = "0195f0c2-0000-7000-8000-000000000001";

describe("AdminProductStockBreadcrumb", () => {
  it("URL の id を Suspense 内で解き、商品の階層へ渡す", async () => {
    const params = Promise.resolve({ id: ID });
    const element = AdminProductStockBreadcrumb({ params });

    expect(element.type).toBe(Suspense);
    expect(element.props.fallback).toBeNull();

    const data = element.props.children;
    expect(data.props.params).toBe(params);

    const content = await data.type(data.props);
    expect(content.type).toBe(AdminProductStockBreadcrumbContent);
    expect(content.props).toEqual({ id: toProductId(ID) });
  });
});
